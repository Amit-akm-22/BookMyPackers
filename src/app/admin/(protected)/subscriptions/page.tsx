"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Plus, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface SubscriptionRow {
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
  providerId?: {
    _id: string;
    providerCode: string;
    name: string;
    businessName: string;
    monthlyLeadQuota: number;
    leadsReceivedThisMonth: number;
  };
  lastPaymentId?: {
    paymentReference: string;
    status: string;
  };
}

interface ProviderOption {
  _id: string;
  providerCode: string;
  name: string;
  businessName: string;
}

export default function AdminSubscriptionsPage() {
  const { addToast } = useToast();

  const [subs, setSubs] = useState<SubscriptionRow[]>([]);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    providerId: "",
    planName: "Monthly Pro - 10 Leads",
    amount: 99,
    currency: "USD",
    quotaLimit: 10,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        status: statusFilter,
      });
      const [subRes, provRes] = await Promise.all([
        fetch(`/api/admin/subscriptions?${qs.toString()}`, { cache: "no-store" }),
        fetch(`/api/admin/providers?limit=100`, { cache: "no-store" }),
      ]);
      const [subJson, provJson] = await Promise.all([subRes.json(), provRes.json()]);
      if (!subRes.ok || !subJson.success) {
        throw new Error(subJson?.error?.message || "Failed loading subscriptions");
      }
      setSubs(subJson.data.subscriptions || []);
      if (subJson.meta) setMeta(subJson.meta);
      if (provJson.success) {
        const list: ProviderOption[] = provJson.data.providers || [];
        setProviders(list);
        if (list.length > 0) {
          setForm((prev) => ({ ...prev, providerId: prev.providerId || list[0]._id }));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading subscriptions");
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

  async function handleInitiateSubscription(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed");
      addToast({
        variant: "info",
        title: "Pending Payment Created",
        description: `Reference ${json.data.payment.paymentReference} awaits signed webhook verification.`,
      });
      setCreateOpen(false);
      loadData();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Failed",
        description: err instanceof Error ? err.message : "Error initiating subscription",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Subscription Management
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Subscriptions activate and reset monthly quotas exclusively after HMAC-verified payment
            webhooks.
          </p>
        </div>
        <div className="flex items-center gap-2.5 max-sm:w-full max-sm:flex-wrap">
          <Link
            href="/admin/payments"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-surface-border bg-surface-card px-3.5 text-[13px] font-medium text-ink-main hover:bg-surface-elevated max-sm:flex-1 max-sm:justify-center"
          >
            View Payments & Webhooks
          </Link>
          <Button onClick={() => setCreateOpen(true)} className="max-sm:flex-1">
            <Plus className="h-4 w-4" />
            Initiate Subscription
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex items-center gap-2 text-[12px] text-ink-main">
            <ShieldCheck className="h-4 w-4 text-blue-400" />
            <span>
              Quota reset policy: Monthly quotas reset to plan limit only upon verified{" "}
              <code className="rounded bg-brand-light px-1.5 py-0.5 text-blue-300">
                payment.succeeded
              </code>{" "}
              webhook settlement.
            </span>
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-44 max-sm:w-full"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="expired">Expired</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
      </Card>

      {error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : subs.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-5 w-5" />}
          title="No subscriptions found"
          description="Initiate a subscription checkout for any provider to test renewal."
          action={<Button onClick={() => setCreateOpen(true)}>Initiate Subscription</Button>}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Plan & Period</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Quota Limit</th>
                  <th className="px-4 py-3">Payment Ref</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {subs.map((sub) => (
                  <tr key={sub._id} className="hover:bg-surface-elevated/50">
                    <td className="px-4 py-3">
                      {sub.providerId ? (
                        <Link
                          href={`/admin/providers/${sub.providerId._id}`}
                          className="font-medium text-blue-400 hover:underline"
                        >
                          {sub.providerId.providerCode} — {sub.providerId.name}
                        </Link>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-white">{sub.planName}</p>
                      <p className="font-mono text-[11px] text-ink-secondary">
                        Period: {sub.billingPeriodKey}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-white">
                      {formatCurrency(sub.amount, sub.currency)}
                    </td>
                    <td className="px-4 py-3 tabular-nums">{sub.quotaLimit} leads/mo</td>
                    <td className="px-4 py-3 font-mono text-[12px] text-ink-secondary">
                      {sub.lastPaymentId?.paymentReference || "Seeded"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(sub.status)}>{sub.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-ink-secondary">
                      {formatDateTime(sub.expiresAt)}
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

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Initiate Provider Subscription"
        description="Creates a pending subscription & payment reference. Activation requires signed webhook confirmation."
      >
        <form onSubmit={handleInitiateSubscription} className="space-y-4">
          <div>
            <Label htmlFor="sub-prov" required>
              Provider
            </Label>
            <Select
              id="sub-prov"
              value={form.providerId}
              onChange={(e) => setForm({ ...form, providerId: e.target.value })}
              required
              className="mt-1"
            >
              {providers.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.providerCode} — {p.name} ({p.businessName})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="sub-plan" required>
              Plan Name
            </Label>
            <Input
              id="sub-plan"
              value={form.planName}
              onChange={(e) => setForm({ ...form, planName: e.target.value })}
              required
              className="mt-1"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <Label htmlFor="sub-amt" required>
                Amount
              </Label>
              <Input
                id="sub-amt"
                type="number"
                min={1}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="sub-cur" required>
                Currency
              </Label>
              <Input
                id="sub-cur"
                maxLength={3}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="sub-quota" required>
                Quota Limit
              </Label>
              <Input
                id="sub-quota"
                type="number"
                min={1}
                max={1000}
                value={form.quotaLimit}
                onChange={(e) => setForm({ ...form, quotaLimit: Number(e.target.value) })}
                required
                className="mt-1"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create Pending Payment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
