"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  FileText,
  RefreshCw,
} from "lucide-react";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { formatDateTime } from "@/lib/utils";

export interface PublicRequestItem {
  leadCode: string;
  customerName: string;
  city: string;
  serviceName: string;
  description: string;
  allocationStatus: string;
  assignedCount: number;
  matchedProviders?: Array<{ businessName: string; city: string }>;
  statusNote?: string;
  createdAt: string;
  allocatedAt?: string | null;
}

export function CustomerRequestsTracker() {
  const [requests, setRequests] = useState<PublicRequestItem[]>([]);
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/leads", { cache: "no-store" });
      const json = await res.json();
      if (json.success && Array.isArray(json.data?.enquiries)) {
        setRequests(json.data.enquiries);
      }
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    const onUpdated = () => loadRequests();
    window.addEventListener("prowider:customer-requests-updated", onUpdated);
    return () => window.removeEventListener("prowider:customer-requests-updated", onUpdated);
  }, [loadRequests]);

  async function toggleAccordion(code: string) {
    const nextOpen = expandedCode === code ? null : code;
    setExpandedCode(nextOpen);

    if (nextOpen) {
      try {
        const res = await fetch(`/api/leads/${encodeURIComponent(code)}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (json.success && json.data?.enquiry) {
          setRequests((prev) =>
            prev.map((item) => (item.leadCode === code ? json.data.enquiry : item))
          );
        }
      } catch {
        // keep cached item on failure
      }
    }
  }

  return (
    <Card id="your-requests" className="scroll-mt-24 max-sm:scroll-mt-20">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 max-sm:flex-col max-sm:items-start">
        <div>
          <CardTitle>Submitted Requests ({requests.length})</CardTitle>
          <CardDescription>
            Click any request dropdown below to view its requirement and provider matching details.
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={loadRequests}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </CardHeader>

      <CardContent>
        {loading ? (
          <div className="space-y-2">
            <div className="h-14 animate-pulse rounded-lg bg-slate-800" />
            <div className="h-14 animate-pulse rounded-lg bg-slate-800" />
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-lg border border-dashed border-surface-border bg-surface-bg px-4 py-6 text-center text-[13px] text-ink-secondary">
            <FileText className="mx-auto mb-2 h-5 w-5 text-blue-400" />
            <p className="font-medium text-white">No service requests submitted yet</p>
            <p className="mt-1 text-[12px]">
              Submitted enquiries will appear here with expandable details.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-surface-border rounded-xl border border-surface-border bg-surface-bg">
            {requests.map((req) => {
              const isOpen = expandedCode === req.leadCode;
              return (
                <div key={req.leadCode} className="overflow-hidden">
                  <button
                    type="button"
                    onClick={() => toggleAccordion(req.leadCode)}
                    aria-expanded={isOpen}
                    className="water-glitter flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-surface-elevated/70"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[13px] font-bold text-blue-300">
                          {req.leadCode}
                        </span>
                        <span className="text-[13px] font-semibold text-white">
                          {req.serviceName}
                        </span>
                        <Badge variant={statusBadgeVariant(req.allocationStatus)}>
                          {req.allocationStatus}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[12px] text-ink-secondary">
                        {req.customerName} • {req.city} • {formatDateTime(req.createdAt)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="hidden text-[12px] font-medium text-blue-400 sm:inline">
                        {isOpen ? "Hide Details" : "View Details"}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-ink-secondary transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-blue-400" : ""
                        }`}
                      />
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen ? (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden border-t border-surface-border bg-surface-card/70"
                      >
                        <div className="space-y-4 px-4 py-4 text-[13px]">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface-bg px-3.5 py-2.5">
                            <div className="flex items-center gap-2">
                              {req.allocationStatus === "Allocated" ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                              ) : (
                                <Clock className="h-4 w-4 text-amber-400" />
                              )}
                              <span className="font-medium text-white">
                                {req.statusNote ||
                                  (req.allocationStatus === "Allocated"
                                    ? "Matched with 3 verified service providers."
                                    : "Queued for provider allocation.")}
                              </span>
                            </div>
                            <span className="font-mono text-[12px] font-semibold text-blue-300 tabular-nums">
                              {req.assignedCount} / 3 Providers
                            </span>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                              <span className="text-[11px] font-medium uppercase text-ink-secondary">
                                Customer
                              </span>
                              <p className="mt-0.5 font-semibold text-white">
                                {req.customerName}
                              </p>
                            </div>
                            <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                              <span className="text-[11px] font-medium uppercase text-ink-secondary">
                                Service Category
                              </span>
                              <p className="mt-0.5 font-semibold text-blue-300">
                                {req.serviceName}
                              </p>
                            </div>
                            <div className="rounded-lg border border-surface-border bg-surface-bg p-3">
                              <span className="text-[11px] font-medium uppercase text-ink-secondary">
                                City
                              </span>
                              <p className="mt-0.5 font-semibold text-white">{req.city}</p>
                            </div>
                          </div>

                          <div className="rounded-lg border border-surface-border bg-surface-bg p-3.5">
                            <span className="text-[11px] font-medium uppercase text-ink-secondary">
                              Requirement Description
                            </span>
                            <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-main">
                              {req.description}
                            </p>
                          </div>

                          {req.matchedProviders && req.matchedProviders.length > 0 ? (
                            <div className="rounded-lg border border-surface-border bg-surface-bg p-3.5">
                              <span className="text-[11px] font-medium uppercase text-ink-secondary">
                                Matched Verified Providers ({req.matchedProviders.length})
                              </span>
                              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                                {req.matchedProviders.map((mp, idx) => (
                                  <div
                                    key={`${mp.businessName}-${idx}`}
                                    className="flex items-center gap-2 rounded-md border border-brand-soft bg-brand-light px-2.5 py-2 text-[12px]"
                                  >
                                    <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                                    <div className="min-w-0">
                                      <p className="truncate font-semibold text-white">
                                        {mp.businessName}
                                      </p>
                                      {mp.city ? (
                                        <p className="truncate text-[11px] text-ink-secondary">
                                          {mp.city}
                                        </p>
                                      ) : null}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          <div className="flex justify-end">
                            <Link
                              href={`/request-success?ref=${encodeURIComponent(req.leadCode)}`}
                              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-blue-400 hover:underline"
                            >
                              Open Full Confirmation Page
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </div>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
