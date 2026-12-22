"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Archive, Eye, Plus, RotateCw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select, Textarea } from "@/components/ui/FormControls";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateTime } from "@/lib/utils";

interface LeadRow {
  _id: string;
  leadCode: string;
  customerName: string;
  mobileNumber: string;
  city: string;
  description: string;
  leadStatus: string;
  allocationStatus: string;
  pendingReason?: string | null;
  source: string;
  isArchived: boolean;
  serviceId?: { _id: string; name: string; slug: string };
  assignedProviders?: Array<{ _id: string; providerCode: string; name: string }>;
  createdAt: string;
}

interface ServiceOption {
  _id: string;
  name: string;
  status: string;
}

export default function AdminLeadsPage() {
  const { addToast } = useToast();

  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [search, setSearch] = useState("");
  const [serviceFilter, setServiceFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    customerName: "",
    mobileNumber: "",
    city: "",
    serviceId: "",
    description: "",
    autoAllocate: true,
  });

  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<LeadRow | null>(null);
  const [archiving, setArchiving] = useState(false);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        limit: "10",
        serviceId: serviceFilter,
        allocationStatus: statusFilter,
      });
      if (search.trim()) qs.set("search", search.trim());
      if (cityFilter.trim()) qs.set("city", cityFilter.trim());
      if (dateFrom) qs.set("dateFrom", dateFrom);
      if (dateTo) qs.set("dateTo", dateTo);

      const [leadsRes, svcRes] = await Promise.all([
        fetch(`/api/admin/leads?${qs.toString()}`, { cache: "no-store" }),
        fetch(`/api/admin/services?limit=100`, { cache: "no-store" }),
      ]);
      const [leadsJson, svcJson] = await Promise.all([leadsRes.json(), svcRes.json()]);
      if (!leadsRes.ok || !leadsJson.success) {
        throw new Error(leadsJson?.error?.message || "Failed loading leads");
      }
      setLeads(leadsJson.data.leads || []);
      if (leadsJson.meta) setMeta(leadsJson.meta);
      if (svcJson.success) {
        const list: ServiceOption[] = svcJson.data.services || [];
        setServices(list);
        if (list.length > 0) {
          setForm((prev) => ({
            ...prev,
            serviceId: prev.serviceId || list.find((s) => s.status === "active")?._id || list[0]._id,
          }));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading leads");
    } finally {
      setLoading(false);
    }
  }, [page, search, serviceFilter, cityFilter, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    const onRealtime = () => loadLeads();
    window.addEventListener("prowider:realtime", onRealtime);
    return () => window.removeEventListener("prowider:realtime", onRealtime);
  }, [loadLeads]);

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Failed creating lead");
      }
      addToast({
        variant: "success",
        title: "Lead Created",
        description: json.message,
      });
      setCreateOpen(false);
      setForm((prev) => ({
        ...prev,
        customerName: "",
        mobileNumber: "",
        city: "",
        description: "",
      }));
      loadLeads();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Creation Failed",
        description: err instanceof Error ? err.message : "Unable to create lead",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleRetryAllocation(lead: LeadRow) {
    setRetryingId(lead._id);
    try {
      const res = await fetch(`/api/admin/leads/${lead._id}/retry-allocation`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json?.error?.message || "Retry failed");
      }
      const status = json.data?.allocation?.status;
      addToast({
        variant: status === "Allocated" ? "success" : "warning",
        title: status === "Allocated" ? "Allocation Succeeded" : "Still Pending Allocation",
        description: json.message,
      });
      loadLeads();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Retry Error",
        description: err instanceof Error ? err.message : "Retry failed",
      });
    } finally {
      setRetryingId(null);
    }
  }

  async function handleArchiveLead() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const res = await fetch(`/api/admin/leads/${archiveTarget._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: true }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Archive failed");
      addToast({
        variant: "info",
        title: "Lead Archived",
        description: `${archiveTarget.leadCode} has been archived.`,
      });
      setArchiveTarget(null);
      loadLeads();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Error",
        description: err instanceof Error ? err.message : "Archive failed",
      });
    } finally {
      setArchiving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">Lead Management</h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Track customer enquiries, inspect distribution timelines, retry pending allocations, or
            manually assign providers.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="max-sm:w-full">
          <Plus className="h-4 w-4" />
          Create Lead
        </Button>
      </div>

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-secondary" />
            <Input
              placeholder="Search customer name, mobile, ref..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9"
            />
          </div>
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
          <Select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Allocation States</option>
            <option value="Allocated">Allocated</option>
            <option value="Pending Allocation">Pending Allocation</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
          </Select>
          <Input
            placeholder="Filter city..."
            value={cityFilter}
            onChange={(e) => {
              setCityFilter(e.target.value);
              setPage(1);
            }}
          />
          <div className="flex gap-1.5 max-sm:grid max-sm:grid-cols-2">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              title="From date"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              title="To date"
            />
          </div>
        </div>
      </Card>

      {error ? (
        <ErrorState message={error} onRetry={loadLeads} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : leads.length === 0 ? (
        <EmptyState
          title="No leads match your filters"
          description="Submit a public enquiry or create a lead manually to see distribution activity."
          action={<Button onClick={() => setCreateOpen(true)}>Create Lead</Button>}
        />
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-surface-border bg-surface-bg text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                <tr>
                  <th className="px-4 py-3">Lead Ref</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Allocation Status</th>
                  <th className="px-4 py-3">Assigned Providers</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {leads.map((lead) => (
                  <tr key={lead._id} className="hover:bg-surface-elevated/50">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/leads/${lead._id}`}
                        className="font-mono text-[12px] font-bold text-blue-400 hover:underline"
                      >
                        {lead.leadCode}
                      </Link>
                      <p className="text-[11px] text-ink-secondary capitalize">
                        {lead.source.replace("_", " ")}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-white">{lead.customerName}</p>
                      <p className="text-[12px] text-ink-secondary">
                        {lead.mobileNumber} • {lead.city}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-[13px] font-medium text-blue-300">
                      {lead.serviceId?.name || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusBadgeVariant(lead.allocationStatus)}>
                        {lead.allocationStatus}
                      </Badge>
                      {lead.pendingReason ? (
                        <p
                          className="mt-1 max-w-[220px] truncate text-[11px] text-amber-300"
                          title={lead.pendingReason}
                        >
                          {lead.pendingReason}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-white tabular-nums">
                          {lead.assignedProviders?.length ?? 0}/3
                        </span>
                        {lead.assignedProviders?.length ? (
                          <span className="text-[12px] text-blue-300">
                            ({lead.assignedProviders.map((p) => p.providerCode).join(", ")})
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[12px] text-ink-secondary">
                      {formatDateTime(lead.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          href={`/admin/leads/${lead._id}`}
                          className="inline-flex h-8 items-center justify-center rounded-lg px-2.5 text-ink-secondary hover:bg-surface-elevated hover:text-white"
                          title="View Details & Timeline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Link>
                        {lead.allocationStatus !== "Allocated" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            loading={retryingId === lead._id}
                            onClick={() => handleRetryAllocation(lead)}
                            title="Retry Allocation"
                          >
                            <RotateCw className="h-3.5 w-3.5 text-blue-400" />
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setArchiveTarget(lead)}
                          title="Archive Lead"
                        >
                          <Archive className="h-3.5 w-3.5 text-amber-400" />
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
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Lead Manually"
        description="Create a customer lead directly from the admin panel."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateLead} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="l-name" required>
                Customer Name
              </Label>
              <Input
                id="l-name"
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="l-mobile" required>
                Mobile Number
              </Label>
              <Input
                id="l-mobile"
                value={form.mobileNumber}
                onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="l-city" required>
                City
              </Label>
              <Input
                id="l-city"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                required
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="l-service" required>
                Service
              </Label>
              <Select
                id="l-service"
                value={form.serviceId}
                onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
                required
                className="mt-1"
              >
                {services
                  .filter((s) => s.status === "active")
                  .map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name}
                    </option>
                  ))}
              </Select>
            </div>
          </div>

          <div>
            <Label htmlFor="l-desc" required>
              Requirement Description
            </Label>
            <Textarea
              id="l-desc"
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              required
              minLength={10}
              className="mt-1"
            />
          </div>

          <label className="flex items-center gap-2 text-[13px] font-medium text-white">
            <input
              type="checkbox"
              checked={form.autoAllocate}
              onChange={(e) => setForm({ ...form, autoAllocate: e.target.checked })}
              className="h-4 w-4 rounded border-surface-border text-brand-primary"
            />
            Run automatic 3-provider distribution immediately after creation
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Create Lead
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={handleArchiveLead}
        loading={archiving}
        title={`Archive lead ${archiveTarget?.leadCode}?`}
        message="Archived leads remain stored in MongoDB for historical and duplicate-enquiry auditing, and are hidden from active queues."
        confirmLabel="Archive Lead"
      />
    </div>
  );
}
