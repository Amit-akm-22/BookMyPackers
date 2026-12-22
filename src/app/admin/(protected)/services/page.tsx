"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Edit3,
  Eye,
  Plus,
  Power,
  Search,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { ServiceIcon } from "@/components/layout/ServiceIcon";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateShort } from "@/lib/utils";

interface ServiceRow {
  _id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  status: "active" | "inactive" | "archived";
  providerCount: number;
  leadCount: number;
  createdAt: string;
  updatedAt: string;
}

interface ServiceDetailData {
  service: ServiceRow;
  providers: Array<{
    _id: string;
    providerCode: string;
    name: string;
    businessName: string;
    isActive: boolean;
    monthlyLeadQuota: number;
    leadsReceivedThisMonth: number;
  }>;
  stats: {
    totalLeads: number;
    allocatedLeads: number;
    pendingLeads: number;
    providerCount: number;
  };
}

const ICON_OPTIONS = [
  "Wrench",
  "Building2",
  "ShieldCheck",
  "Briefcase",
  "Cpu",
  "Globe",
  "Layers",
  "Zap",
  "Sparkles",
];

export default function AdminServicesPage() {
  const { addToast } = useToast();

  const [services, setServices] = useState<ServiceRow[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    description: "",
    icon: "Briefcase",
    status: "active" as "active" | "inactive" | "archived",
  });

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<ServiceDetailData | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<ServiceRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadServices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        status: statusFilter,
      });
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/admin/services?${qs.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed loading services");
      }
      setServices(json.data.services || []);
      if (json.meta) setMeta(json.meta);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading services");
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  function openCreateModal() {
    setEditing(null);
    setForm({
      name: "",
      slug: "",
      description: "",
      icon: "Briefcase",
      status: "active",
    });
    setFormOpen(true);
  }

  function openEditModal(row: ServiceRow) {
    setEditing(row);
    setForm({
      name: row.name,
      slug: row.slug,
      description: row.description,
      icon: row.icon || "Briefcase",
      status: row.status,
    });
    setFormOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/admin/services/${editing._id}` : "/api/admin/services";
      const method = editing ? "PATCH" : "POST";
      const payload = editing
        ? form
        : { ...form, slug: form.slug.trim() || undefined };

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed saving service");
      }

      addToast({
        variant: "success",
        title: editing ? "Service Updated" : "Service Created",
        description: json.message || `${form.name} saved successfully.`,
      });
      setFormOpen(false);
      loadServices();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Action Failed",
        description: err instanceof Error ? err.message : "Unable to save service",
      });
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(row: ServiceRow) {
    const nextStatus = row.status === "active" ? "inactive" : "active";
    try {
      const res = await fetch(`/api/admin/services/${row._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed updating status");
      }
      addToast({
        variant: "success",
        title: `Service ${nextStatus === "active" ? "Activated" : "Deactivated"}`,
        description: `${row.name} is now ${nextStatus}.`,
      });
      loadServices();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Update Failed",
        description: err instanceof Error ? err.message : "Unable to toggle status",
      });
    }
  }

  async function openDetail(row: ServiceRow) {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await fetch(`/api/admin/services/${row._id}`, { cache: "no-store" });
      const json = await res.json();
      if (json.success) setDetail(json.data);
    } catch {
      addToast({ variant: "error", title: "Error", description: "Failed loading service details" });
    } finally {
      setDetailLoading(false);
    }
  }

  async function handleConfirmDeleteOrArchive() {
    if (!confirmTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/services/${confirmTarget._id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Action failed");
      }
      addToast({
        variant: "info",
        title: json.data?.archived ? "Service Archived" : "Service Deleted",
        description: json.message,
      });
      setConfirmTarget(null);
      loadServices();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Delete Failed",
        description: err instanceof Error ? err.message : "Unable to archive or delete service",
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
            Service Management
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Manage services dynamically. Active services automatically appear on the public enquiry
            form.
          </p>
        </div>
        <Button onClick={openCreateModal} className="max-sm:w-full">
          <Plus className="h-4 w-4" />
          Add Service
        </Button>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1 max-sm:min-w-0 max-sm:basis-full">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-secondary" />
            <Input
              placeholder="Search services by name, slug, or description..."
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
            className="w-44 max-sm:w-full"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="archived">Archived</option>
          </Select>
        </div>
      </Card>

      {error ? (
        <ErrorState message={error} onRetry={loadServices} />
      ) : loading ? (
        <Skeleton className="h-72" />
      ) : services.length === 0 ? (
        <EmptyState
          title="No matching services found"
          description="Create a new service or clear your search filters."
          action={
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Add Service
            </Button>
          }
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Providers</th>
                  <th className="px-4 py-3">Total Leads</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {services.map((svc) => (
                  <tr key={svc._id} className="hover:bg-surface-elevated/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-light text-blue-400">
                          <ServiceIcon name={svc.icon} className="h-4 w-4" />
                        </div>
                        <div className="min-w-0 max-w-xs">
                          <p className="font-semibold text-white">{svc.name}</p>
                          <p className="truncate text-[12px] text-ink-secondary">
                            {svc.description}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[12px] text-ink-secondary">
                      {svc.slug}
                    </td>
                    <td className="px-4 py-3 font-semibold text-blue-300 tabular-nums">
                      {svc.providerCount}
                    </td>
                    <td className="px-4 py-3 font-semibold text-white tabular-nums">
                      {svc.leadCount}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(svc.status)}>{svc.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-ink-secondary">
                      {formatDateShort(svc.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openDetail(svc)}
                          title="View Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditModal(svc)}
                          title="Edit Service"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => toggleStatus(svc)}
                          title={svc.status === "active" ? "Deactivate" : "Activate"}
                        >
                          <Power
                            className={`h-3.5 w-3.5 ${
                              svc.status === "active" ? "text-emerald-400" : "text-ink-secondary"
                            }`}
                          />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmTarget(svc)}
                          title={svc.leadCount > 0 ? "Archive Service" : "Delete Service"}
                        >
                          {svc.leadCount > 0 || svc.providerCount > 0 ? (
                            <Archive className="h-3.5 w-3.5 text-amber-400" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5 text-red-400" />
                          )}
                        </Button>
                      </div>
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
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add New Service"}
        description="Services control availability on the public form and lead distribution rules."
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <Label htmlFor="svc-name" required>
              Service Name
            </Label>
            <Input
              id="svc-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Commercial Plumbing"
              required
              className="mt-1"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="svc-slug">Slug (optional)</Label>
              <Input
                id="svc-slug"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="auto-generated if empty"
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="svc-icon">Icon</Label>
              <Select
                id="svc-icon"
                value={form.icon}
                onChange={(e) => setForm({ ...form, icon: e.target.value })}
                className="mt-1"
              >
                {ICON_OPTIONS.map((ic) => (
                  <option key={ic} value={ic}>
                    {ic}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="svc-status">Status</Label>
            <Select
              id="svc-status"
              value={form.status}
              onChange={(e) =>
                setForm({
                  ...form,
                  status: e.target.value as "active" | "inactive" | "archived",
                })
              }
              className="mt-1"
            >
              <option value="active">Active (Accepting Enquiries)</option>
              <option value="inactive">Inactive (Hidden from Public Form)</option>
              <option value="archived">Archived</option>
            </Select>
          </div>

          <div>
            <Label htmlFor="svc-desc" required>
              Description
            </Label>
            <Textarea
              id="svc-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Describe what customers receive under this service..."
              required
              className="mt-1"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {editing ? "Save Changes" : "Create Service"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detail?.service.name || "Service Details"}
        maxWidthClass="max-w-2xl"
      >
        {detailLoading ? (
          <Skeleton className="h-48" />
        ) : detail ? (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                <p className="text-[11px] text-ink-secondary">Total Leads</p>
                <p className="mt-1 text-[20px] font-bold text-white tabular-nums">
                  {detail.stats.totalLeads}
                </p>
              </div>
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                <p className="text-[11px] text-ink-secondary">Allocated</p>
                <p className="mt-1 text-[20px] font-bold text-emerald-400 tabular-nums">
                  {detail.stats.allocatedLeads}
                </p>
              </div>
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                <p className="text-[11px] text-ink-secondary">Pending</p>
                <p className="mt-1 text-[20px] font-bold text-amber-400 tabular-nums">
                  {detail.stats.pendingLeads}
                </p>
              </div>
              <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                <p className="text-[11px] text-ink-secondary">Providers</p>
                <p className="mt-1 text-[20px] font-bold text-blue-400 tabular-nums">
                  {detail.stats.providerCount}
                </p>
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-[13px] font-semibold text-white">
                Providers Offering This Service
              </h4>
              {detail.providers.length === 0 ? (
                <p className="text-[13px] text-ink-secondary">
                  No providers currently assigned to this service.
                </p>
              ) : (
                <div className="divide-y divide-surface-border rounded-lg border border-surface-border bg-surface-bg">
                  {detail.providers.map((p) => (
                    <div key={p._id} className="flex items-center justify-between px-3.5 py-2 text-[13px]">
                      <div>
                        <span className="font-mono font-semibold text-blue-300">
                          {p.providerCode}
                        </span>{" "}
                        <span className="font-medium text-white">{p.name}</span>
                        <span className="ml-2 text-[12px] text-ink-secondary">
                          ({p.businessName})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] text-ink-secondary tabular-nums">
                          {p.leadsReceivedThisMonth}/{p.monthlyLeadQuota}
                        </span>
                        <Badge variant={p.isActive ? "success" : "neutral"}>
                          {p.isActive ? "Active" : "Inactive"}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmDeleteOrArchive}
        loading={deleting}
        title={
          confirmTarget && (confirmTarget.leadCount > 0 || confirmTarget.providerCount > 0)
            ? `Archive ${confirmTarget.name}?`
            : `Delete ${confirmTarget?.name}?`
        }
        message={
          confirmTarget && (confirmTarget.leadCount > 0 || confirmTarget.providerCount > 0)
            ? `${confirmTarget.name} has ${confirmTarget.leadCount} historical lead(s) and ${confirmTarget.providerCount} provider(s). To protect data integrity, it will be safely archived rather than permanently deleted.`
            : "This service has no dependent leads or providers and will be permanently removed."
        }
        confirmLabel={
          confirmTarget && (confirmTarget.leadCount > 0 || confirmTarget.providerCount > 0)
            ? "Archive Service"
            : "Delete Permanently"
        }
      />
    </div>
  );
}
