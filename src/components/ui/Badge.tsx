import React from "react";
import { cn } from "@/lib/utils";

export type BadgeVariant = "success" | "warning" | "error" | "info" | "neutral" | "navy";

export function Badge({
  children,
  variant = "neutral",
  className,
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  const styles: Record<BadgeVariant, string> = {
    success: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    warning: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    error: "bg-red-500/15 text-red-300 border-red-500/30",
    info: "bg-blue-500/15 text-blue-300 border-blue-500/30",
    navy: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
    neutral: "bg-slate-800 text-slate-300 border-slate-700",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
}

export function statusBadgeVariant(status: string): BadgeVariant {
  const normalized = status.toLowerCase();
  if (
    normalized === "active" ||
    normalized === "allocated" ||
    normalized === "succeeded" ||
    normalized === "sent" ||
    normalized === "processed"
  ) {
    return "success";
  }
  if (
    normalized === "pending" ||
    normalized === "pending allocation" ||
    normalized === "processing"
  ) {
    return "warning";
  }
  if (
    normalized === "failed" ||
    normalized === "expired" ||
    normalized === "quota full" ||
    normalized === "rejected_invalid_signature" ||
    normalized === "rejected_duplicate"
  ) {
    return "error";
  }
  if (normalized === "new" || normalized === "mandatory") {
    return "info";
  }
  return "neutral";
}
