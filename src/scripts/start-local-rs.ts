import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";

const MONGOD_BIN =
  process.env.MONGOD_PATH ||
  (process.platform === "win32"
    ? "C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe"
    : "mongod");

const PORT = Number(process.env.LOCAL_RS_PORT || 27018);
const DB_DIR = path.resolve(process.cwd(), ".local-mongo-rs");

async function main() {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  console.log(`Starting local MongoDB replica set (rs0) on 127.0.0.1:${PORT}...`);
  console.log(`Data directory: ${DB_DIR}`);

  const proc = spawn(
    MONGOD_BIN,
    [
      "--replSet",
      "rs0",
      "--port",
      String(PORT),
      "--bind_ip",
      "127.0.0.1",
      "--dbpath",
      DB_DIR,
    ],
    {
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  proc.stdout.on("data", (chunk) => {
    const line = chunk.toString();
    if (line.includes("Waiting for connections") || line.includes("Transition to primary")) {
      process.stdout.write(`[mongod] ${line}`);
    }
  });

  proc.stderr.on("data", (chunk) => {
    process.stderr.write(`[mongod:err] ${chunk.toString()}`);
  });

  const shutdown = () => {
    console.log("\nShutting down local MongoDB replica set...");
    proc.kill("SIGINT");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Wait for mongod socket
  const directUri = `mongodb://127.0.0.1:${PORT}/admin?directConnection=true`;
  let connected = false;
  for (let i = 0; i < 40; i++) {
    try {
      await mongoose.connect(directUri, { serverSelectionTimeoutMS: 1000 });
      connected = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  if (!connected) {
    console.error("Failed to connect to local mongod instance.");
    proc.kill();
    process.exit(1);
  }

  const adminDb = mongoose.connection.db!.admin();
  try {
    await adminDb.command({ replSetGetStatus: 1 });
    console.log("Replica set rs0 already initialized.");
  } catch {
    console.log("Initializing replica set rs0...");
    await adminDb.command({
      replSetInitiate: {
        _id: "rs0",
        members: [{ _id: 0, host: `127.0.0.1:${PORT}` }],
      },
    });
    for (let i = 0; i < 30; i++) {
      const hello = await adminDb.command({ hello: 1 });
      if (hello.isWritablePrimary) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    console.log("Replica set rs0 is PRIMARY and ready for ACID transactions.");
  }

  await mongoose.disconnect();
  console.log(`\nConnection URI: mongodb://127.0.0.1:${PORT}/prowider?replicaSet=rs0`);
  console.log("Keep this process running while running the app locally.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
