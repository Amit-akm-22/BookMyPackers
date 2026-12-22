import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import mongoose from "mongoose";

const MONGOD_BIN =
  process.env.MONGOD_PATH ||
  (process.platform === "win32"
    ? "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe"
    : "mongod");

function isPortListening(host: string, port: number, timeoutMs = 600): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(ok);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    socket.connect(port, host);
  });
}

let bootstrapPromise: Promise<void> | null = null;

/**
 * In development mode, when MONGODB_URI targets the local replica-set port (27018),
 * automatically starts and initializes mongod rs0 if it is not already running.
 */
export async function ensureLocalReplicaSetRunning(): Promise<void> {
  if (process.env.NODE_ENV === "production" || process.env.NODE_ENV === "test") return;

  const uri = process.env.MONGODB_URI || "";
  const targetsLocalRs =
    uri.includes("127.0.0.1:27018") || uri.includes("localhost:27018");
  if (!targetsLocalRs) return;

  if (bootstrapPromise) {
    return bootstrapPromise;
  }

  bootstrapPromise = (async () => {
    const port = 27018;
    const host = "127.0.0.1";

    const alreadyUp = await isPortListening(host, port);
    if (!alreadyUp) {
      if (process.platform === "win32" && !fs.existsSync(MONGOD_BIN)) {
        console.warn(
          `[prowider:dev] Local MongoDB binary not found at ${MONGOD_BIN}. Start MongoDB manually or configure MONGODB_URI.`
        );
        return;
      }

      const dbDir = path.resolve(process.cwd(), ".local-mongo-rs");
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }

      console.log("[prowider:dev] Starting local MongoDB replica set (rs0) on 127.0.0.1:27018...");
      const child = spawn(
        MONGOD_BIN,
        ["--replSet", "rs0", "--port", String(port), "--bind_ip", host, "--dbpath", dbDir],
        {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        }
      );
      child.unref();

      for (let i = 0; i < 40; i++) {
        if (await isPortListening(host, port)) break;
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    const directUri = `mongodb://${host}:${port}/admin?directConnection=true`;
    const tempConn = await mongoose
      .createConnection(directUri, { serverSelectionTimeoutMS: 5000 })
      .asPromise();

    try {
      const adminDb = tempConn.db!.admin();
      try {
        const status = await adminDb.command({ replSetGetStatus: 1 });
        if (!status?.ok) {
          throw new Error("not initialized");
        }
      } catch {
        console.log("[prowider:dev] Initializing local MongoDB replica set rs0...");
        await adminDb.command({
          replSetInitiate: {
            _id: "rs0",
            members: [{ _id: 0, host: `${host}:${port}` }],
          },
        });
      }

      for (let i = 0; i < 30; i++) {
        const hello = await adminDb.command({ hello: 1 });
        if (hello?.isWritablePrimary) break;
        await new Promise((r) => setTimeout(r, 250));
      }
    } finally {
      await tempConn.close();
    }
  })().finally(() => {
    bootstrapPromise = null;
  });

  return bootstrapPromise;
}
