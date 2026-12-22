import dns from "node:dns";
import mongoose, { type ClientSession, type Mongoose } from "mongoose";
import { ensureLocalReplicaSetRunning } from "./local-rs-bootstrap";

export type TransactionMode = "replica_set_transaction" | "standalone_fallback";

export class TransactionUnsupportedError extends Error {
  code = "TRANSACTIONS_UNSUPPORTED";
  constructor(message: string) {
    super(message);
    this.name = "TransactionUnsupportedError";
  }
}

interface MongooseGlobalCache {
  conn: Mongoose | null;
  promise: Promise<Mongoose> | null;
  autoSeedDone: boolean;
  autoSeedPromise: Promise<void> | null;
  txSupported: boolean | null;
  topologySummary: {
    isReplicaSet: boolean;
    setName: string | null;
    host: string | null;
  } | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __prowiderMongooseCache: MongooseGlobalCache | undefined;
}

const cached: MongooseGlobalCache =
  globalThis.__prowiderMongooseCache ?? {
    conn: null,
    promise: null,
    autoSeedDone: false,
    autoSeedPromise: null,
    txSupported: null,
    topologySummary: null,
  };

globalThis.__prowiderMongooseCache = cached;

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is not configured. Check your .env.local or deployment environment."
    );
  }
  return uri;
}

function ensureSrvDnsOnLoopbackHost(uri: string): void {
  if (process.env.VERCEL || !uri.startsWith("mongodb+srv://")) return;
  try {
    const servers = dns.getServers();
    if (
      servers.length > 0 &&
      servers.every((s) => s === "127.0.0.1" || s === "::1")
    ) {
      dns.setServers(["8.8.8.8", "1.1.1.1"]);
    }
  } catch {
    // ignore DNS fallback errors
  }
}

async function runAutoSeedOnce(): Promise<void> {
  const shouldAutoSeed =
    (process.env.NODE_ENV !== "production" && process.env.NODE_ENV !== "test") ||
    process.env.AUTO_SEED_ON_EMPTY === "true";

  if (
    !shouldAutoSeed ||
    !process.env.ADMIN_SEED_EMAIL ||
    !process.env.ADMIN_SEED_PASSWORD
  ) {
    return;
  }

  try {
    const { Admin } = await import("@/models/Admin");
    const count = await Admin.estimatedDocumentCount();
    if (count === 0) {
      const { seedDatabase } = await import("@/services/seed.service");
      await seedDatabase();
      console.log("[prowider] Auto-seeded initial admin, services, and providers.");
    }
  } catch (err) {
    console.warn("[prowider] Auto-seed check skipped:", err);
  }
}

export async function connectToDatabase(): Promise<Mongoose> {
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  if (mongoose.connection.readyState !== 1 && mongoose.connection.readyState !== 2) {
    cached.conn = null;
    cached.promise = null;
  }

  if (!cached.promise) {
    const uri = getMongoUri();
    ensureSrvDnsOnLoopbackHost(uri);
    cached.promise = (async () => {
      await ensureLocalReplicaSetRunning();
      const isServerless = Boolean(process.env.VERCEL);
      const conn = await mongoose.connect(uri, {
        bufferCommands: false,
        maxPoolSize: isServerless ? 10 : 25,
        minPoolSize: isServerless ? 0 : 2,
        maxIdleTimeMS: isServerless ? 30000 : undefined,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 45000,
      });
      cached.conn = conn;
      cached.txSupported = null;
      cached.topologySummary = null;
      return conn;
    })().catch((err) => {
      cached.promise = null;
      cached.conn = null;
      throw err;
    });
  }

  cached.conn = await cached.promise;

  // Run optional one-time auto-seed AFTER `cached.conn` is set so nested
  // `connectToDatabase()` calls inside `seedDatabase()` return immediately.
  if (!cached.autoSeedDone) {
    if (!cached.autoSeedPromise) {
      cached.autoSeedPromise = runAutoSeedOnce().finally(() => {
        cached.autoSeedDone = true;
      });
    }
    await cached.autoSeedPromise;
  }

  return cached.conn;
}

export async function inspectMongoTopology(): Promise<{
  isReplicaSet: boolean;
  setName: string | null;
  host: string | null;
}> {
  await connectToDatabase();
  if (cached.topologySummary) {
    return cached.topologySummary;
  }

  const db = mongoose.connection.db;
  if (!db) {
    return { isReplicaSet: false, setName: null, host: null };
  }

  try {
    const hello = await db.admin().command({ hello: 1 });
    const isReplicaSet = Boolean(hello?.setName) || hello?.msg === "isdbgrid";
    const summary = {
      isReplicaSet,
      setName: (hello?.setName as string) || null,
      host: (hello?.me as string) || mongoose.connection.host || null,
    };
    cached.txSupported = isReplicaSet;
    cached.topologySummary = summary;
    return summary;
  } catch {
    return { isReplicaSet: false, setName: null, host: mongoose.connection.host || null };
  }
}

export async function supportsTransactions(): Promise<boolean> {
  if (cached.txSupported !== null) {
    return cached.txSupported;
  }
  const topology = await inspectMongoTopology();
  return topology.isReplicaSet;
}

export async function runInTransaction<T>(
  operation: (session: ClientSession | null, mode: TransactionMode) => Promise<T>
): Promise<T> {
  await connectToDatabase();
  const txReady = await supportsTransactions();

  if (txReady) {
    const session = await mongoose.startSession();
    try {
      let result!: T;
      await session.withTransaction(
        async () => {
          result = await operation(session, "replica_set_transaction");
        },
        {
          readConcern: { level: "snapshot" },
          writeConcern: { w: "majority" },
          readPreference: "primary",
        }
      );
      return result;
    } finally {
      await session.endSession();
    }
  }

  if (process.env.ALLOW_STANDALONE_FALLBACK === "true") {
    return operation(null, "standalone_fallback");
  }

  throw new TransactionUnsupportedError(
    "MongoDB multi-document transactions require a replica set (MongoDB Atlas or local replica set). Start a local replica set with 'npm run db:local-rs' or enable ALLOW_STANDALONE_FALLBACK=true only for non-transactional local dev."
  );
}

export function resetCachedMongoState(): void {
  cached.conn = null;
  cached.promise = null;
  cached.autoSeedDone = false;
  cached.autoSeedPromise = null;
  cached.txSupported = null;
  cached.topologySummary = null;
}
