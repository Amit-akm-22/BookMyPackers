"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { GitBranch, RefreshCw, RotateCw } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
import { QuotaBar } from "@/components/ui/QuotaBar";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateTime } from "@/lib/utils";

interface AllocationsPayload {
  assignments: Array<{
    _id: string;
    assignmentType: string;
    assignmentMode: string;
    status: string;
    assignedBy: string;
    createdAt: string;
    leadId?: { _id: string; leadCode: string; customerName: string; city: string };
    providerId?: { _id: string; providerCode: string; name: string };
    serviceId?: { name: string };
  }>;
  rotationStates: Array<{
    _id: string;
    lastCursorIndex: number;
    totalAllocationsCount: number;
    serviceId?: { _id: string; name: string };
    lastSelectedProviderIds: Array<{ providerCode: string; name: string }>;
    history: Array<{
      leadCode: string;
      selectedProviderCodes: string[];
      selectedAt: string;
    }>;
  }>;
  pendingLeads: Array<{
    _id: string;
    leadCode: string;
    customerName: string;
    pendingReason?: string | null;
    serviceId?: { name: string };
    createdAt: string;
  }>;
  distribution: Array<{
    providerId: string;
    providerCode: string;
    providerName: string;
    monthlyLeadQuota: number;
    leadsReceivedThisMonth: number;
    totalAssigned: number;
    mandatoryCount: number;
    rotatingCount: number;
    manualCount: number;
  }>;
}

export default function AdminAllocationsPage() {
  const { addToast } = useToast();

  const [data, setData] = useState<AllocationsPayload | null>(null);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryingLeadId, setRetryingLeadId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/allocations?page=${page}&limit=10`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed loading");
      setData(json.data);
      if (json.meta) setMeta(json.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading allocations");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onRealtime = () => loadData();
    window.addEventListener("prowider:realtime", onRealtime);
    return () => window.removeEventListener("prowider:realtime", onRealtime);
  }, [loadData]);

  async function retryPendingLead(leadId: string) {
    setRetryingLeadId(leadId);
    try {
      const res = await fetch(`/api/admin/leads/${leadId}/retry-allocation`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Retry failed");
      addToast({
        variant: json.data?.allocation?.status === "Allocated" ? "success" : "warning",
        title: "Allocation Retry",
        description: json.message,
      });
      loadData();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Retry Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setRetryingLeadId(null);
    }
  }

  if (loading && !data) return <Skeleton className="h-96" />;
  if (error && !data) return <ErrorState message={error} onRetry={loadData} />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Lead Allocations & Rotation Engine
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Inspect persistent round-robin rotation state, provider distribution splits, and pending
            recovery queues.
          </p>
        </div>
        <Button variant="outline" onClick={loadData} className="max-sm:w-full">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {data.rotationStates.map((rs) => (
          <Card key={rs._id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-blue-400" />
                  {rs.serviceId?.name || "Service"}
                </CardTitle>
                <Badge variant="info">Cursor: {rs.lastCursorIndex}</Badge>
              </div>
              <CardDescription>
                {rs.totalAllocationsCount} completed allocations
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-[12px]">
              <div>
                <span className="text-[11px] font-medium uppercase text-ink-secondary">
                  Last Assigned Trio
                </span>
                <p className="mt-0.5 font-mono font-semibold text-white">
                  {rs.lastSelectedProviderIds?.length
                    ? rs.lastSelectedProviderIds.map((p) => p.providerCode).join(" + ")
                    : "None yet"}
                </p>
              </div>
              <div>
                <span className="text-[11px] font-medium uppercase text-ink-secondary">
                  Recent Rotation Sequence
                </span>
                <div className="mt-1 space-y-1">
                  {rs.history.length === 0 ? (
                    <p className="text-ink-secondary">No rotation history yet.</p>
                  ) : (
                    rs.history
                      .slice(-4)
                      .reverse()
                      .map((h, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between rounded bg-surface-bg px-2 py-1 max-sm:flex-wrap max-sm:gap-2"
                        >
                          <span className="font-mono text-ink-secondary">{h.leadCode}</span>
                          <span className="font-mono font-semibold text-blue-400">
                            {h.selectedProviderCodes.join(", ")}
                          </span>
                        </div>
                      ))
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Pending Allocation Queue ({data.pendingLeads.length})</CardTitle>
          <CardDescription>
            Leads paused because a mandatory or rotating provider was unavailable or quota-full
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5">Lead</th>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Pending Reason</th>
                <th className="px-4 py-2.5">Created</th>
                <th className="px-4 py-2.5 text-right">Recovery</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {data.pendingLeads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-ink-secondary">
                    No leads currently pending allocation.
                  </td>
                </tr>
              ) : (
                data.pendingLeads.map((lead) => (
                  <tr key={lead._id}>
                    <td className="px-4 py-2.5">
                      <Link
                        href={`/admin/leads/${lead._id}`}
                        className="font-mono font-bold text-blue-400 hover:underline"
                      >
                        {lead.leadCode}
                      </Link>
                      <p className="text-[12px] text-ink-secondary">{lead.customerName}</p>
                    </td>
                    <td className="px-4 py-2.5 text-white">{lead.serviceId?.name}</td>
                    <td className="px-4 py-2.5 text-[12px] text-amber-300">
                      {lead.pendingReason || "Awaiting eligible providers"}
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-secondary">
                      {formatDateTime(lead.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={retryingLeadId === lead._id}
                        onClick={() => retryPendingLead(lead._id)}
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Provider Distribution Breakdown</CardTitle>
          <CardDescription>
            Active assignments by assignment type (mandatory vs. rotating vs. manual)
          </CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">Mandatory</th>
                <th className="px-4 py-2.5">Rotating</th>
                <th className="px-4 py-2.5">Manual</th>
                <th className="px-4 py-2.5">Total Active</th>
                <th className="px-4 py-2.5">Monthly Quota</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {data.distribution.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-ink-secondary">
                    No active assignments yet.
                  </td>
                </tr>
              ) : (
                data.distribution.map((row) => (
                  <tr key={row.providerId}>
                    <td className="px-4 py-2.5 font-medium text-white">
                      <span className="font-mono font-bold text-blue-300">
                        {row.providerCode}
                      </span>{" "}
                      — {row.providerName}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{row.mandatoryCount}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.rotatingCount}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.manualCount}</td>
                    <td className="px-4 py-2.5 font-bold text-blue-400 tabular-nums">
                      {row.totalAssigned}
                    </td>
                    <td className="px-4 py-2.5">
                      <QuotaBar
                        used={row.leadsReceivedThisMonth}
                        total={row.monthlyLeadQuota}
                        compact
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Allocation Assignment History</CardTitle>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5">Lead</th>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Provider</th>
                <th className="px-4 py-2.5">Type / Mode</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {data.assignments.map((a) => (
                <tr key={a._id} className="hover:bg-surface-elevated/50">
                  <td className="px-4 py-2.5 font-mono text-[12px] font-semibold text-blue-400">
                    {a.leadId ? (
                      <Link href={`/admin/leads/${a.leadId._id}`} className="hover:underline">
                        {a.leadId.leadCode}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-ink-secondary">{a.serviceId?.name}</td>
                  <td className="px-4 py-2.5 font-medium text-white">
                    {a.providerId?.providerCode} ({a.providerId?.name})
                  </td>
                  <td className="px-4 py-2.5 capitalize">
                    {a.assignmentType} / {a.assignmentMode}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant={statusBadgeVariant(a.status)}>{a.status}</Badge>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-secondary">
                    {formatDateTime(a.createdAt)}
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
    </div>
  );
}
