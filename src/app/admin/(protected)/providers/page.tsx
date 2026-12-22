"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Edit3, Eye, Plus, Power, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pagination } from "@/components/ui/Pagination";
import { QuotaBar } from "@/components/ui/QuotaBar";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";

interface ServiceOption {
  _id: string;
  name: string;
  status: string;
}

interface ProviderRow {
  _id: string;
  providerCode: string;
  name: string;
  email: string;
  mobile: string;
  businessName: string;
  city: string;
  servicesOffered: ServiceOption[];
  monthlyLeadQuota: number;
  leadsReceivedThisMonth: number;
  remainingQuota: number;
  isActive: boolean;
  subscriptionStatus: "pending" | "active" | "expired";
  createdAt: string;
}

export default function AdminProvidersPage() {
  const { addToast } = useToast();

  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [subFilter, setSubFilter] = useState("all");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProviderRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    providerCode: "",
    name: "",
    email: "",
    mobile: "",
    businessName: "",
    city: "",
    servicesOffered: [] as string[],
    monthlyLeadQuota: 10,
    isActive: true,
    subscriptionStatus: "pending" as "pending" | "active" | "expired",
  });

  const [confirmTarget, setConfirmTarget] = useState<ProviderRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        status: statusFilter,
        subscriptionStatus: subFilter,
        serviceId: serviceFilter,
      });
      if (search.trim()) qs.set("search", search.trim());

      const [provRes, svcRes] = await Promise.all([
        fetch(`/api/admin/providers?${qs.toString()}`, { cache: "no-store" }),
        fetch(`/api/admin/services?limit=100`, { cache: "no-store" }),
      ]);

      const [provJson, svcJson] = await Promise.all([provRes.json(), svcRes.json()]);
      if (!provRes.ok || !provJson.success) {
        throw new Error(provJson?.error?.message || "Failed loading providers");
      }
      setProviders(provJson.data.providers || []);
      if (provJson.meta) setMeta(provJson.meta);
      if (svcJson.success) setServices(svcJson.data.services || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading providers");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, subFilter, serviceFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onRealtime = () => loadAll();
    window.addEventListener("prowider:realtime", onRealtime);
    return () => window.removeEventListener("prowider:realtime", onRealtime);
  }, [loadAll]);

  function openCreate() {
    setEditing(null);
    setForm({
      providerCode: "",
      name: "",
      email: "",
      mobile: "",
      businessName: "",
      city: "",
      servicesOffered: services[0]?._id ? [services[0]._id] : [],
      monthlyLeadQuota: 10,
      isActive: true,
      subscriptionStatus: "pending",
    });
    setFormOpen(true);
  }

  function openEdit(row: ProviderRow) {
    setEditing(row);
    setForm({
      providerCode: row.providerCode,
      name: row.name,
      email: row.email,
      mobile: row.mobile,
      businessName: row.businessName,
      city: row.city,
      servicesOffered: row.servicesOffered.map((s) => s._id),
      monthlyLeadQuota: row.monthlyLeadQuota,
      isActive: row.isActive,
      subscriptionStatus: row.subscriptionStatus,
    });
    setFormOpen(true);
  }

  function toggleServiceSelection(svcId: string) {
    setForm((prev) => {
      const exists = prev.servicesOffered.includes(svcId);
      return {
        ...prev,
        servicesOffered: exists
          ? prev.servicesOffered.filter((id) => id !== svcId)
          : [...prev.servicesOffered, svcId],
      };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (form.servicesOffered.length === 0) {
      addToast({
        variant: "warning",
        title: "Service Eligibility Required",
        description: "Select at least one service offered by this provider.",
      });
      return;
    }
    setSaving(true);
    try {
      const url = editing ? `/api/admin/providers/${editing._id}` : "/api/admin/providers";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? {
            name: form.name,
            email: form.email,
            mobile: form.mobile,
            businessName: form.businessName,
            city: form.city,
            servicesOffered: form.servicesOffered,
            monthlyLeadQuota: Number(form.monthlyLeadQuota),
            isActive: form.isActive,
            subscriptionStatus: form.subscriptionStatus,
          }
        : {
            ...form,
            providerCode: form.providerCode.trim() || undefined,
            monthlyLeadQuota: Number(form.monthlyLeadQuota),
          };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed saving provider");
      }
      addToast({
        variant: "success",
        title: editing ? "Provider Updated" : "Provider Created",
        description: json.message,
      });
      setFormOpen(false);
      loadAll();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Save Failed",
        description: err instanceof Error ? err.message : "Could not save provider",
      });
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(row: ProviderRow) {
    try {
      const res = await fetch(`/api/admin/providers/${row._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !row.isActive }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Update failed");
      addToast({
        variant: "success",
        title: row.isActive ? "Provider Deactivated" : "Provider Activated",
        description: `${row.providerCode} (${row.name}) updated.`,
      });
      loadAll();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Action Failed",
        description: err instanceof Error ? err.message : "Could not update provider",
      });
    }
  }

  async function handleConfirmDelete() {
    if (!confirmTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/providers/${confirmTarget._id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Delete failed");
      addToast({
        variant: "info",
        title: json.data?.archived ? "Provider Archived" : "Provider Deleted",
        description: json.message,
      });
      setConfirmTarget(null);
      loadAll();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Error",
        description: err instanceof Error ? err.message : "Delete failed",
      });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Provider Management
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Manage service providers, service eligibility, subscription states, and monthly lead
            quotas.
          </p>
        </div>
        <Button onClick={openCreate} className="max-sm:w-full">
          <Plus className="h-4 w-4" />
          Add Provider
        </Button>
      </div>

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-secondary" />
            <Input
              placeholder="Search by code, name, business, email, city..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Account States</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="quota_full">Quota Full</option>
          </Select>
          <Select
            value={subFilter}
            onChange={(e) => {
              setSubFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Subscriptions</option>
            <option value="active">Subscription Active</option>
            <option value="pending">Subscription Pending</option>
            <option value="expired">Subscription Expired</option>
          </Select>
          <Select
            value={serviceFilter}
            onChange={(e) => {
              setServiceFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Services</option>
            {services.map((s) => (
              <option key={s._id} value={s._id}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {error ? (
        <ErrorState message={error} onRetry={loadAll} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : providers.length === 0 ? (
        <EmptyState
          title="No providers found"
          description="Try clearing filters or register a new provider partner."
          action={<Button onClick={openCreate}>Add Provider</Button>}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Provider</th>
                  <th className="px-4 py-3">Contact & City</th>
                  <th className="px-4 py-3">Services Offered</th>
                  <th className="px-4 py-3">Monthly Quota</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {providers.map((p) => {
                  const quotaFull = p.remainingQuota === 0;
                  return (
                    <tr key={p._id} className="hover:bg-surface-elevated/50">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-soft bg-brand-light font-mono text-[12px] font-bold text-blue-300">
                            {p.providerCode}
                          </span>
                          <div>
                            <Link
                              href={`/admin/providers/${p._id}`}
                              className="font-semibold text-blue-400 hover:underline"
                            >
                              {p.name}
                            </Link>
                            <p className="text-[12px] text-ink-secondary">{p.businessName}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[12px]">
                        <p className="text-ink-main">{p.email}</p>
                        <p className="text-ink-secondary">
                          {p.mobile} • {p.city}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {p.servicesOffered.map((s) => (
                            <Badge key={s._id} variant="info">
                              {s.name}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <QuotaBar used={p.leadsReceivedThisMonth} total={p.monthlyLeadQuota} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge variant={p.isActive ? "success" : "neutral"}>
                            {p.isActive ? "Active" : "Inactive"}
                          </Badge>
                          {quotaFull ? <Badge variant="error">Quota Full</Badge> : null}
                          <Badge variant={statusBadgeVariant(p.subscriptionStatus)}>
                            Sub: {p.subscriptionStatus}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            href={`/admin/providers/${p._id}`}
                            className="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-ink-secondary hover:bg-surface-elevated hover:text-white"
                            title="View Details"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Link>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEdit(p)}
                            title="Edit Provider"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleActive(p)}
                            title={p.isActive ? "Deactivate" : "Activate"}
                          >
                            <Power
                              className={`h-3.5 w-3.5 ${
                                p.isActive ? "text-emerald-400" : "text-ink-secondary"
                              }`}
                            />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmTarget(p)}
                            title="Archive / Delete"
                          >
                            <Trash2 className="h-3.5 w-3.5 text-red-400" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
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
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.providerCode} — ${editing.name}` : "Add Service Provider"}
        description="Configure provider identity, offered services, and capacity."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {!editing ? (
              <div>
                <Label htmlFor="p-code">Provider Code (optional)</Label>
                <Input
                  id="p-code"
                  value={form.providerCode}
                  onChange={(e) => setForm({ ...form, providerCode: e.target.value })}
                  placeholder="Auto (e.g. P9)"
                  className="mt-1"
                />
              </div>
            ) : null}
            <div>
              <Label htmlFor="p-name" required>
                Provider Name
              </Label>
              <Input
                id="p-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-biz" required>
                Business Name
              </Label>
              <Input
                id="p-biz"
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-email" required>
                Email
              </Label>
              <Input
                id="p-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-mobile" required>
                Mobile Number
              </Label>
              <Input
                id="p-mobile"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-city" required>
                City
              </Label>
              <Input
                id="p-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-quota" required>
                Monthly Lead Quota
              </Label>
              <Input
                id="p-quota"
                type="number"
                min={1}
                max={1000}
                value={form.monthlyLeadQuota}
                onChange={(e) =>
                  setForm({ ...form, monthlyLeadQuota: Number(e.target.value) })
                }
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-sub">Subscription Status</Label>
              <Select
                id="p-sub"
                value={form.subscriptionStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    subscriptionStatus: e.target.value as "pending" | "active" | "expired",
                  })
                }
                className="mt-1"
              >
                <option value="pending">Subscription Pending</option>
                <option value="active">Subscription Active</option>
                <option value="expired">Subscription Expired</option>
              </Select>
            </div>
          </div>

          <div>
            <Label required>Services Offered</Label>
            <div className="mt-1.5 grid gap-2 rounded-lg border border-surface-border bg-surface-bg p-3 sm:grid-cols-2">
              {services.map((svc) => {
                const checked = form.servicesOffered.includes(svc._id);
                return (
                  <label
                    key={svc._id}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-surface-border bg-surface-card px-2.5 py-2 text-[13px]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleServiceSelection(svc._id)}
                      className="h-4 w-4 rounded border-surface-border text-brand-primary"
                    />
                    <span className="font-medium text-white">{svc.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2 text-[13px] font-medium text-white">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-4 w-4 rounded border-surface-border text-brand-primary"
            />
            Provider account is active and eligible for distribution
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Save Changes" : "Create Provider"}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmDelete}
        loading={deleting}
        title={`Archive / Remove ${confirmTarget?.providerCode}?`}
        message="Providers with historical lead assignments are safely archived and deactivated; providers without assignments are deleted permanently."
        confirmLabel="Proceed"
      />
    </div>
  );
}
