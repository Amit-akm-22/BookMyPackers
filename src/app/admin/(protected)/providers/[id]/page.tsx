"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Building2, CreditCard, Mail, MapPin, Phone } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { QuotaBar } from "@/components/ui/QuotaBar";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface ProviderDetailPayload {
  provider: {
    _id: string;
    providerCode: string;
    name: string;
    email: string;
    mobile: string;
    businessName: string;
    city: string;
    servicesOffered: Array<{ _id: string; name: string; status: string }>;
    monthlyLeadQuota: number;
    leadsReceivedThisMonth: number;
    remainingQuota: number;
    billingPeriodKey: string;
    isActive: boolean;
    subscriptionStatus: string;
    subscriptionExpiresAt?: string | null;
    createdAt: string;
  };
  assignments: Array<{
    _id: string;
    assignmentType: string;
    assignmentMode: string;
    status: string;
    createdAt: string;
    leadId?: {
      _id: string;
      leadCode: string;
      customerName: string;
      city: string;
      allocationStatus: string;
    };
    serviceId?: { name: string };
  }>;
  subscriptions: Array<{
    _id: string;
    planName: string;
    amount: number;
    currency: string;
    quotaLimit: number;
    billingPeriodKey: string;
    status: string;
    startsAt: string;
    expiresAt: string;
    activatedAt?: string | null;
  }>;
}

export default function AdminProviderDetailPage() {
  const params = useParams<{ id: string }>();
  const { addToast } = useToast();

  const [data, setData] = useState<ProviderDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/providers/${params.id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed loading provider detail");
      }
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading provider detail");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function toggleActive() {
    if (!data) return;
    setToggling(true);
    try {
      const res = await fetch(`/api/admin/providers/${data.provider._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !data.provider.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Update failed");
      addToast({
        variant: "success",
        title: "Provider Status Updated",
        description: `${data.provider.providerCode} is now ${
          data.provider.isActive ? "Inactive" : "Active"
        }.`,
      });
      loadDetail();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Update Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setToggling(false);
    }
  }

  if (loading) return <Skeleton className="h-96" />;
  if (error || !data) {
    return <ErrorState message={error || "Provider not found"} onRetry={loadDetail} />;
  }

  const { provider, assignments, subscriptions } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/providers"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-surface-border bg-surface-card text-ink-secondary hover:bg-surface-elevated hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-md bg-brand-primary px-2 py-0.5 font-mono text-[13px] font-bold text-white">
                {provider.providerCode}
              </span>
              <h1 className="text-[24px] font-bold text-white max-sm:text-[20px]">{provider.name}</h1>
              <Badge variant={provider.isActive ? "success" : "neutral"}>
                {provider.isActive ? "Active" : "Inactive"}
              </Badge>
              <Badge variant={statusBadgeVariant(provider.subscriptionStatus)}>
                Subscription: {provider.subscriptionStatus}
              </Badge>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-secondary">{provider.businessName}</p>
          </div>
        </div>

        <Button
          variant={provider.isActive ? "outline" : "primary"}
          onClick={toggleActive}
          loading={toggling}
        >
          {provider.isActive ? "Deactivate Provider" : "Activate Provider"}
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Partner Profile</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-[13px]">
            <div className="flex items-center gap-2 text-ink-main">
              <Building2 className="h-4 w-4 text-blue-400" />
              <span>{provider.businessName}</span>
            </div>
            <div className="flex items-center gap-2 text-ink-main">
              <Mail className="h-4 w-4 text-blue-400 max-sm:shrink-0" />
              <span className="max-sm:break-all">{provider.email}</span>
            </div>
            <div className="flex items-center gap-2 text-ink-main">
              <Phone className="h-4 w-4 text-blue-400" />
              <span>{provider.mobile}</span>
            </div>
            <div className="flex items-center gap-2 text-ink-main">
              <MapPin className="h-4 w-4 text-blue-400" />
              <span>{provider.city}</span>
            </div>
            <div className="pt-2">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                Assigned Services
              </p>
              <div className="flex flex-wrap gap-1.5">
                {provider.servicesOffered.map((s) => (
                  <Badge key={s._id} variant="info">
                    {s.name}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Monthly Quota & Billing Capacity</CardTitle>
            <CardDescription>
              Billing Period: {provider.billingPeriodKey} • Enforced atomically during allocation
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <QuotaBar used={provider.leadsReceivedThisMonth} total={provider.monthlyLeadQuota} />
            <div className="grid grid-cols-3 gap-4 max-sm:grid-cols-1 max-sm:gap-3">
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3.5">
                <p className="text-[12px] text-ink-secondary">Monthly Quota</p>
                <p className="mt-1 text-[22px] font-bold text-white tabular-nums">
                  {provider.monthlyLeadQuota}
                </p>
              </div>
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3.5">
                <p className="text-[12px] text-ink-secondary">Leads Received</p>
                <p className="mt-1 text-[22px] font-bold text-blue-400 tabular-nums">
                  {provider.leadsReceivedThisMonth}
                </p>
              </div>
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3.5">
                <p className="text-[12px] text-ink-secondary">Remaining Quota</p>
                <p
                  className={`mt-1 text-[22px] font-bold tabular-nums ${
                    provider.remainingQuota === 0 ? "text-red-400" : "text-emerald-400"
                  }`}
                >
                  {provider.remainingQuota}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Assigned Lead History ({assignments.length})</CardTitle>
          <CardDescription>Every lead routed to {provider.providerCode}</CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5">Lead Ref</th>
                <th className="px-4 py-2.5">Customer</th>
                <th className="px-4 py-2.5">Service</th>
                <th className="px-4 py-2.5">Type / Mode</th>
                <th className="px-4 py-2.5">Assignment Status</th>
                <th className="px-4 py-2.5">Assigned At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {assignments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-ink-secondary">
                    No leads assigned to this provider yet.
                  </td>
                </tr>
              ) : (
                assignments.map((a) => (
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
                    <td className="px-4 py-2.5 text-white">
                      {a.leadId?.customerName} ({a.leadId?.city})
                    </td>
                    <td className="px-4 py-2.5 text-ink-secondary">{a.serviceId?.name}</td>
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Subscription History</CardTitle>
          <CardDescription>Plan periods and quota renewals</CardDescription>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              <tr>
                <th className="px-4 py-2.5">Plan</th>
                <th className="px-4 py-2.5">Amount</th>
                <th className="px-4 py-2.5">Quota</th>
                <th className="px-4 py-2.5">Period</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-border">
              {subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-ink-secondary">
                    <CreditCard className="mx-auto mb-1 h-5 w-5" />
                    No subscription history recorded.
                  </td>
                </tr>
              ) : (
                subscriptions.map((sub) => (
                  <tr key={sub._id}>
                    <td className="px-4 py-2.5 font-medium text-white">{sub.planName}</td>
                    <td className="px-4 py-2.5 tabular-nums text-white">
                      {formatCurrency(sub.amount, sub.currency)}
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{sub.quotaLimit} leads</td>
                    <td className="px-4 py-2.5 font-mono text-[12px]">{sub.billingPeriodKey}</td>
                    <td className="px-4 py-2.5">
                      <Badge variant={statusBadgeVariant(sub.status)}>{sub.status}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-[12px] text-ink-secondary">
                      {formatDateTime(sub.expiresAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
