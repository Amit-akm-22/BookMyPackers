import React from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, CheckCircle2, Layers, Lock, RefreshCw, ShieldCheck, Zap } from "lucide-react";
import { PublicHeader } from "@/components/layout/PublicHeader";
import { ServiceIcon } from "@/components/layout/ServiceIcon";
import { connectToDatabase } from "@/lib/mongodb";
import { serviceRepository } from "@/repositories/service.repository";

export const dynamic = "force-dynamic";

async function loadActiveServicesSafe() {
  try {
    await connectToDatabase();
    return await serviceRepository.findActiveServices();
  } catch {
    return [];
  }
}

export default async function HomePage() {
  const activeServices = await loadActiveServicesSafe();

  return (
    <div className="min-h-screen bg-surface-bg text-ink-main">
      <PublicHeader />

      {/* Full-Viewport Above-the-Fold Hero Section */}
      <section
        id="hero"
        className="relative flex min-h-[calc(100vh-5rem)] scroll-mt-20 items-center overflow-hidden border-b border-surface-border bg-surface-card max-sm:min-h-[calc(100vh-4rem)] max-sm:scroll-mt-16"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(59,130,246,0.16),_transparent_52%),radial-gradient(circle_at_bottom_left,_rgba(30,64,175,0.18),_transparent_48%)]"
        />
        <div className="relative mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:py-16 max-sm:py-8">
          <div className="grid items-center gap-10 lg:grid-cols-12 max-sm:gap-8">
            <div className="lg:col-span-7">
              <div className="water-glitter inline-flex items-center gap-2 rounded-full border border-brand-soft bg-brand-light px-3.5 py-1 text-[12px] font-medium text-blue-300 max-sm:px-3 max-sm:text-[11px]">
                <Zap className="h-3.5 w-3.5 text-blue-400 max-sm:shrink-0" />
                Automated 3-Provider Distribution Engine
              </div>
              <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-[42px] sm:leading-[1.15] max-sm:mt-4 max-sm:text-[26px] max-sm:leading-[1.2]">
                Connect your service request with three verified providers automatically.
              </h1>
              <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-ink-secondary max-sm:mt-4 max-sm:text-[14px]">
                Prowider captures customer enquiries and executes real-time, rule-governed matching
                across active, capacity-verified service specialists using deterministic round-robin
                fairness and database-level concurrency protection.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5 max-sm:mt-6">
                <Link
                  href="/request-service"
                  className="water-glitter-btn inline-flex h-11 items-center gap-2 rounded-lg bg-brand-primary px-5 text-[14px] font-medium text-white shadow-sm hover:bg-brand-primary-hover max-sm:w-full max-sm:justify-center"
                >
                  Request a Service
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="water-glitter rounded-2xl border border-surface-border bg-surface-bg/90 p-6 shadow-elevated backdrop-blur-sm max-sm:p-4">
                <h2 className="text-[16px] font-semibold text-white">
                  Platform Allocation Guarantees
                </h2>
                <p className="mt-1 text-[12px] text-ink-secondary">
                  Enforced transactionally on every incoming enquiry
                </p>
                <ul className="mt-5 space-y-3.5">
                  {[
                    {
                      icon: CheckCircle2,
                      title: "Exact 3-Provider Matching",
                      desc: "Every allocated enquiry receives exactly three active, eligible providers.",
                    },
                    {
                      icon: RefreshCw,
                      title: "Persistent Fair Rotation",
                      desc: "Rotating pools advance deterministically in MongoDB without starvation.",
                    },
                    {
                      icon: Lock,
                      title: "Strict Duplicate & Quota Control",
                      desc: "Unique database indexes prevent duplicate submissions and quota overflows.",
                    },
                  ].map((item) => (
                    <li
                      key={item.title}
                      className="water-glitter flex items-start gap-3 rounded-xl border border-surface-border bg-surface-card p-4 shadow-card"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-light text-blue-400">
                        <item.icon className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-[13px] font-semibold text-white">{item.title}</p>
                        <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">
                          {item.desc}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Scrolled Section 1: Visual Distribution Architecture */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 max-sm:py-10">
        <div className="water-glitter grid items-center gap-10 rounded-2xl border border-surface-border bg-surface-card p-6 shadow-card sm:p-10 lg:grid-cols-12 max-sm:gap-6 max-sm:p-5">
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-blue-500/30 bg-slate-950 shadow-[0_0_40px_-12px_rgba(59,130,246,0.35)]">
              <Image
                src="/images/prowider-smart-lead-routing-hub.png"
                alt="Prowider Smart Lead Routing Hub showing 1 customer enquiry routed to 3 verified providers"
                width={1774}
                height={887}
                className="h-auto w-full object-cover"
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-soft bg-brand-light px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-300">
              <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
              Intelligent Routing Engine
            </span>
            <h2 className="text-[24px] font-bold tracking-tight text-white max-sm:text-[20px]">
              Built for Fair, Auditable Lead Allocation
            </h2>
            <p className="text-[14px] leading-relaxed text-ink-secondary">
              Every customer enquiry moves through service verification, duplicate screening,
              mandatory partner selection, and persistent round-robin rotation in a single atomic
              MongoDB transaction.
            </p>
            <div className="grid gap-3 pt-2 sm:grid-cols-2">
              <div className="water-glitter rounded-xl border border-surface-border bg-surface-bg p-3.5">
                <p className="text-[13px] font-semibold text-white">ACID Transactions</p>
                <p className="mt-0.5 text-[12px] text-ink-secondary">
                  Zero partial allocations or quota overruns under concurrent bursts.
                </p>
              </div>
              <div className="water-glitter rounded-xl border border-surface-border bg-surface-bg p-3.5">
                <p className="text-[13px] font-semibold text-white">Outbox Reliability</p>
                <p className="mt-0.5 text-[12px] text-ink-secondary">
                  Instant provider alerts with retryable delivery tracking.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Scrolled Section 2: Active Services Directory */}
      <section id="services" className="mx-auto max-w-6xl scroll-mt-20 px-4 pb-16 pt-2 sm:px-6 max-sm:scroll-mt-16 max-sm:pb-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wider text-blue-400">
              Live Service Catalog
            </p>
            <h2 className="mt-1 text-[24px] font-bold tracking-tight text-white max-sm:text-[20px]">
              Available Services
            </h2>
            <p className="mt-1 text-[14px] text-ink-secondary">
              Dynamically managed from our Admin Console and updated in real time.
            </p>
          </div>
          <Link
            href="/request-service"
            className="text-[13px] font-medium text-blue-400 hover:underline"
          >
            Go to enquiry form →
          </Link>
        </div>

        {activeServices.length === 0 ? (
          <div className="mt-8 rounded-xl border border-dashed border-surface-border bg-surface-card p-10 text-center">
            <Layers className="mx-auto h-7 w-7 text-blue-400" />
            <h3 className="mt-3 text-[15px] font-semibold text-white">
              No active services published yet
            </h3>
            <p className="mt-1 text-[13px] text-ink-secondary">
              Run the seed script or activate services in the Admin Panel to accept customer
              enquiries.
            </p>
          </div>
        ) : (
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {activeServices.map((svc) => (
              <div
                key={String(svc._id)}
                className="water-glitter flex flex-col justify-between rounded-xl border border-surface-border bg-surface-card p-5 shadow-card hover:-translate-y-0.5 hover:bg-surface-elevated/60"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-light text-blue-400">
                      <ServiceIcon name={svc.icon} className="h-5 w-5" />
                    </div>
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                      Accepting Requests
                    </span>
                  </div>
                  <h3 className="mt-4 text-[17px] font-semibold text-white">{svc.name}</h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
                    {svc.description}
                  </p>
                </div>

                <div className="mt-5 border-t border-surface-border pt-4">
                  <Link
                    href={`/request-service?serviceId=${String(svc._id)}`}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-blue-400 hover:text-blue-300"
                  >
                    Request {svc.name}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Scrolled Section 3: How It Works */}
      <section id="how-it-works" className="scroll-mt-20 border-t border-surface-border bg-surface-card max-sm:scroll-mt-16">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 max-sm:py-12">
          <div className="max-w-xl">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-blue-400">
              Distribution Workflow
            </p>
            <h2 className="mt-1 text-[24px] font-bold tracking-tight text-white max-sm:text-[20px]">
              How Prowider processes every enquiry
            </h2>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Submit Enquiry",
                text: "Provide your contact details, city, service category, and requirement brief without needing to register.",
              },
              {
                step: "02",
                title: "Eligibility & Rule Validation",
                text: "Our allocation engine verifies active providers, subscription status, monthly lead quotas, and mandatory partners.",
              },
              {
                step: "03",
                title: "Three Providers Notified",
                text: "Assignments commit atomically in MongoDB, provider notifications dispatch immediately, and you receive a tracking code.",
              },
            ].map((item) => (
              <div
                key={item.step}
                className="water-glitter rounded-xl border border-surface-border bg-surface-bg p-6 hover:bg-brand-light/40"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand-primary text-[12px] font-bold text-white">
                  {item.step}
                </span>
                <h3 className="mt-4 text-[16px] font-semibold text-white">{item.title}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-secondary">
                  {item.text}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-surface-border bg-surface-bg py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-[12px] text-ink-secondary sm:px-6">
          <p>© {new Date().getFullYear()} Prowider Enterprise Lead Distribution Platform.</p>
          <div className="flex items-center gap-4">
            <Link href="/request-service" className="hover:text-white">
              Request Service
            </Link>
            <Link href="/admin/login" className="hover:text-white">
              Admin Login
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
