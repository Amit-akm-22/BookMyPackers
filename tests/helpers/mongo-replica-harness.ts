import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import mongoose from "mongoose";
import { resetCachedMongoState } from "@/lib/mongodb";
import {
  Admin,
  AllocationRule,
  AuditLog,
  Lead,
  LeadAssignment,
  Notification,
  Payment,
  PaymentEvent,
  Provider,
  RotationState,
  Service,
  Subscription,
  SystemSetting,
} from "@/models";

const MONGOD_BIN =
  process.env.MONGOD_PATH ||
  (process.platform === "win32"
    ? "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe"
    : "mongod");

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close();
        reject(new Error("Could not allocate ephemeral port"));
        return;
      }
      const port = addr.port;
      server.close(() => resolve(port));
    });
  });
}

export interface TestReplicaContext {
  uri: string;
  stop: () => Promise<void>;
}

export async function startTestReplicaSet(suiteName: string): Promise<TestReplicaContext> {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || "test-jwt-secret-must-be-at-least-32-chars-long";
  process.env.PAYMENT_WEBHOOK_SECRET =
    process.env.PAYMENT_WEBHOOK_SECRET || "test-webhook-hmac-secret-at-least-32-chars";
  process.env.ADMIN_SEED_EMAIL = "admin@prowider-test.io";
  process.env.ADMIN_SEED_PASSWORD = "TestAdminPassword#2026";
  process.env.ADMIN_SEED_NAME = "Test Admin";
  process.env.ALLOW_STANDALONE_FALLBACK = "false";

  if (process.env.MONGODB_TEST_URI) {
    process.env.MONGODB_URI = process.env.MONGODB_TEST_URI;
    resetCachedMongoState();
    await mongoose.connect(process.env.MONGODB_URI);
    await syncAllModelIndexes();
    return {
      uri: process.env.MONGODB_URI,
      stop: async () => {
        await mongoose.disconnect();
        resetCachedMongoState();
      },
    };
  }

  const port = await getFreePort();
  const dbDir = path.resolve(
    process.cwd(),
    ".tmp-mongo-test",
    `${suiteName}-${process.pid}-${port}`
  );
  fs.mkdirSync(dbDir, { recursive: true });

  const proc: ChildProcess = spawn(
    MONGOD_BIN,
    [
      "--replSet",
      "rs0",
      "--port",
      String(port),
      "--bind_ip",
      "127.0.0.1",
      "--dbpath",
      dbDir,
    ],
    { stdio: "ignore" }
  );

  const directUri = `mongodb://127.0.0.1:${port}/admin?directConnection=true`;
  let ready = false;
  for (let i = 0; i < 60; i++) {
    try {
      await mongoose.connect(directUri, { serverSelectionTimeoutMS: 800 });
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  if (!ready) {
    proc.kill("SIGKILL");
    throw new Error("Timed out starting ephemeral test mongod replica set");
  }

  const adminDb = mongoose.connection.db!.admin();
  await adminDb.command({
    replSetInitiate: {
      _id: "rs0",
      members: [{ _id: 0, host: `127.0.0.1:${port}` }],
    },
  });

  for (let i = 0; i < 40; i++) {
    const hello = await adminDb.command({ hello: 1 });
    if (hello.isWritablePrimary) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  await mongoose.disconnect();

  const testDbUri = `mongodb://127.0.0.1:${port}/prowider_test?replicaSet=rs0`;
  process.env.MONGODB_URI = testDbUri;
  resetCachedMongoState();
  await mongoose.connect(testDbUri);
  await syncAllModelIndexes();

  return {
    uri: testDbUri,
    stop: async () => {
      try {
        await mongoose.disconnect();
      } catch {
        // ignore
      }
      resetCachedMongoState();
      proc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 500));
      try {
        fs.rmSync(dbDir, { recursive: true, force: true });
      } catch {
        // ignore Windows file lock cleanup delay
      }
    },
  };
}

async function syncAllModelIndexes() {
  await Promise.all([
    Admin.syncIndexes(),
    Service.syncIndexes(),
    Provider.syncIndexes(),
    Lead.syncIndexes(),
    LeadAssignment.syncIndexes(),
    AllocationRule.syncIndexes(),
    RotationState.syncIndexes(),
    Subscription.syncIndexes(),
    Payment.syncIndexes(),
    PaymentEvent.syncIndexes(),
    Notification.syncIndexes(),
    AuditLog.syncIndexes(),
    SystemSetting.syncIndexes(),
  ]);
}

export async function clearTestDatabase() {
  await Promise.all([
    Admin.deleteMany({}),
    Service.deleteMany({}),
    Provider.deleteMany({}),
    Lead.deleteMany({}),
    LeadAssignment.deleteMany({}),
    AllocationRule.deleteMany({}),
    RotationState.deleteMany({}),
    Subscription.deleteMany({}),
    Payment.deleteMany({}),
    PaymentEvent.deleteMany({}),
    Notification.deleteMany({}),
    AuditLog.deleteMany({}),
    SystemSetting.deleteMany({}),
  ]);
}
