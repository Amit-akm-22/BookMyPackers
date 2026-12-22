"use client";

import { useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { SOCKET_EVENTS } from "@/constants";

export type SocketStatus = "connecting" | "connected" | "disconnected";

export interface SocketHandlers {
  onEvent?: (eventName: string, payload: Record<string, unknown>) => void;
}

export function useAdminSocket(handlers?: SocketHandlers) {
  const [status, setStatus] = useState<SocketStatus>("connecting");
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || undefined;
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
  }, []);

  return { status };
}
