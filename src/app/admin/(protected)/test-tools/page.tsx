"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CreditCard,
  FlaskConical,
  Play,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/FormControls";
import { QuotaBar } from "@/components/ui/QuotaBar";
import { Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";

interface StateSnapshot {
  providers: Array<{
    _id: string;
    providerCode: string;
    name: string;
    isActive: boolean;
    subscriptionStatus: string;
    monthlyLeadQuota: number;
    leadsReceivedThisMonth: number;
    remainingQuota: number;
  }>;
  services: Array<{ _id: string; name: string; slug: string; status: string }>;
  pendingLeads: Array<{
    _id: string;
    leadCode: string;
    pendingReason?: string | null;
    serviceId?: { name: string };
  }>;
  failedNotifications: Array<{
    _id: string;
    notificationCode: string;
    lastError?: string | null;
  }>;
  pendingPayments: Array<{
    _id: string;
    paymentReference: string;
    amount: number;
    currency: string;
    providerId?: { providerCode: string; name: string };
  }>;
  recentPaymentEvents: Array<{
    _id: string;
    eventId: string;
    paymentReference: string;
    eventType: string;
    processingStatus: string;
  }>;
}

interface LogEntry {
  id: string;
  title: string;
  timestamp: string;
  ok: boolean;
  summary: string;
  details: unknown;
}

export default function AdminTestToolsPage() {
  const { addToast } = useToast();

  const [snapshot, setSnapshot] = useState<StateSnapshot | null>(null);
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [selectedPaymentRef, setSelectedPaymentRef] = useState("");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/test-tools/provider-quotas", { cache: "no-store" });
      const json = await res.json();
      if (json.success) {
        const d: StateSnapshot = json.data;
        setSnapshot(d);
        if (d.services.length > 0 && !selectedServiceId) {
          setSelectedServiceId(d.services[0]._id);
        }
        if (d.providers.length > 0 && !selectedProviderId) {
          setSelectedProviderId(d.providers[0]._id);
        }
        if (d.pendingPayments.length > 0 && !selectedPaymentRef) {
          setSelectedPaymentRef(d.pendingPayments[0].paymentReference);
        }
      }
    } catch {
      // ignore
    }
  }, [selectedServiceId, selectedProviderId, selectedPaymentRef]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  function pushLog(title: string, ok: boolean, summary: string, details: unknown) {
    setLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        timestamp: new Date().toLocaleTimeString(),
        ok,
        summary,
        details,
      },
      ...prev.slice(0, 14),
    ]);
  }

  async function runSingleTest(
    mode: "single" | "duplicate" | "different_service_same_mobile" | "failed_notification",
    overrideServiceId?: string,
    label?: string
  ) {
    const key = label || mode;
    setBusyAction(key);
    try {
      const res = await fetch("/api/admin/test-tools/generate-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          serviceId: overrideServiceId || selectedServiceId || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Test failed");

      let summary = "Completed";
      if (mode === "duplicate") {
        summary = `First lead ${json.data.firstLead.leadCode} created; duplicate rejected: ${json.data.duplicateRejected}`;
      } else if (mode === "different_service_same_mobile") {
        summary = `Same mobile allowed across 2 services: ${json.data.firstLead.leadCode} & ${json.data.secondLead.leadCode}`;
      } else {
        const l = json.data.lead;
        summary = `${l.leadCode} -> ${l.allocationStatus} (${l.assignedProviders.join(", ") || l.pendingReason})`;
      }

      pushLog(label || `Lead Test: ${mode}`, true, summary, json.data);
      addToast({ variant: "success", title: "Test Executed", description: summary });
      loadSnapshot();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Test execution error";
      pushLog(label || `Lead Test: ${mode}`, false, msg, null);
      addToast({ variant: "error", title: "Test Error", description: msg });
    } finally {
      setBusyAction(null);
    }
  }

  async function runBulkTest(count: number) {
    const key = `bulk-${count}`;
    setBusyAction(key);
    try {
      const res = await fetch("/api/admin/test-tools/generate-bulk-leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: selectedServiceId || undefined,
          count,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Bulk test failed");

      const s = json.data.summary;
      const inv = json.data.invariants;
      const summary = `${count} concurrent requests: ${s.allocatedCount} allocated, ${s.pendingCount} pending, maxQuota=${inv.maxQuotaObserved}, 3-provider-invariant=${inv.everyAllocatedHas3Providers}`;

      pushLog(`Concurrency Burst (${count}x)`, true, summary, json.data);
      addToast({ variant: "success", title: `Burst (${count}x) Finished`, description: summary });
      loadSnapshot();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bulk test error";
      pushLog(`Concurrency Burst (${count}x)`, false, msg, null);
      addToast({ variant: "error", title: "Burst Failed", description: msg });
    } finally {
      setBusyAction(null);
    }
  }

  async function runToggleProvider(
    action: "deactivate" | "activate" | "exhaust_quota" | "expire_subscription" | "restore_subscription"
  ) {
    if (!selectedProviderId) return;
    setBusyAction(`prov-${action}`);
    try {
      const res = await fetch("/api/admin/test-tools/toggle-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: selectedProviderId, action }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed");
      pushLog(`Provider State (${action})`, true, json.message, json.data.provider);
      addToast({ variant: "info", title: "Provider Updated", description: json.message });
      loadSnapshot();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function runSimulatePayment() {
    if (!selectedProviderId) return;
    setBusyAction("sim-pay");
    try {
      const res = await fetch("/api/admin/test-tools/simulate-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerId: selectedProviderId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed");
      const ref = json.data.payment.paymentReference;
      setSelectedPaymentRef(ref);
      pushLog("Create Pending Payment", true, `Created ${ref}`, json.data.payment);
      addToast({
        variant: "info",
        title: "Pending Payment Created",
        description: `Reference ${ref} ready for webhook testing.`,
      });
      loadSnapshot();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function runSimulateWebhook(
    scenario: "success" | "failed" | "duplicate" | "invalid_signature"
  ) {
    if (!selectedPaymentRef) {
      addToast({
        variant: "warning",
        title: "No Payment Reference",
        description: "Click 'Create Pending Payment' first to generate a payment reference.",
      });
      return;
    }
    setBusyAction(`wh-${scenario}`);
    try {
      const res = await fetch("/api/admin/test-tools/simulate-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentReference: selectedPaymentRef, scenario }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed");

      const status =
        scenario === "duplicate"
          ? `1st=${json.data.firstAttempt.statusCode}, 2nd=${json.data.secondAttempt.statusCode} (duplicate rejected)`
          : `HTTP ${json.data.outcome.statusCode}`;
      pushLog(`Webhook Test (${scenario})`, true, `${selectedPaymentRef}: ${status}`, json.data);
      addToast({ variant: "success", title: `Webhook (${scenario})`, description: status });
      loadSnapshot();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Webhook Test Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function runRetryAll(target: "allocations" | "notifications") {
    setBusyAction(`retry-${target}`);
    try {
      const res = await fetch("/api/admin/test-tools/retry-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Retry failed");
      const summary = `Attempted ${json.data.attempted}, succeeded ${json.data.succeeded}`;
      pushLog(`Retry All (${target})`, true, summary, json.data);
      addToast({ variant: "success", title: "Recovery Complete", description: summary });
      loadSnapshot();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Recovery Error",
        description: err instanceof Error ? err.message : "Failed",
      });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Operational Testing & Simulation Workbench
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Every action executes directly against MongoDB transactions, unique indexes, rotation
            state, and HMAC webhook security.
          </p>
        </div>
        <Button variant="outline" onClick={loadSnapshot} className="max-sm:w-full">
          <RefreshCw className="h-4 w-4" />
          Sync Live DB State
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-blue-400" />
              Lead Ingestion & Concurrency Tests
            </CardTitle>
            <CardDescription>
              Test single creation, duplicate mobile protection, and parallel bursts
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-ink-secondary">
                Target Service
              </label>
              <Select
                value={selectedServiceId}
                onChange={(e) => setSelectedServiceId(e.target.value)}
              >
                {snapshot?.services.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.status})
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={busyAction === "single"}
                onClick={() => runSingleTest("single")}
              >
                <Play className="h-3.5 w-3.5" />
                Generate 1 Lead
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "bulk-10"}
                onClick={() => runBulkTest(10)}
              >
                10 Simultaneous Leads
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "bulk-20"}
                onClick={() => runBulkTest(20)}
              >
                20 Simultaneous Leads
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busyAction === "duplicate"}
                onClick={() => runSingleTest("duplicate")}
              >
                Test Duplicate Enquiry
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busyAction === "different_service_same_mobile"}
                onClick={() => runSingleTest("different_service_same_mobile")}
              >
                Same Mobile, Diff Services
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busyAction === "failed_notification"}
                onClick={() => runSingleTest("failed_notification")}
              >
                Simulate Failed Notification
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-blue-400" />
              Allocation Strategy & Provider State Tests
            </CardTitle>
            <CardDescription>
              Verify Service 1/2/3 rules, rotation fairness, inactive skips, and mandatory failure
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {snapshot?.services.slice(0, 3).map((s) => (
                <Button
                  key={s._id}
                  size="sm"
                  variant="secondary"
                  loading={busyAction === `test-${s.slug}`}
                  onClick={() => runSingleTest("single", s._id, `test-${s.slug}`)}
                >
                  Test {s.name} Allocation
                </Button>
              ))}
            </div>

            <div className="border-t border-surface-border pt-3">
              <label className="mb-1 block text-[12px] font-medium text-ink-secondary">
                Toggle Provider State (for inactive / exhausted quota / mandatory failure tests)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={selectedProviderId}
                  onChange={(e) => setSelectedProviderId(e.target.value)}
                  className="w-52 max-sm:w-full"
                >
                  {snapshot?.providers.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.providerCode} — {p.name} ({p.leadsReceivedThisMonth}/{p.monthlyLeadQuota})
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyAction === "prov-deactivate"}
                  onClick={() => runToggleProvider("deactivate")}
                >
                  Deactivate
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyAction === "prov-activate"}
                  onClick={() => runToggleProvider("activate")}
                >
                  Activate
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyAction === "prov-exhaust_quota"}
                  onClick={() => runToggleProvider("exhaust_quota")}
                >
                  Exhaust Quota
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-blue-400" />
              Subscription & Payment Webhook Tests
            </CardTitle>
            <CardDescription>
              Create pending payment, sign HMAC-SHA256 webhooks, or test tampered/duplicate calls
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                loading={busyAction === "sim-pay"}
                onClick={runSimulatePayment}
                className="max-sm:w-full"
              >
                1. Create Pending Payment ({snapshot?.providers.find((p) => p._id === selectedProviderId)?.providerCode || "Provider"})
              </Button>
              <Select
                value={selectedPaymentRef}
                onChange={(e) => setSelectedPaymentRef(e.target.value)}
                className="w-56 max-sm:w-full"
              >
                <option value="">Select payment reference...</option>
                {snapshot?.pendingPayments.map((pay) => (
                  <option key={pay._id} value={pay.paymentReference}>
                    {pay.paymentReference} ({pay.providerId?.providerCode})
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "wh-success"}
                onClick={() => runSimulateWebhook("success")}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Simulate Success Webhook
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busyAction === "wh-failed"}
                onClick={() => runSimulateWebhook("failed")}
              >
                Simulate Failed Payment
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busyAction === "wh-duplicate"}
                onClick={() => runSimulateWebhook("duplicate")}
              >
                Trigger Duplicate Webhook
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={busyAction === "wh-invalid_signature"}
                onClick={() => runSimulateWebhook("invalid_signature")}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Trigger Invalid Signature
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RotateCw className="h-4 w-4 text-blue-400" />
              Recovery & Retry Operations
            </CardTitle>
            <CardDescription>
              Re-process pending allocations or retry failed outbox notifications safely
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                <span className="text-[11px] text-ink-secondary">Pending Allocations</span>
                <p className="mt-1 text-[20px] font-bold text-amber-400 tabular-nums">
                  {snapshot?.pendingLeads.length ?? 0}
                </p>
              </div>
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                <span className="text-[11px] text-ink-secondary">Failed Notifications</span>
                <p className="mt-1 text-[20px] font-bold text-red-400 tabular-nums">
                  {snapshot?.failedNotifications.length ?? 0}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "retry-allocations"}
                onClick={() => runRetryAll("allocations")}
              >
                Retry All Pending Allocations
              </Button>
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "retry-notifications"}
                onClick={() => runRetryAll("notifications")}
              >
                Retry All Failed Notifications
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-400" />
            Live Provider Quota Snapshot
          </CardTitle>
          <CardDescription>Real-time MongoDB counts across all registered providers</CardDescription>
        </CardHeader>
        <CardContent>
          {!snapshot ? (
            <Skeleton className="h-32" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {snapshot.providers.map((p) => (
                <div
                  key={p._id}
                  className="rounded-lg border border-surface-border bg-surface-bg p-3 text-[12px]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-blue-300">
                      {p.providerCode} — {p.name}
                    </span>
                    <Badge variant={p.isActive ? statusBadgeVariant(p.subscriptionStatus) : "neutral"}>
                      {!p.isActive ? "Inactive" : p.subscriptionStatus}
                    </Badge>
                  </div>
                  <div className="mt-2">
                    <QuotaBar used={p.leadsReceivedThisMonth} total={p.monthlyLeadQuota} compact />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Test Execution Results Log</CardTitle>
          <CardDescription>Detailed database outcomes from this workbench session</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {logs.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-ink-secondary">
              Run any test scenario above to inspect real-time results and MongoDB invariant
              checks.
            </p>
          ) : (
            logs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-surface-border bg-surface-bg p-3.5 text-[12px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={entry.ok ? "success" : "error"}>
                      {entry.ok ? "PASS" : "ERROR"}
                    </Badge>
                    <span className="font-semibold text-white">{entry.title}</span>
                  </div>
                  <span className="font-mono text-[11px] text-ink-secondary">
                    {entry.timestamp}
                  </span>
                </div>
                <p className="mt-1.5 text-[13px] text-ink-main">{entry.summary}</p>
                {entry.details ? (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-blue-400">
                      Inspect raw response payload
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto rounded border border-surface-border bg-surface-card p-2.5 text-[11px] text-ink-main">
                      {JSON.stringify(entry.details, null, 2)}
                    </pre>
                  </details>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
