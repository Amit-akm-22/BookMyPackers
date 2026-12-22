import "./src/lib/node-als-polyfill";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { ADMIN_COOKIE_NAME } from "./src/constants";
import { parseCookieHeader, verifyAdminToken } from "./src/lib/auth";
import { setSocketServer } from "./src/lib/socket";
import { connectToDatabase } from "./src/lib/mongodb";

function loadEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));
loadEnvFile(path.resolve(process.cwd(), ".env"));

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = Number.parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

async function bootstrap() {
  if (dev) {
    try {
      await connectToDatabase();
    } catch (err) {
      console.warn(
        "[prowider:dev] Local MongoDB auto-bootstrap warning:",
        err instanceof Error ? err.message : err
      );
    }
  }

  await app.prepare();

  const httpServer = http.createServer((req, res) => {
    handle(req, res);
  });

  const allowedOrigins = (
    process.env.CORS_ALLOWED_ORIGINS ||
    process.env.NEXT_PUBLIC_APP_URL ||
    `http://localhost:${port}`
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  // Authenticate every Socket.IO connection via admin HTTP-only cookie or Bearer token
  io.use(async (socket, nextMiddleware) => {
    try {
      const cookieToken = parseCookieHeader(
        socket.handshake.headers.cookie,
        ADMIN_COOKIE_NAME
      );
      const authToken =
        typeof socket.handshake.auth?.token === "string"
          ? socket.handshake.auth.token
          : null;
      const token = cookieToken || authToken;

      if (!token) {
        return nextMiddleware(new Error("Unauthorized: missing admin session token"));
      }

      const verified = await verifyAdminToken(token);
      if (!verified) {
        return nextMiddleware(new Error("Unauthorized: invalid or expired admin session"));
      }

      socket.data.admin = verified;
      return nextMiddleware();
    } catch {
      return nextMiddleware(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join("admins");
    socket.emit("socket:connected", {
      adminEmail: socket.data.admin?.email,
      connectedAt: new Date().toISOString(),
    });
  });

  setSocketServer(io);

  httpServer.listen(port, hostname, () => {
    console.log(
      `> Prowider ready on http://${hostname === "0.0.0.0" ? "localhost" : hostname}:${port} (${dev ? "development" : "production"})`
    );
  });

  const shutdown = () => {
    io.close();
    httpServer.close(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error("Failed starting Prowider server:", err);
  process.exit(1);
});
