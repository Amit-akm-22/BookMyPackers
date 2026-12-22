"use client";

import React, { createContext, useCallback, useContext, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "error" | "warning" | "info";

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  addToast: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { ...toast, id }]);
      setTimeout(() => removeToast(id), 5000);
    },
    [removeToast]
  );

  return (
    <ToastContext.Provider value={{ addToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0 max-sm:left-4 max-sm:w-auto max-sm:px-0"
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const Icon =
              toast.variant === "success"
                ? CheckCircle2
                : toast.variant === "error"
                  ? AlertCircle
                  : toast.variant === "warning"
                    ? AlertTriangle
                    : Info;
            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.18 }}
                className={cn(
                  "pointer-events-auto flex items-start gap-3 rounded-xl border bg-surface-card p-3.5 shadow-elevated",
                  toast.variant === "success" && "border-emerald-500/35",
                  toast.variant === "error" && "border-red-500/35",
                  toast.variant === "warning" && "border-amber-500/35",
                  toast.variant === "info" && "border-blue-500/35"
                )}
              >
                <Icon
                  className={cn(
                    "mt-0.5 h-4 w-4 shrink-0",
                    toast.variant === "success" && "text-emerald-400",
                    toast.variant === "error" && "text-red-400",
                    toast.variant === "warning" && "text-amber-400",
                    toast.variant === "info" && "text-blue-400"
                  )}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white">{toast.title}</p>
                  {toast.description ? (
                    <p className="mt-0.5 text-[12px] text-ink-secondary">{toast.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => removeToast(toast.id)}
                  className="rounded p-0.5 text-ink-secondary transition hover:bg-surface-elevated hover:text-white"
                  aria-label="Close notification"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
