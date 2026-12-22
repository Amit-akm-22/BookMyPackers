"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { SOCKET_EVENTS } from "@/constants";

export type SocketStatus = "connecting" | "connected" | "polling" | "disconnected";

export interface SocketHandlers {
  onEvent?: (eventName: string, payload: Record<string, unknown>) => void;
  onPollTick?: () => void;
  pollIntervalMs?: number;
}

export function useAdminSocket(handlers?: SocketHandlers) {
  const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || undefined;
  const socketEnabled =
    Boolean(socketUrl) || process.env.NEXT_PUBLIC_SOCKET_ENABLED !== "false";

  const [status, setStatus] = useState<SocketStatus>(
    socketEnabled ? "connecting" : "polling"
  );
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!socketEnabled) {
      setStatus("polling");
      const intervalMs = handlersRef.current?.pollIntervalMs ?? 15000;

      const triggerRefresh = () => {
        if (typeof document === "undefined" || document.visibilityState === "visible") {
          handlersRef.current?.onPollTick?.();
        }
      };

      const timer = window.setInterval(triggerRefresh, intervalMs);
      const onVisibilityChange = () => {
        if (document.visibilityState === "visible") {
          handlersRef.current?.onPollTick?.();
        }
      };
      document.addEventListener("visibilitychange", onVisibilityChange);

      return () => {
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", onVisibilityChange);
      };
    }

    const socket: Socket = io(socketUrl, {
      path: "/socket.io",
      withCredentials: true,
      transports: ["websocket", "polling"],
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    socket.on("connect", () => {
      setStatus("connected");
    });

    socket.on("disconnect", () => {
      setStatus("disconnected");
    });

    socket.on("connect_error", () => {
      setStatus("disconnected");
    });

    const eventList = Object.values(SOCKET_EVENTS);
    for (const evt of eventList) {
      socket.on(evt, (payload: Record<string, unknown>) => {
        handlersRef.current?.onEvent?.(evt, payload ?? {});
      });
    }

    return () => {
      socket.disconnect();
    };
  }, [socketEnabled, socketUrl]);

  return { status };
}
