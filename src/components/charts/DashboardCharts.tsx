"use client";

import React from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { QuotaBar } from "@/components/ui/QuotaBar";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";

export interface DashboardChartsData {
  leadsOverTime: Array<{ date: string; total: number; allocated: number; pending: number }>;
  serviceWiseDistribution: Array<{
    serviceId: string;
    serviceName: string;
    total: number;
    allocated: number;
    pending: number;
  }>;
  providerWiseAllocation: Array<{
    providerId: string;
    providerCode: string;
    providerName: string;
    assignments: number;
  }>;
  providerQuotaUtilization: Array<{
    providerId: string;
    providerCode: string;
    name: string;
    used: number;
    quota: number;
    remaining: number;
    utilizationPercent: number;
    isActive: boolean;
    subscriptionStatus: string;
  }>;
  allocationOutcome: {
    allocated: number;
    pendingAllocation: number;
    pending: number;
    failed: number;
  };
}

export function LeadsTrendChart({
  data,
}: {
  data: DashboardChartsData["leadsOverTime"];
}) {
  const maxVal = Math.max(1, ...data.map((d) => d.total));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Leads Generated Over Time</CardTitle>
        <CardDescription>Daily enquiry volume split by allocated vs. pending</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-52 items-center justify-center text-[13px] text-ink-secondary">
            No lead activity recorded in the selected date window.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex h-48 items-end gap-2 border-b border-surface-border pb-2 pt-4">
              {data.map((point) => {
                const totalHeightPct = Math.max(6, Math.round((point.total / maxVal) * 100));
                const allocatedPct =
                  point.total > 0 ? Math.round((point.allocated / point.total) * 100) : 0;
                return (
                  <div
                    key={point.date}
                    className="group relative flex h-full flex-1 flex-col items-center justify-end"
                  >
                    <div className="pointer-events-none absolute -top-7 z-10 hidden whitespace-nowrap rounded border border-surface-border bg-surface-elevated px-2 py-0.5 text-[10px] font-medium text-white shadow group-hover:block">
                      {point.date}: {point.total} ({point.allocated} allocated, {point.pending}{" "}
                      pending)
                    </div>
                    <div
                      className="flex w-full max-w-[34px] flex-col justify-end overflow-hidden rounded-t-md bg-amber-500/40 transition-all"
                      style={{ height: `${totalHeightPct}%` }}
                    >
                      <div
                        className="w-full bg-brand-primary transition-all"
                        style={{ height: `${allocatedPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-secondary max-sm:flex-wrap max-sm:gap-2">
              <span>{data[0]?.date}</span>
              <div className="flex items-center gap-4 max-sm:flex-wrap max-sm:gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" />
                  Allocated
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/60" />
                  Pending / Other
                </span>
              </div>
              <span>{data[data.length - 1]?.date}</span>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function AllocationOutcomeCard({
  outcome,
}: {
  outcome: DashboardChartsData["allocationOutcome"];
}) {
  const total =
    outcome.allocated + outcome.pendingAllocation + outcome.pending + outcome.failed;
  const allocatedPct = total > 0 ? Math.round((outcome.allocated / total) * 100) : 0;
  const pendingPct =
    total > 0 ? Math.round(((outcome.pendingAllocation + outcome.pending) / total) * 100) : 0;
  const failedPct = total > 0 ? Math.max(0, 100 - allocatedPct - pendingPct) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Allocation Success vs. Pending</CardTitle>
        <CardDescription>Distribution integrity across all active leads</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex items-baseline justify-between">
          <div>
            <span className="text-3xl font-bold text-white tabular-nums">
              {allocatedPct}%
            </span>
            <span className="ml-2 text-[12px] text-ink-secondary">allocation success rate</span>
          </div>
          <span className="text-[12px] font-medium text-ink-secondary tabular-nums">
            {total} total leads
          </span>
        </div>

        <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
          {allocatedPct > 0 ? (
            <div className="bg-emerald-500" style={{ width: `${allocatedPct}%` }} />
          ) : null}
          {pendingPct > 0 ? (
            <div className="bg-amber-500" style={{ width: `${pendingPct}%` }} />
          ) : null}
          {failedPct > 0 ? (
            <div className="bg-red-500" style={{ width: `${failedPct}%` }} />
          ) : null}
        </div>

        <div className="grid grid-cols-3 gap-3 text-[12px] max-sm:gap-2">
          <div className="rounded-lg border border-surface-border bg-surface-bg p-3 max-sm:p-2.5">
            <p className="text-ink-secondary">Allocated</p>
            <p className="mt-1 text-[18px] font-bold text-emerald-400 tabular-nums max-sm:text-[16px]">
              {outcome.allocated}
            </p>
          </div>
          <div className="rounded-lg border border-surface-border bg-surface-bg p-3 max-sm:p-2.5">
            <p className="text-ink-secondary">Pending</p>
            <p className="mt-1 text-[18px] font-bold text-amber-400 tabular-nums max-sm:text-[16px]">
              {outcome.pendingAllocation + outcome.pending}
            </p>
          </div>
          <div className="rounded-lg border border-surface-border bg-surface-bg p-3 max-sm:p-2.5">
            <p className="text-ink-secondary">Failed</p>
            <p className="mt-1 text-[18px] font-bold text-red-400 tabular-nums max-sm:text-[16px]">
              {outcome.failed}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function ServiceDistributionCard({
  items,
}: {
  items: DashboardChartsData["serviceWiseDistribution"];
}) {
  const maxTotal = Math.max(1, ...items.map((i) => i.total));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Service-Wise Lead Distribution</CardTitle>
        <CardDescription>Total enquiries and allocation status per service</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-ink-secondary">
            No service leads recorded yet.
          </p>
        ) : (
          <div className="space-y-4">
            {items.map((svc) => (
              <div key={String(svc.serviceId)} className="space-y-1.5">
                <div className="flex items-center justify-between text-[13px] max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-0.5">
                  <span className="font-medium text-white">{svc.serviceName}</span>
                  <span className="text-[12px] text-ink-secondary tabular-nums">
                    <strong className="text-white">{svc.total}</strong> total ({svc.allocated}{" "}
                    allocated, {svc.pending} pending)
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-brand-primary transition-all"
                    style={{ width: `${Math.round((svc.total / maxTotal) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ProviderAllocationCard({
  items,
}: {
  items: DashboardChartsData["providerWiseAllocation"];
}) {
  const maxAssign = Math.max(1, ...items.map((i) => i.assignments));
  return (
    <Card>
      <CardHeader>
        <CardTitle>Provider-Wise Lead Allocation</CardTitle>
        <CardDescription>Active lead assignments distributed across providers</CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-ink-secondary">
            No provider assignments recorded yet.
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((row) => (
              <div key={String(row.providerId)} className="flex items-center gap-3 text-[12px]">
                <span className="w-10 shrink-0 font-mono font-semibold text-blue-300">
                  {row.providerCode}
                </span>
                <div className="flex-1">
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all"
                      style={{ width: `${Math.round((row.assignments / maxAssign) * 100)}%` }}
                    />
                  </div>
                </div>
                <span className="w-16 text-right font-semibold text-white tabular-nums">
                  {row.assignments} leads
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function ProviderQuotaGridCard({
  items,
}: {
  items: DashboardChartsData["providerQuotaUtilization"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Provider Monthly Quota Utilization</CardTitle>
        <CardDescription>
          Live monthly lead quota capacity (enforced atomically at max 10/period by default)
        </CardDescription>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-ink-secondary">No providers found.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {items.map((p) => (
              <div
                key={p.providerId}
                className="water-glitter rounded-lg border border-surface-border bg-surface-bg p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-[12px] font-bold text-blue-300">
                      {p.providerCode}
                    </span>
                    <p className="truncate text-[13px] font-medium text-white">{p.name}</p>
                  </div>
                  <Badge
                    variant={
                      !p.isActive
                        ? "neutral"
                        : p.remaining === 0
                          ? "error"
                          : statusBadgeVariant(p.subscriptionStatus)
                    }
                  >
                    {!p.isActive ? "Inactive" : p.remaining === 0 ? "Quota Full" : "Eligible"}
                  </Badge>
                </div>
                <div className="mt-3">
                  <QuotaBar used={p.used} total={p.quota} compact />
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
