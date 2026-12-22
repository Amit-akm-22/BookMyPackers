import React, { Suspense } from "react";
import { ShieldCheck, Clock, Users } from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { PublicEnquiryForm } from "@/components/forms/PublicEnquiryForm";
import { CustomerRequestsTracker } from "@/components/forms/CustomerRequestsTracker";

export default function RequestServicePage() {
  return (
    <div className="min-h-screen bg-surface-bg text-ink-main">
      <PublicHeader />

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6 max-sm:space-y-6 max-sm:py-6">
        <CustomerRequestsTracker />

        <div>
          <p className="text-[12px] font-semibold uppercase tracking-wider text-blue-400">
            Customer Service Request
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Request a Verified Service Provider
          </h1>
          <p className="mt-1.5 text-[14px] text-ink-secondary">
            Complete the enquiry form below. Valid requests are automatically routed to three
            qualified providers.
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <Suspense
              fallback={
                <div className="h-96 animate-pulse rounded-xl border border-surface-border bg-surface-card" />
              }
            >
              <PublicEnquiryForm />
            </Suspense>
          </div>

          <aside className="space-y-4 lg:col-span-4">
            <div className="rounded-xl border border-surface-border bg-surface-card p-5 shadow-card">
              <h2 className="text-[15px] font-semibold text-white">
                What happens next?
              </h2>
              <ul className="mt-4 space-y-3.5 text-[13px] text-ink-secondary">
                <li className="flex items-start gap-2.5">
                  <Users className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                  <span>
                    <strong className="text-white">3-Provider Matching:</strong> Qualified
                    partners are selected automatically based on your chosen service.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                  <span>
                    <strong className="text-white">Instant Reference ID:</strong> Receive a
                    confirmation code immediately after submission and expand it anytime under
                    Submitted Requests.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
                  <span>
                    <strong className="text-white">Duplicate Guard:</strong> One enquiry per mobile
                    number per service prevents duplicate routing; different services are always
                    allowed.
                  </span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
