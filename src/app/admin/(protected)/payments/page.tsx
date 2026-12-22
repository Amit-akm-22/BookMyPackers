"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, RefreshCw, ShieldAlert, Webhook } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { Pagination } from "@/components/ui/Pagination";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { formatCurrency, formatDateTime } from "@/lib/utils";

interface PaymentRow {
  _id: string;
  paymentReference: string;
  amount: number;
  currency: string;
  status: string;
  gateway: string;
  failureReason?: string | null;
  paidAt?: string | null;
  createdAt: string;
  providerId?: { providerCode: string; name: string };
  subscriptionId?: { planName: string; status: string; quotaLimit: number };
}

interface PaymentEventRow {
  _id: string;
  eventId: string;
  paymentReference: string;
  eventType: string;
  signatureValid: boolean;
  processingStatus: string;
  errorMessage?: string | null;
  createdAt: string;
  providerId?: { providerCode: string; name: string };
}

export default function AdminPaymentsPage() {
  const { addToast } = useToast();

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [events, setEvents] = useState<PaymentEventRow[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [simulatingRef, setSimulatingRef] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        status: statusFilter,
      });
      const res = await fetch(`/api/admin/payments?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed loading");
      setPayments(json.data.payments || []);
      setEvents(json.data.events || []);
      if (json.meta) setMeta(json.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading payments");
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

  async function triggerWebhookSimulation(
    paymentReference: string,
    scenario: "success" | "failed" | "duplicate" | "invalid_signature"
  ) {
    setSimulatingRef(paymentReference);
    try {
      const res = await fetch("/api/admin/test-tools/simulate-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentReference, scenario }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Simulation failed");

      const statusCode =
        scenario === "duplicate"
          ? json.data?.secondAttempt?.statusCode
          : json.data?.outcome?.statusCode;
      addToast({
        variant: statusCode === 200 ? "success" : "warning",
        title: `Webhook (${scenario})`,
        description: `HTTP ${statusCode} — see Webhook Security Events log below.`,
      });
      loadData();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Simulation Error",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSimulatingRef(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Payments & Webhook Security Ledger
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Track payment settlements, HMAC-SHA256 signature verification outcomes, and duplicate
            webhook rejections.
          </p>
        </div>
        <div className="flex items-center gap-2.5 max-sm:w-full max-sm:flex-wrap">
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="w-40 max-sm:min-w-0 max-sm:flex-1"
          >
            <option value="all">All Payments</option>
            <option value="pending">Pending</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
          </Select>
          <Button variant="outline" onClick={loadData}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Payment Transactions</CardTitle>
              <CardDescription>
                Pending payments can be settled via signed webhook simulation or external callback
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Provider</th>
                    <th className="px-4 py-3">Plan</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Created</th>
                    <th className="px-4 py-3 text-right">Webhook Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-ink-secondary">
                        No payment records found yet. Initiate one in Subscriptions or Testing
                        Tools.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p._id} className="hover:bg-surface-elevated/50">
                        <td className="px-4 py-3 font-mono text-[12px] font-bold text-blue-300">
                          {p.paymentReference}
                        </td>
                        <td className="px-4 py-3 text-white">
                          {p.providerId?.providerCode} — {p.providerId?.name}
                        </td>
                        <td className="px-4 py-3 text-[12px] text-ink-secondary">
                          {p.subscriptionId?.planName || "—"}
                        </td>
                        <td className="px-4 py-3 font-semibold tabular-nums text-white">
                          {formatCurrency(p.amount, p.currency)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusBadgeVariant(p.status)}>{p.status}</Badge>
                          {p.failureReason ? (
                            <p className="mt-0.5 text-[11px] text-red-400">{p.failureReason}</p>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-[12px] text-ink-secondary">
                          {formatDateTime(p.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            {p.status === "pending" ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  loading={simulatingRef === p.paymentReference}
                                  onClick={() =>
                                    triggerWebhookSimulation(p.paymentReference, "success")
                                  }
                                >
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Verify Success
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  loading={simulatingRef === p.paymentReference}
                                  onClick={() =>
                                    triggerWebhookSimulation(p.paymentReference, "failed")
                                  }
                                >
                                  Fail
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                loading={simulatingRef === p.paymentReference}
                                onClick={() =>
                                  triggerWebhookSimulation(p.paymentReference, "duplicate")
                                }
                              >
                                Test Duplicate
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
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

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Webhook className="h-4 w-4 text-blue-400" />
                Webhook Event Audit Log
              </CardTitle>
              <CardDescription>
                Every valid, duplicate, failed, and invalid-signature callback persisted in MongoDB
              </CardDescription>
            </CardHeader>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
                  <tr>
                    <th className="px-4 py-2.5">Event ID</th>
                    <th className="px-4 py-2.5">Payment Ref</th>
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">HMAC Signature</th>
                    <th className="px-4 py-2.5">Outcome</th>
                    <th className="px-4 py-2.5">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {events.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-ink-secondary">
                        No webhook events received yet.
                      </td>
                    </tr>
                  ) : (
                    events.map((ev) => (
                      <tr key={ev._id}>
                        <td className="px-4 py-2.5 font-mono text-white">{ev.eventId}</td>
                        <td className="px-4 py-2.5 font-mono text-blue-300">
                          {ev.paymentReference}
                        </td>
                        <td className="px-4 py-2.5">{ev.eventType}</td>
                        <td className="px-4 py-2.5">
                          {ev.signatureValid ? (
                            <Badge variant="success">Valid HMAC</Badge>
                          ) : (
                            <Badge variant="error">
                              <ShieldAlert className="h-3 w-3" /> Invalid
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge variant={statusBadgeVariant(ev.processingStatus)}>
                            {ev.processingStatus}
                          </Badge>
                          {ev.errorMessage ? (
                            <p className="mt-0.5 text-[11px] text-ink-secondary">
                              {ev.errorMessage}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-4 py-2.5 text-ink-secondary">
                          {formatDateTime(ev.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
