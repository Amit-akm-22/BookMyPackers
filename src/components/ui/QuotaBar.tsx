import React from "react";
import { cn } from "@/lib/utils";

export function QuotaBar({
  used,
  total,
  compact = false,
}: {
  used: number;
  total: number;
  compact?: boolean;
}) {
  const safeTotal = Math.max(1, total);
  const pct = Math.min(100, Math.round((used / safeTotal) * 100));
  const remaining = Math.max(0, total - used);

  const barColor =
    pct >= 100
      ? "bg-status-error"
      : pct >= 80
        ? "bg-status-warning"
        : "bg-brand-primary";

  return (
    <div className={cn("w-full", compact ? "min-w-[110px]" : "min-w-[150px]")}>
      <div className="mb-1 flex items-center justify-between text-[11px] tabular-nums">
        <span className="font-medium text-ink-main">
          {used} / {total}
        </span>
        <span className={remaining === 0 ? "font-semibold text-red-400" : "text-ink-secondary"}>
          {remaining} left
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className={cn("h-full rounded-full transition-all duration-300", barColor)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
