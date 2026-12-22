"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  BellOff,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Inbox,
  Radio,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { ErrorState, Skeleton } from "@/components/ui/States";
import {
  AllocationOutcomeCard,
  LeadsTrendChart,
  ProviderAllocationCard,
  ProviderQuotaGridCard,
  ServiceDistributionCard,
  type DashboardChartsData,
} from "@/components/charts/DashboardCharts";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface DashboardStatsResponse {
  summary: {
    totalServices: number;
    activeServices: number;
    totalProviders: number;
    activeProviders: number;
    totalLeads: number;
    successfullyAllocatedLeads: number;
    pendingAllocations: number;
    leadsDistributedThisMonth: number;
    activeAssignmentsThisMonth: number;
    failedNotifications: number;
  };
  health: {
    databaseConnected: boolean;
    replicaSetTransactions: boolean;
    replicaSetName: string | null;
    socketServerOnline: boolean;
    connectedSocketClients: number;
    runtimeMode?: "vercel" | "node";
    pendingQueueCount: number;
    failedNotificationCount: number;
  };
}

interface RecentActivityResponse {
  recentLeads: Array<{
    _id: string;
    leadCode: string;
    customerName: string;
    city: string;
    allocationStatus: string;
    serviceId?: { name?: string };
    assignedProviders?: Array<{ providerCode: string }>;
    createdAt: string;
  }>;
  recentProviders: Array<{
    _id: string;
    providerCode: string;
    name: string;
    businessName: string;
    isActive: boolean;
    subscriptionStatus: string;
    createdAt: string;
  }>;
  recentAllocations: Array<{
    _id: string;
    assignmentType: string;
    assignmentMode: string;
    status: string;
    leadId?: { leadCode?: string };
    providerId?: { providerCode?: string; name?: string };
    serviceId?: { name?: string };
    createdAt: string;
  }>;
  recentPayments: Array<{
    _id: string;
    paymentReference: string;
    amount: number;
    currency: string;
    status: string;
    providerId?: { providerCode?: string; name?: string };
    createdAt: string;
  }>;
  recentLogs: Array<{
    _id: string;
    action: string;
    actorType: string;
    entityType: string;
    createdAt: string;
  }>;
}

export default function AdminDashboardPage() {
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [appliedRange, setAppliedRange] = useState({ dateFrom: "", dateTo: "" });

  const [stats, setStats] = useState<DashboardStatsResponse | null>(null);
  const [charts, setCharts] = useState<DashboardChartsData | null>(null);
  const [activity, setActivity] = useState<RecentActivityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (appliedRange.dateFrom) qs.set("dateFrom", appliedRange.dateFrom);
      if (appliedRange.dateTo) qs.set("dateTo", appliedRange.dateTo);
      const qStr = qs.toString() ? `?${qs.toString()}` : "";

      const [statsRes, chartsRes, actRes] = await Promise.all([
        fetch(`/api/admin/dashboard/stats${qStr}`, { cache: "no-store" }),
        fetch(`/api/admin/dashboard/charts${qStr}`, { cache: "no-store" }),
        fetch(`/api/admin/dashboard/recent-activity`, { cache: "no-store" }),
      ]);

      const [statsJson, chartsJson, actJson] = await Promise.all([
        statsRes.json(),
        chartsRes.json(),
        actRes.json(),
      ]);

      if (!statsRes.ok || !statsJson.success) {
        throw new Error(statsJson?.error?.message || "Failed loading dashboard statistics");
      }

      setStats(statsJson.data);
      setCharts(chartsJson.data);
      setActivity(actJson.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading dashboard data");
    } finally {
      setLoading(false);
    }
  }, [appliedRange]);

  useEffect(() => {
    fetchAll(false);
  }, [fetchAll]);

  useEffect(() => {
    const onRealtime = () => {
      fetchAll(true);
    };
    window.addEventListener("prowider:realtime", onRealtime);
    window.addEventListener("prowider:poll", onRealtime);
    return () => {
      window.removeEventListener("prowider:realtime", onRealtime);
      window.removeEventListener("prowider:poll", onRealtime);
    };
  }, [fetchAll]);

  const kpiCards = stats
    ? [
        {
          label: "Total Services",
          value: stats.summary.totalServices,
          sub: `${stats.summary.activeServices} active`,
          icon: Briefcase,
          tone: "text-blue-400 bg-brand-light",
        },
        {
          label: "Total Providers",
          value: stats.summary.totalProviders,
          sub: "Registered partners",
          icon: Users,
          tone: "text-indigo-300 bg-indigo-500/15",
        },
        {
          label: "Total Leads",
          value: stats.summary.totalLeads,
          sub: "Recorded enquiries",
          icon: Inbox,
          tone: "text-blue-400 bg-brand-light",
        },
        {
          label: "Allocated Leads",
          value: stats.summary.successfullyAllocatedLeads,
          sub: "Matched to 3 providers",
          icon: CheckCircle2,
          tone: "text-emerald-400 bg-emerald-500/15",
        },
        {
          label: "Pending Allocations",
          value: stats.summary.pendingAllocations,
          sub: "Awaiting retry/eligibility",
          icon: Clock,
          tone: "text-amber-400 bg-amber-500/15",
        },
        {
          label: "Active Providers",
          value: stats.summary.activeProviders,
          sub: "Eligible pool size",
          icon: Activity,
          tone: "text-emerald-400 bg-emerald-500/15",
        },
        {
          label: "Distributed This Month",
          value: stats.summary.leadsDistributedThisMonth,
          sub: `${stats.summary.activeAssignmentsThisMonth} assignments`,
          icon: Calendar,
          tone: "text-blue-400 bg-brand-light",
        },
        {
          label: "Failed Notifications",
          value: stats.summary.failedNotifications,
          sub: "Outbox retry queue",
          icon: BellOff,
          tone:
            stats.summary.failedNotifications > 0
              ? "text-red-400 bg-red-500/15"
              : "text-ink-secondary bg-slate-800",
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Operational Dashboard
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Real-time MongoDB telemetry across lead ingestion, 3-provider distribution, quotas, and
            webhooks.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedRange({ dateFrom, dateTo });
          }}
          className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:w-full max-sm:grid-cols-2"
        >
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-36 max-sm:w-full"
            aria-label="Date from"
          />
          <span className="text-[12px] text-ink-secondary max-sm:hidden">to</span>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-36 max-sm:w-full"
            aria-label="Date to"
          />
          <Button type="submit" size="sm" variant="secondary" className="max-sm:w-full">
            Apply Range
          </Button>
          {appliedRange.dateFrom || appliedRange.dateTo ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setDateFrom("");
                setDateTo("");
                setAppliedRange({ dateFrom: "", dateTo: "" });
              }}
            >
              Reset
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={() => fetchAll(false)} className="max-sm:w-full">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </form>
      </div>

      {error ? <ErrorState message={error} onRetry={() => fetchAll(false)} /> : null}

      {loading && !stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 max-sm:grid-cols-2 max-sm:gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : stats ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 max-sm:grid-cols-2 max-sm:gap-3">
          {kpiCards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.label}>
                <CardContent className="p-4 max-sm:p-3.5">
                  <div className="flex items-start justify-between max-sm:gap-2">
                    <div className="max-sm:min-w-0">
                      <p className="text-[12px] font-medium text-ink-secondary max-sm:truncate max-sm:text-[11px]">{card.label}</p>
                      <p className="mt-1.5 text-[26px] font-bold tracking-tight text-white tabular-nums max-sm:mt-1 max-sm:text-[22px]">
                        {card.value}
                      </p>
                      <p className="mt-1 text-[11px] text-ink-secondary max-sm:truncate">{card.sub}</p>
                    </div>
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-lg max-sm:h-8 max-sm:w-8 max-sm:shrink-0 ${card.tone}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}

      {stats ? (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 text-[12px]">
            <div className="flex items-center gap-2 font-medium text-white">
              <Database className="h-4 w-4 text-blue-400" />
              <span>MongoDB:</span>
              <Badge variant={stats.health.replicaSetTransactions ? "success" : "warning"}>
                {stats.health.replicaSetTransactions
                  ? `Replica Set ACID (${stats.health.replicaSetName || "rs0"})`
                  : "Standalone (No Multi-Doc TX)"}
              </Badge>
            </div>
            <div className="flex items-center gap-2 font-medium text-white">
              <Radio className="h-4 w-4 text-blue-400" />
              <span>Real-Time Sync:</span>
              <Badge
                variant={
                  stats.health.socketServerOnline
                    ? "success"
                    : stats.health.runtimeMode === "vercel"
                      ? "info"
                      : "neutral"
                }
              >
                {stats.health.socketServerOnline
                  ? `Live WebSockets (${stats.health.connectedSocketClients} connected)`
                  : stats.health.runtimeMode === "vercel"
                    ? "Serverless Auto-Sync (15s)"
                    : "API Mode"}
              </Badge>
            </div>
            <div className="flex items-center gap-2 font-medium text-white">
              <AlertTriangle className="h-4 w-4 text-blue-400" />
              <span>Pending Queue:</span>
              <Badge variant={stats.health.pendingQueueCount > 0 ? "warning" : "success"}>
                {stats.health.pendingQueueCount} pending
              </Badge>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {loading && !charts ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72" />
          <Skeleton className="h-72" />
        </div>
      ) : charts ? (
        <>
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <LeadsTrendChart data={charts.leadsOverTime} />
            </div>
            <div className="lg:col-span-5">
              <AllocationOutcomeCard outcome={charts.allocationOutcome} />
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ServiceDistributionCard items={charts.serviceWiseDistribution} />
            <ProviderAllocationCard items={charts.providerWiseAllocation} />
          </div>

          <ProviderQuotaGridCard items={charts.providerQuotaUtilization} />
        </>
      ) : null}

      {activity ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardHeader className="flex-row items-center justify-between max-sm:flex-wrap max-sm:gap-2">
              <div>
                <CardTitle>Recent Leads</CardTitle>
                <CardDescription>Latest customer enquiries and assigned providers</CardDescription>
              </div>
              <Link
                href="/admin/leads"
                className="text-[12px] font-medium text-blue-400 hover:underline"
              >
                View all leads →
              </Link>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5">Lead</th>
                    <th className="px-4 py-2.5">Service</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Providers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {activity.recentLeads.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-ink-secondary">
                        No leads created yet.
                      </td>
                    </tr>
                  ) : (
                    activity.recentLeads.map((lead) => (
                      <tr key={lead._id} className="hover:bg-surface-elevated/50">
                        <td className="px-4 py-2.5">
                          <Link
                            href={`/admin/leads/${lead._id}`}
                            className="font-mono text-[12px] font-semibold text-blue-400 hover:underline"
                          >
                            {lead.leadCode}
                          </Link>
                          <p className="text-[12px] text-white">{lead.customerName}</p>
                        </td>
                        <td className="px-4 py-2.5 text-[12px] text-ink-secondary">
                          {lead.serviceId?.name || "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={statusBadgeVariant(lead.allocationStatus)}>
                            {lead.allocationStatus}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-[12px] font-medium text-blue-300">
                          {lead.assignedProviders?.length
                            ? lead.assignedProviders.map((p) => p.providerCode).join(", ")
                            : "—"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader className="flex-row items-center justify-between max-sm:flex-wrap max-sm:gap-2">
                <div>
                  <CardTitle>Recent Allocation Activity</CardTitle>
                  <CardDescription>Latest lead-provider assignment events</CardDescription>
                </div>
                <Link
                  href="/admin/allocations"
                  className="text-[12px] font-medium text-blue-400 hover:underline"
                >
                  Details →
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-surface-border p-0">
                {activity.recentAllocations.length === 0 ? (
                  <p className="p-5 text-center text-[13px] text-ink-secondary">
                    No allocations recorded yet.
                  </p>
                ) : (
                  activity.recentAllocations.slice(0, 5).map((a) => (
                    <div key={a._id} className="flex items-center justify-between px-5 py-2.5 text-[12px] max-sm:gap-2 max-sm:px-4">
                      <div className="max-sm:min-w-0">
                        <p className="font-medium text-white max-sm:truncate">
                          <span className="font-mono text-slate-300">{a.leadId?.leadCode}</span> →{" "}
                          <span className="font-mono font-semibold text-blue-400">
                            {a.providerId?.providerCode}
                          </span>
                        </p>
                        <p className="text-[11px] text-ink-secondary max-sm:truncate">
                          {a.serviceId?.name} • {a.assignmentType} ({a.assignmentMode})
                        </p>
                      </div>
                      <Badge variant={statusBadgeVariant(a.status)}>{a.status}</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between max-sm:flex-wrap max-sm:gap-2">
                <div>
                  <CardTitle>Recent Payment Activity</CardTitle>
                  <CardDescription>Subscription transactions & webhook settlements</CardDescription>
                </div>
                <Link
                  href="/admin/payments"
                  className="text-[12px] font-medium text-blue-400 hover:underline"
                >
                  View all →
                </Link>
              </CardHeader>
              <CardContent className="divide-y divide-surface-border p-0">
                {activity.recentPayments.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 p-5 text-[13px] text-ink-secondary">
                    <CreditCard className="h-4 w-4" />
                    No payment transactions yet.
                  </div>
                ) : (
                  activity.recentPayments.slice(0, 5).map((p) => (
                    <div key={p._id} className="flex items-center justify-between px-5 py-2.5 text-[12px] max-sm:gap-2 max-sm:px-4">
                      <div className="max-sm:min-w-0">
                        <p className="font-mono font-semibold text-white max-sm:truncate">
                          {p.paymentReference}
                        </p>
                        <p className="text-[11px] text-ink-secondary max-sm:truncate">
                          {p.providerId?.providerCode} • {formatDateTime(p.createdAt)}
                        </p>
                      </div>
                      <div className="text-right max-sm:shrink-0">
                        <p className="font-semibold text-white tabular-nums">
                          {formatCurrency(p.amount, p.currency)}
                        </p>
                        <Badge variant={statusBadgeVariant(p.status)}>{p.status}</Badge>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}

      {activity ? (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Provider Registrations</CardTitle>
              <CardDescription>Active service partners and subscription readiness</CardDescription>
            </div>
            <Link
              href="/admin/providers"
              className="text-[12px] font-medium text-blue-400 hover:underline"
            >
              Manage providers →
            </Link>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Provider / Business</th>
                  <th className="px-4 py-2.5">Account Status</th>
                  <th className="px-4 py-2.5">Subscription</th>
                  <th className="px-4 py-2.5">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {activity.recentProviders.map((prov) => (
                  <tr key={prov._id} className="hover:bg-surface-elevated/50">
                    <td className="px-4 py-2.5 font-mono text-[12px] font-semibold text-blue-300">
                      <Link href={`/admin/providers/${prov._id}`} className="hover:underline">
                        {prov.providerCode}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-white">{prov.name}</p>
                      <p className="text-[11px] text-ink-secondary">{prov.businessName}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={prov.isActive ? "success" : "neutral"}>
                        {prov.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant={statusBadgeVariant(prov.subscriptionStatus)}>
                        {prov.subscriptionStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-secondary">
                      {formatDateTime(prov.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
