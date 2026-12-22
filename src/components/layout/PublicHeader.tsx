"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

type ActiveNavKey = "home" | "services" | "how-it-works" | "enquiry";

export function PublicHeader() {
  const pathname = usePathname();
  const [scrollSection, setScrollSection] = useState<"home" | "services" | "how-it-works">("home");

  useEffect(() => {
    if (pathname !== "/") return;

    let rafId = 0;
    const updateActiveSection = () => {
      const howEl = document.getElementById("how-it-works");
      const servicesEl = document.getElementById("services");
      const threshold = window.innerHeight * 0.45;
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 60;

      if (nearBottom || (howEl && howEl.getBoundingClientRect().top <= threshold)) {
        setScrollSection("how-it-works");
      } else if (servicesEl && servicesEl.getBoundingClientRect().top <= threshold) {
        setScrollSection("services");
      } else {
        setScrollSection("home");
      }
    };

    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateActiveSection);
    };

    updateActiveSection();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  const activeKey: ActiveNavKey =
    pathname === "/request-service" || pathname === "/request-success"
      ? "enquiry"
      : pathname === "/"
        ? scrollSection
        : "home";

  const navItems: Array<{ key: ActiveNavKey; label: string; href: string }> = [
    { key: "home", label: "Home", href: "/" },
    { key: "services", label: "Services", href: "/#services" },
    { key: "how-it-works", label: "How It Works", href: "/#how-it-works" },
    { key: "enquiry", label: "Submit Enquiry", href: "/request-service" },
  ];

  function handleHomeClick(e: React.MouseEvent<HTMLAnchorElement>) {
    if (pathname === "/") {
      e.preventDefault();
      if (window.location.hash) {
        window.history.replaceState(null, "", "/");
      }
      window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-surface-border bg-surface-card/90 backdrop-blur-md">
      <div className="mx-auto flex h-20 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          onClick={handleHomeClick}
          className="flex items-center gap-3 rounded-xl px-2.5 py-1.5 transition hover:opacity-95"
        >
          <Image
            src="/images/prowider-emblem.png"
            alt="Prowider Logo"
            width={68}
            height={40}
            className="h-11 w-auto object-contain [filter:drop-shadow(0_0_8px_rgba(56,189,248,0.35))]"
            priority
          />
          <div>
            <span className="text-[18px] font-bold tracking-tight text-white">
              Prowider
            </span>
            <span className="ml-2 hidden rounded-md border border-brand-soft bg-brand-light px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-300 sm:inline-block">
              Enterprise
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-2 text-[14px] font-medium md:flex">
          {navItems.map((item) => {
            const isActive = activeKey === item.key;
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={item.key === "home" ? handleHomeClick : undefined}
                className={cn(
                  "rounded-lg border px-3.5 py-2 transition",
                  isActive
                    ? "water-glitter-active"
                    : "border-transparent text-ink-secondary hover:bg-surface-elevated/50 hover:text-white"
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center">
          <Link
            href="/request-service"
            className={cn(
              "water-glitter-btn inline-flex h-10 items-center gap-2 rounded-lg bg-brand-primary px-5 text-[14px] font-medium text-white shadow-sm hover:bg-brand-primary-hover",
              activeKey === "enquiry" && "ring-2 ring-sky-300/60"
            )}
          >
            Request Service
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
