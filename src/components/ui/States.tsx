import React from "react";
import { AlertCircle, Inbox, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./Button";

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-slate-800/80", className)} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-surface-border bg-surface-card px-6 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-light text-blue-400">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <h4 className="mt-3 text-[15px] font-semibold text-white">{title}</h4>
      <p className="mt-1 max-w-md text-[13px] text-ink-secondary">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 px-6 py-10 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-500/20 text-red-400">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h4 className="mt-3 text-[15px] font-semibold text-white">Unable to load data</h4>
      <p className="mt-1 max-w-md text-[13px] text-ink-secondary">{message}</p>
      {onRetry ? (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      ) : null}
    </div>
  );
}
