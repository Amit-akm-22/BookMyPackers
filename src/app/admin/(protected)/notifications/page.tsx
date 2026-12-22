"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, RefreshCw, RotateCw } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateTime } from "@/lib/utils";

interface NotificationRow {
  _id: string;
  notificationCode: string;
  type: string;
  channel: string;
  title: string;
  message: string;
  deliveryStatus: "pending" | "sent" | "failed";
  retryCount: number;
  lastError?: string | null;
  createdAt: string;
  sentAt?: string | null;
  leadId?: { _id: string; leadCode: string; customerName: string };
  providerId?: { _id: string; providerCode: string; name: string; email: string };
}

export default function AdminNotificationsPage() {
  const { addToast } = useToast();

  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [counts, setCounts] = useState({ sent: 0, pending: 0, failed: 0 });
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        status: statusFilter,
      });
      const res = await fetch(`/api/admin/notifications?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed loading");
      setNotifications(json.data.notifications || []);
      setCounts(json.data.counts || { sent: 0, pending: 0, failed: 0 });
      if (json.meta) setMeta(json.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading notifications");
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onRealtime = () => loadData();
    window.addEventListener("prowider:realtime", onRealtime);
    return () => window.removeEventListener("prowider:realtime", onRealtime);
  }, [loadData]);

  async function handleRetry(id: string) {
    setRetryingId(id);
    try {
      const res = await fetch(`/api/admin/notifications/${id}/retry`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Retry failed");
      addToast({
        variant: json.data?.notification?.deliveryStatus === "sent" ? "success" : "warning",
        title: "Notification Retry",
        description: json.message,
      });
      loadData();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Retry Error",
        description: err instanceof Error ? err.message : "Retry failed",
      });
    } finally {
      setRetryingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Notification Outbox & Delivery Tracking
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Retrying failed notifications never creates duplicate lead assignments or modifies
            quotas.
          </p>
        </div>

        <div className="flex items-center gap-2.5 max-sm:w-full max-sm:flex-wrap max-sm:gap-2">
          <Badge variant="success">Sent: {counts.sent}</Badge>
          <Badge variant="warning">Pending: {counts.pending}</Badge>
          <Badge variant="error">Failed: {counts.failed}</Badge>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-40 max-sm:w-full"
          >
            <option value="all">All Statuses</option>
            <option value="sent">Sent</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </Select>
          <Button variant="outline" onClick={loadData} className="max-sm:w-full">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-5 w-5" />}
          title="No notifications in this view"
          description="Notifications are created transactionally whenever leads are assigned to providers."
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Lead</th>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Message</th>
                  <th className="px-4 py-3">Status & Error</th>
                  <th className="px-4 py-3">Retries</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {notifications.map((n) => (
                  <tr key={n._id} className="hover:bg-surface-elevated/50">
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-blue-300">
                      {n.notificationCode}
                    </td>
                    <td className="px-4 py-3">
                      {n.leadId ? (
                        <Link
                          href={`/admin/leads/${n.leadId._id}`}
                          className="font-mono text-[12px] font-bold text-blue-400 hover:underline"
                        >
                          {n.leadId.leadCode}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3 text-[12px]">
                      <p className="font-semibold text-white">
                        {n.providerId?.providerCode} — {n.providerId?.name}
                      </p>
                      <p className="text-ink-secondary">{n.providerId?.email}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[12px]">
                      <p className="font-medium text-white">{n.title}</p>
                      <p className="truncate text-ink-secondary">{n.message}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(n.deliveryStatus)}>
                        {n.deliveryStatus}
                      </Badge>
                      {n.lastError ? (
                        <p className="mt-1 max-w-[200px] text-[11px] text-red-400">
                          {n.lastError}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 font-semibold text-white tabular-nums">
                      {n.retryCount}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-ink-secondary">
                      {formatDateTime(n.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {n.deliveryStatus !== "sent" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={retryingId === n._id}
                          onClick={() => handleRetry(n._id)}
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                          Retry
                        </Button>
                      ) : (
                        <span className="text-[12px] text-ink-secondary">Delivered</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={meta.page}
            totalPages={meta.totalPages}
            total={meta.total}
            onPageChange={setPage}
          />
        </Card>
      )}
    </div>
  );
}
