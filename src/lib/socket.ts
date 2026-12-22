import type { Server as SocketIOServer } from "socket.io";
import { SOCKET_EVENTS } from "@/constants";

export type SocketEventName = (typeof SOCKET_EVENTS)[keyof typeof SOCKET_EVENTS];

declare global {
  // eslint-disable-next-line no-var
  var __prowiderIO: SocketIOServer | undefined;
}

export function setSocketServer(io: SocketIOServer): void {
  globalThis.__prowiderIO = io;
}

export function getSocketServer(): SocketIOServer | null {
  return globalThis.__prowiderIO ?? null;
}

export function emitAdminRealtimeEvent(
  event: SocketEventName,
  payload: Record<string, unknown>
): void {
  try {
    const io = getSocketServer();
    if (io) {
      io.to("admins").emit(event, {
        ...payload,
        emittedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn(`[socket] Failed emitting ${event}:`, err);
  }
}
