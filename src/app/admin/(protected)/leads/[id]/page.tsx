"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  Info,
  RotateCw,
  UserCheck,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Input, Label, Textarea } from "@/components/ui/FormControls";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateTime } from "@/lib/utils";

interface LeadDetailResponse {
  lead: {
    _id: string;
    leadCode: string;
    customerName: string;
    mobileNumber: string;
    normalizedMobile: string;
    city: string;
    description: string;
    leadStatus: string;
    allocationStatus: string;
    pendingReason?: string | null;
    source: string;
    allocationAttempts: number;
    allocatedAt?: string | null;
    createdAt: string;
    serviceId?: { _id: string; name: string; slug: string };
    assignedProviders: Array<{
      _id: string;
      providerCode: string;
      name: string;
      businessName: string;
      email: string;
      mobile: string;
      monthlyLeadQuota: number;
      leadsReceivedThisMonth: number;
      isActive: boolean;
      subscriptionStatus: string;
    }>;
    timeline: Array<{
      step: string;
      status: "info" | "success" | "warning" | "error";
      message: string;
      timestamp: string;
    }>;
  };
  assignments: Array<{
    _id: string;
    assignmentType: string;
    assignmentMode: string;
    status: string;
    assignedBy: string;
    notes?: string | null;
    createdAt: string;
    supersededAt?: string | null;
    providerId?: {
      _id: string;
      providerCode: string;
      name: string;
      businessName: string;
    };
  }>;
  notifications: Array<{
    _id: string;
    notificationCode: string;
    deliveryStatus: string;
    retryCount: number;
    lastError?: string | null;
    createdAt: string;
    sentAt?: string | null;
    providerId?: { providerCode: string; name: string };
  }>;
}

interface CandidateProvider {
  _id: string;
  providerCode: string;
  name: string;
  businessName: string;
  isActive: boolean;
  subscriptionStatus: string;
  monthlyLeadQuota: number;
  leadsReceivedThisMonth: number;
  servicesOffered: Array<{ _id: string; name: string }>;
}

export default function AdminLeadDetailPage() {
  const params = useParams<{ id: string }>();
  const { addToast } = useToast();

  const [detail, setDetail] = useState<LeadDetailResponse | null>(null);
  const [candidates, setCandidates] = useState<CandidateProvider[]>([]);
  const [mandatoryIds, setMandatoryIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [retrying, setRetrying] = useState(false);
  const [retryingNotifId, setRetryingNotifId] = useState<string | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [assigning, setAssigning] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ customerName: "", city: "", description: "" });
  const [savingEdit, setSavingEdit] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [leadRes, provRes, settingsRes] = await Promise.all([
        fetch(`/api/admin/leads/${params.id}`, { cache: "no-store" }),
        fetch(`/api/admin/providers?limit=100`, { cache: "no-store" }),
        fetch(`/api/admin/settings`, { cache: "no-store" }),
      ]);
      const [leadJson, provJson, settingsJson] = await Promise.all([
        leadRes.json(),
        provRes.json(),
        settingsRes.json(),
      ]);
      if (!leadRes.ok || !leadJson.success) {
        throw new Error(leadJson?.error?.message || "Failed loading lead");
      }

      const data: LeadDetailResponse = leadJson.data;
      setDetail(data);
      setEditForm({
        customerName: data.lead.customerName,
        city: data.lead.city,
        description: data.lead.description,
      });
      setSelectedIds(data.lead.assignedProviders.map((p) => p._id));

      if (provJson.success) {
        setCandidates(provJson.data.providers || []);
      }
      if (settingsJson.success && data.lead.serviceId?._id) {
        const rule = (settingsJson.data.rules || []).find(
          (r: { serviceId?: { _id?: string } }) =>
            r.serviceId?._id === data.lead.serviceId?._id
        );
        setMandatoryIds(
          rule?.mandatoryProviderIds?.map((p: { _id: string }) => p._id) || []
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading lead detail");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function handleRetryAllocation() {
    setRetrying(true);
    try {
      const res = await fetch(`/api/admin/leads/${params.id}/retry-allocation`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Retry failed");
      }
      addToast({
        variant: json.data?.allocation?.status === "Allocated" ? "success" : "warning",
        title: "Retry Attempted",
        description: json.message,
      });
      loadDetail();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Retry Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setRetrying(false);
    }
  }

  async function handleManualAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (selectedIds.length !== 3) {
      addToast({
        variant: "warning",
        title: "Three Providers Required",
        description: "You must select exactly 3 distinct eligible providers.",
      });
      return;
    }
    setAssigning(true);
    try {
      const res = await fetch(`/api/admin/leads/${params.id}/allocate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerIds: selectedIds, reason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Manual allocation rejected");
      }
      addToast({
        variant: "success",
        title: "Manual Assignment Applied",
        description: json.message,
      });
      setManualOpen(false);
      setReason("");
      loadDetail();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Rule Validation Rejected",
        description: err instanceof Error ? err.message : "Unable to assign",
      });
    } finally {
      setAssigning(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/admin/leads/${params.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Update failed");
      addToast({ variant: "success", title: "Lead Updated", description: "Changes saved." });
      setEditOpen(false);
      loadDetail();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Update Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleRetryNotification(notifId: string) {
    setRetryingNotifId(notifId);
    try {
      const res = await fetch(`/api/admin/notifications/${notifId}/retry`, { method: "POST" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Retry failed");
      addToast({
        variant: json.data?.notification?.deliveryStatus === "sent" ? "success" : "warning",
        title: "Notification Retry",
        description: json.message,
      });
      loadDetail();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Retry Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setRetryingNotifId(null);
    }
  }

  if (loading) return <Skeleton className="h-96" />;
  if (error || !detail) {
    return <ErrorState message={error || "Lead not found"} onRetry={loadDetail} />;
  }

  const { lead, assignments, notifications } = detail;
  const serviceEligibleProviders = candidates.filter((p) =>
    p.servicesOffered.some((s) => s._id === lead.serviceId?._id)
  );

  function toggleProviderSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 3 ? [...prev, id] : prev
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/leads"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-surface-border bg-surface-card text-ink-secondary hover:bg-surface-elevated hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-mono text-[20px] font-bold text-white">
                {lead.leadCode}
              </span>
              <Badge variant={statusBadgeVariant(lead.allocationStatus)}>
                {lead.allocationStatus}
              </Badge>
              <Badge variant="navy">{lead.serviceId?.name}</Badge>
            </div>
            <p className="mt-0.5 text-[13px] text-ink-secondary">
              Submitted {formatDateTime(lead.createdAt)} • Attempts: {lead.allocationAttempts}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <Edit3 className="h-4 w-4" />
            Edit Lead
          </Button>
          {lead.allocationStatus !== "Allocated" ? (
            <Button variant="secondary" loading={retrying} onClick={handleRetryAllocation}>
              <RotateCw className="h-4 w-4" />
              Retry Allocation
            </Button>
          ) : null}
          <Button onClick={() => setManualOpen(true)}>
            <UserCheck className="h-4 w-4" />
            {lead.allocationStatus === "Allocated"
              ? "Manual Reassign (3)"
              : "Manual Assign (3)"}
          </Button>
        </div>
      </div>

      {lead.pendingReason ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-[13px] text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-white">Pending Allocation Reason</p>
            <p className="mt-0.5">{lead.pendingReason}</p>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle>Enquiry Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-[13px]">
              <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
                <div>
                  <span className="text-[11px] uppercase text-ink-secondary">Customer</span>
                  <p className="font-semibold text-white">{lead.customerName}</p>
                </div>
                <div>
                  <span className="text-[11px] uppercase text-ink-secondary">Mobile</span>
                  <p className="font-mono font-semibold text-white">{lead.mobileNumber}</p>
                </div>
                <div>
                  <span className="text-[11px] uppercase text-ink-secondary">City</span>
                  <p className="font-medium text-ink-main">{lead.city}</p>
                </div>
                <div>
                  <span className="text-[11px] uppercase text-ink-secondary">Source</span>
                  <p className="font-medium capitalize text-ink-main">
                    {lead.source.replace("_", " ")}
                  </p>
                </div>
              </div>
              <div className="border-t border-surface-border pt-3">
                <span className="text-[11px] uppercase text-ink-secondary">
                  Requirement Description
                </span>
                <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-main">
                  {lead.description}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>
                Currently Assigned Providers ({lead.assignedProviders.length}/3)
              </CardTitle>
              <CardDescription>
                Every allocated lead enforces exactly 3 verified providers
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {lead.assignedProviders.length === 0 ? (
                <p className="text-[13px] text-ink-secondary">No active providers assigned yet.</p>
              ) : (
                lead.assignedProviders.map((p) => (
                  <div
                    key={p._id}
                    className="flex items-center justify-between rounded-lg border border-surface-border bg-surface-bg p-3 max-sm:flex-wrap max-sm:gap-2"
                  >
                    <div className="max-sm:min-w-0">
                      <Link
                        href={`/admin/providers/${p._id}`}
                        className="font-mono text-[12px] font-bold text-blue-400 hover:underline"
                      >
                        {p.providerCode} — {p.name}
                      </Link>
                      <p className="text-[12px] text-ink-secondary max-sm:truncate">{p.businessName}</p>
                    </div>
                    <div className="text-right text-[11px] max-sm:shrink-0">
                      {mandatoryIds.includes(p._id) ? (
                        <Badge variant="info">Mandatory</Badge>
                      ) : (
                        <Badge variant="neutral">Assigned</Badge>
                      )}
                      <p className="mt-1 text-ink-secondary tabular-nums">
                        Quota: {p.leadsReceivedThisMonth}/{p.monthlyLeadQuota}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Allocation Timeline</CardTitle>
            <CardDescription>
              Full audit sequence from enquiry creation to notification dispatch
            </CardDescription>
          </CardHeader>
          <CardContent>
            {lead.timeline.length === 0 ? (
              <p className="text-[13px] text-ink-secondary">No timeline events recorded.</p>
            ) : (
              <ol className="relative space-y-5 border-l border-surface-border pl-5">
                {lead.timeline.map((item, idx) => {
                  const Icon =
                    item.status === "success"
                      ? CheckCircle2
                      : item.status === "warning"
                        ? Clock
                        : item.status === "error"
                          ? AlertCircle
                          : Info;
                  const iconTone =
                    item.status === "success"
                      ? "text-emerald-400 bg-emerald-500/20"
                      : item.status === "warning"
                        ? "text-amber-400 bg-amber-500/20"
                        : item.status === "error"
                          ? "text-red-400 bg-red-500/20"
                          : "text-blue-400 bg-brand-light";
                  return (
                    <li key={idx} className="relative">
                      <span
                        className={`absolute -left-[31px] flex h-5 w-5 items-center justify-center rounded-full ring-4 ring-surface-card ${iconTone}`}
                      >
                        <Icon className="h-3 w-3" />
                      </span>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-white">{item.step}</p>
                        <span className="text-[11px] text-ink-secondary">
                          {formatDateTime(item.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[13px] text-ink-secondary">{item.message}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Assignment History</CardTitle>
            <CardDescription>Preserves active and superseded reassignments</CardDescription>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5">Provider</th>
                  <th className="px-4 py-2.5">Type / Mode</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Assigned By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {assignments.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-ink-secondary">
                      No assignments yet.
                    </td>
                  </tr>
                ) : (
                  assignments.map((a) => (
                    <tr key={a._id}>
                      <td className="px-4 py-2.5 font-medium text-white">
                        {a.providerId?.providerCode} — {a.providerId?.name}
                      </td>
                      <td className="px-4 py-2.5 capitalize">
                        {a.assignmentType} ({a.assignmentMode})
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge variant={statusBadgeVariant(a.status)}>{a.status}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-ink-secondary">{a.assignedBy}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Notification Attempts</CardTitle>
            <CardDescription>Outbox delivery records linked to this lead</CardDescription>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase text-ink-secondary">
                <tr>
                  <th className="px-4 py-2.5">Code</th>
                  <th className="px-4 py-2.5">Provider</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {notifications.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-ink-secondary">
                      No notifications generated yet.
                    </td>
                  </tr>
                ) : (
                  notifications.map((n) => (
                    <tr key={n._id}>
                      <td className="px-4 py-2.5 font-mono text-white">{n.notificationCode}</td>
                      <td className="px-4 py-2.5 text-blue-300">{n.providerId?.providerCode}</td>
                      <td className="px-4 py-2.5">
                        <Badge variant={statusBadgeVariant(n.deliveryStatus)}>
                          {n.deliveryStatus}
                        </Badge>
                        {n.lastError ? (
                          <p className="mt-0.5 text-[11px] text-red-400">{n.lastError}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {n.deliveryStatus !== "sent" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={retryingNotifId === n._id}
                            onClick={() => handleRetryNotification(n._id)}
                          >
                            Retry
                          </Button>
                        ) : (
                          <span className="text-ink-secondary">Delivered</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Manual Provider Allocation"
        description="Select exactly 3 eligible providers offering this service. Mandatory providers cannot be skipped."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleManualAllocate} className="space-y-4">
          <div className="rounded-lg border border-brand-soft bg-brand-light px-3 py-2 text-[12px] text-blue-200">
            Selected: <strong>{selectedIds.length} / 3</strong> providers
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {serviceEligibleProviders.map((p) => {
              const isSelected = selectedIds.includes(p._id);
              const isMandatory = mandatoryIds.includes(p._id);
              const remaining = Math.max(0, p.monthlyLeadQuota - p.leadsReceivedThisMonth);
              return (
                <label
                  key={p._id}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 text-[13px] transition ${
                    isSelected
                      ? "border-brand-primary bg-brand-light"
                      : "border-surface-border bg-surface-bg hover:bg-surface-elevated"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleProviderSelection(p._id)}
                      className="h-4 w-4 rounded border-surface-border text-brand-primary"
                    />
                    <div>
                      <span className="font-mono font-bold text-blue-300">
                        {p.providerCode}
                      </span>{" "}
                      <span className="font-medium text-white">{p.name}</span>
                      {isMandatory ? (
                        <Badge variant="info" className="ml-2">
                          Mandatory
                        </Badge>
                      ) : null}
                      <p className="text-[11px] text-ink-secondary">{p.businessName}</p>
                    </div>
                  </div>
                  <div className="text-right text-[11px]">
                    <Badge variant={p.isActive ? "success" : "neutral"}>
                      {p.isActive ? "Active" : "Inactive"}
                    </Badge>
                    <p
                      className={`mt-1 tabular-nums ${
                        remaining === 0 ? "font-semibold text-red-400" : "text-ink-secondary"
                      }`}
                    >
                      {remaining} quota left
                    </p>
                  </div>
                </label>
              );
            })}
          </div>

          <div>
            <Label htmlFor="manual-reason" required>
              Audit Reason for Manual Assignment
            </Label>
            <Input
              id="manual-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Escalated VIP request or partner coverage adjustment"
              required
              minLength={3}
              className="mt-1"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setManualOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={assigning}>
              Confirm 3-Provider Assignment
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${lead.leadCode}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <Label htmlFor="el-name" required>
              Customer Name
            </Label>
            <Input
              id="el-name"
              value={editForm.customerName}
              onChange={(e) => setEditForm({ ...editForm, customerName: e.target.value })}
              required
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="el-city" required>
              City
            </Label>
            <Input
              id="el-city"
              value={editForm.city}
              onChange={(e) => setEditForm({ ...editForm, city: e.target.value })}
              required
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="el-desc" required>
              Description
            </Label>
            <Textarea
              id="el-desc"
              rows={3}
              value={editForm.description}
              onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              required
              className="mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={savingEdit}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
