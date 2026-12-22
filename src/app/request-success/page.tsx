"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, FileCheck2, ArrowLeft, PlusCircle, Building2 } from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { Card, CardContent } from "@/components/ui/Card";
import { Badge, statusBadgeVariant } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/utils";
import type { PublicRequestItem } from "@/components/forms/CustomerRequestsTracker";

function RequestSuccessContent() {
  const searchParams = useSearchParams();
  const ref = searchParams.get("ref");

  const [enquiry, setEnquiry] = useState<PublicRequestItem | null>(null);
  const [loading, setLoading] = useState(Boolean(ref));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!ref) {
      setLoading(false);
      return;
    }
    let active = true;
    fetch(`/api/leads/${encodeURIComponent(ref)}`)
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.success && json.data?.enquiry) {
          const item: PublicRequestItem = json.data.enquiry;
          setEnquiry(item);
          try {
            const raw = localStorage.getItem("prowider_customer_refs");
            const existing: string[] = raw ? JSON.parse(raw) : [];
            const updated = [
              item.leadCode,
              ...existing.filter((r) => r !== item.leadCode),
            ].slice(0, 15);
            localStorage.setItem("prowider_customer_refs", JSON.stringify(updated));
          } catch {
            // ignore
          }
        } else {
          setError(json?.error?.message || "Reference ID not found.");
        }
      })
      .catch(() => {
        if (active) setError("Could not retrieve enquiry status.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ref]);

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6 max-sm:py-6">
      <Card>
        <CardContent className="p-8 text-center max-sm:p-5">
          {loading ? (
            <div className="space-y-4 py-8">
              <div className="mx-auto h-12 w-12 animate-pulse rounded-full bg-brand-light" />
              <div className="mx-auto h-6 w-56 animate-pulse rounded bg-slate-800" />
              <div className="mx-auto h-4 w-72 animate-pulse rounded bg-slate-800/70" />
            </div>
          ) : error ? (
            <div className="py-6">
              <FileCheck2 className="mx-auto h-10 w-10 text-ink-secondary" />
              <h1 className="mt-4 text-[22px] font-bold text-white">
                Enquiry Reference Unavailable
              </h1>
              <p className="mt-2 text-[14px] text-ink-secondary">{error}</p>
              <div className="mt-6 flex justify-center gap-3">
                <Link
                  href="/request-service"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-primary px-4 text-[13px] font-medium text-white hover:bg-brand-primary-hover"
                >
                  Submit New Request
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div
                className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${
                  enquiry?.allocationStatus === "Allocated"
                    ? "bg-emerald-500/15 text-emerald-400"
                    : "bg-amber-500/15 text-amber-400"
                }`}
              >
                {enquiry?.allocationStatus === "Allocated" ? (
                  <CheckCircle2 className="h-7 w-7" />
                ) : (
                  <Clock className="h-7 w-7" />
                )}
              </div>

              <h1 className="mt-4 text-[24px] font-bold tracking-tight text-white">
                Service Enquiry Received
              </h1>
              <p className="mt-2 text-[14px] text-ink-secondary">
                {enquiry?.allocationStatus === "Allocated"
                  ? "Your request has been validated and distributed to 3 verified service providers."
                  : "Your request has been safely recorded and queued for provider allocation."}
              </p>

              {enquiry ? (
                <div className="mt-6 space-y-4 rounded-xl border border-surface-border bg-surface-bg p-5 text-left">
                  <div className="grid gap-3 text-[13px] sm:grid-cols-2">
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Reference ID
                      </span>
                      <p className="mt-0.5 font-mono text-[14px] font-bold text-blue-300">
                        {enquiry.leadCode}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Allocation Status
                      </span>
                      <div className="mt-1">
                        <Badge variant={statusBadgeVariant(enquiry.allocationStatus)}>
                          {enquiry.allocationStatus}
                        </Badge>
                      </div>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Service Requested
                      </span>
                      <p className="mt-0.5 font-medium text-white">{enquiry.serviceName}</p>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Matched Providers
                      </span>
                      <p className="mt-0.5 font-medium text-white tabular-nums">
                        {enquiry.assignedCount} / 3 Providers Assigned
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        City
                      </span>
                      <p className="mt-0.5 font-medium text-white">{enquiry.city}</p>
                    </div>
                    <div>
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Submitted At
                      </span>
                      <p className="mt-0.5 font-medium text-white">
                        {formatDateTime(enquiry.createdAt)}
                      </p>
                    </div>
                  </div>

                  {enquiry.description ? (
                    <div className="border-t border-surface-border pt-3 text-[13px]">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Requirement Details
                      </span>
                      <p className="mt-1 whitespace-pre-wrap text-ink-main">
                        {enquiry.description}
                      </p>
                    </div>
                  ) : null}

                  {enquiry.matchedProviders && enquiry.matchedProviders.length > 0 ? (
                    <div className="border-t border-surface-border pt-3 text-[12px]">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-secondary">
                        Matched Verified Providers
                      </span>
                      <div className="mt-2 grid gap-2 sm:grid-cols-3">
                        {enquiry.matchedProviders.map((mp, idx) => (
                          <div
                            key={`${mp.businessName}-${idx}`}
                            className="flex items-center gap-2 rounded-lg border border-brand-soft bg-brand-light px-2.5 py-2"
                          >
                            <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-white">
                                {mp.businessName}
                              </p>
                              <p className="truncate text-[11px] text-ink-secondary">{mp.city}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3 max-sm:flex-col max-sm:items-stretch">
                <Link
                  href="/request-service#your-requests"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-brand-primary px-4 text-[13px] font-medium text-white hover:bg-brand-primary-hover max-sm:w-full max-sm:justify-center"
                >
                  <PlusCircle className="h-4 w-4" />
                  Submit Another / View Your Requests
                </Link>
                <Link
                  href="/"
                  className="inline-flex h-10 items-center gap-2 rounded-lg border border-surface-border bg-surface-bg px-4 text-[13px] font-medium text-ink-main hover:bg-surface-elevated max-sm:w-full max-sm:justify-center"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Back to Home
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

export default function RequestSuccessPage() {
  return (
    <div className="min-h-screen bg-surface-bg text-ink-main">
      <PublicHeader />
      <Suspense fallback={<div className="mx-auto max-w-2xl px-4 py-12" />}>
        <RequestSuccessContent />
      </Suspense>
    </div>
  );
}
