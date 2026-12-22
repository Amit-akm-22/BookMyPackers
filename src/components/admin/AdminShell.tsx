"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Bell,
  Briefcase,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FlaskConical,
  GitBranch,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Settings,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAdminSocket } from "@/hooks/useAdminSocket";
import { useToast } from "@/components/ui/ToastProvider";
import { SOCKET_EVENTS } from "@/constants";

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface NavItem {
  label: string;
  href: string;
  matchPrefix: string;
  matchTab?: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_SECTIONS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/admin/dashboard",
        matchPrefix: "/admin/dashboard",
        icon: LayoutDashboard,
      },
    ],
  },
  {
    title: "Management",
    items: [
      {
        label: "Services",
        href: "/admin/services",
        matchPrefix: "/admin/services",
        icon: Briefcase,
      },
      {
        label: "Providers",
        href: "/admin/providers",
        matchPrefix: "/admin/providers",
        icon: Users,
      },
      {
        label: "Leads",
        href: "/admin/leads",
        matchPrefix: "/admin/leads",
        icon: Inbox,
      },
      {
        label: "Lead Allocations",
        href: "/admin/allocations",
        matchPrefix: "/admin/allocations",
        icon: GitBranch,
      },
    ],
  },
  {
    title: "Financial",
    items: [
      {
        label: "Subscriptions",
        href: "/admin/subscriptions",
        matchPrefix: "/admin/subscriptions",
        icon: CreditCard,
      },
      {
        label: "Payments",
        href: "/admin/payments",
        matchPrefix: "/admin/payments",
        icon: Receipt,
      },
    ],
  },
  {
    title: "Operations",
    items: [
      {
        label: "Notifications",
        href: "/admin/notifications",
        matchPrefix: "/admin/notifications",
        icon: Bell,
      },
      {
        label: "Testing Tools",
        href: "/admin/test-tools",
        matchPrefix: "/admin/test-tools",
        icon: FlaskConical,
      },
    ],
  },
  {
    title: "Configuration",
    items: [
      {
        label: "Allocation Settings",
        href: "/admin/settings?tab=allocation",
        matchPrefix: "/admin/settings",
        matchTab: "allocation",
        icon: SlidersHorizontal,
      },
      {
        label: "General Settings",
        href: "/admin/settings?tab=general",
        matchPrefix: "/admin/settings",
        matchTab: "general",
        icon: Settings,
      },
    ],
  },
];

function computeBreadcrumbs(pathname: string, tab: string | null) {
  const segments = pathname.split("/").filter(Boolean);
  const crumbs: Array<{ label: string; href: string }> = [
    { label: "Admin", href: "/admin/dashboard" },
  ];

  if (segments[1]) {
    const labelMap: Record<string, string> = {
      dashboard: "Dashboard",
      services: "Services",
      providers: "Providers",
      leads: "Leads",
      allocations: "Lead Allocations",
      subscriptions: "Subscriptions",
      payments: "Payments",
      notifications: "Notifications",
      "test-tools": "Testing Tools",
      settings: tab === "general" ? "General Settings" : "Allocation Settings",
    };
    crumbs.push({
      label: labelMap[segments[1]] || segments[1],
      href: `/admin/${segments[1]}`,
    });
  }

  if (segments[2]) {
    crumbs.push({
      label: "Detail",
      href: pathname,
    });
  }

  return crumbs;
}

export function AdminShell({
  admin,
  children,
}: {
  admin: AdminUserSummary;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { addToast } = useToast();

  const currentTab = searchParams.get("tab");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const [recentNotifs, setRecentNotifs] = useState<
    Array<{ _id: string; title: string; deliveryStatus: string; createdAt: string }>
  >([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("prowider_sidebar_collapsed");
      if (saved === "true") setCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("prowider_sidebar_collapsed", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  async function refreshQuickNotifications() {
    try {
      const res = await fetch("/api/admin/notifications?limit=5");
      const json = await res.json();
      if (json.success) {
        setRecentNotifs(json.data.notifications || []);
        setFailedCount(json.data.counts?.failed ?? 0);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    refreshQuickNotifications();
  }, [pathname]);

  const { status: socketStatus } = useAdminSocket({
    onEvent: (eventName, payload) => {
      if (eventName === SOCKET_EVENTS.LEAD_ALLOCATED) {
        addToast({
          variant: "success",
          title: `Lead ${String(payload.leadCode || "")} Allocated`,
          description: `Assigned providers: ${
            Array.isArray(payload.assignedProviderCodes)
              ? payload.assignedProviderCodes.join(", ")
              : "3 providers"
          }`,
        });
        refreshQuickNotifications();
      } else if (eventName === SOCKET_EVENTS.LEAD_PENDING) {
        addToast({
          variant: "warning",
          title: `Lead ${String(payload.leadCode || "")} Pending Allocation`,
          description: String(payload.pendingReason || "Requires attention"),
        });
      } else if (eventName === SOCKET_EVENTS.NOTIFICATION_FAILED) {
        addToast({
          variant: "error",
          title: "Notification Delivery Failed",
          description: String(payload.error || "Check Notifications queue for retry"),
        });
        refreshQuickNotifications();
      } else if (eventName === SOCKET_EVENTS.PAYMENT_SUCCESSFUL) {
        addToast({
          variant: "success",
          title: "Subscription Payment Verified",
          description: `Provider ${String(payload.providerCode || "")} quota activated.`,
        });
      }
      window.dispatchEvent(
        new CustomEvent("prowider:realtime", { detail: { eventName, payload } })
      );
    },
    onPollTick: () => {
      refreshQuickNotifications();
      window.dispatchEvent(new CustomEvent("prowider:poll"));
    },
    pollIntervalMs: 15000,
  });

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  const isNavItemActive = (item: NavItem) => {
    if (!pathname.startsWith(item.matchPrefix)) return false;
    if (item.matchTab) {
      if (!currentTab) return item.matchTab === "allocation";
      return currentTab === item.matchTab;
    }
    return true;
  };

  const breadcrumbs = computeBreadcrumbs(pathname, currentTab);

  const sidebarContent = (
    <div className="flex h-full flex-col bg-surface-card">
      <div className="flex h-16 items-center justify-between border-b border-surface-border px-4">
        <Link href="/admin/dashboard" className="flex items-center gap-2.5 overflow-hidden">
          <Image
            src="/images/prowider-emblem.png"
            alt="Prowider Logo"
            width={56}
            height={32}
            className="h-8 w-auto shrink-0 object-contain [filter:drop-shadow(0_0_8px_rgba(56,189,248,0.35))]"
            priority
          />
          {!collapsed ? (
            <div className="truncate">
              <span className="text-[15px] font-bold tracking-tight text-white">
                Prowider
              </span>
              <span className="ml-1.5 text-[11px] font-medium text-ink-secondary">Admin</span>
            </div>
          ) : null}
        </Link>
        <button
          type="button"
          onClick={toggleCollapsed}
          className="hidden rounded-md p-1 text-ink-secondary transition hover:bg-surface-elevated hover:text-white lg:inline-flex"
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-ink-secondary hover:bg-surface-elevated lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            {!collapsed ? (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {section.title}
              </p>
            ) : (
              <div className="mx-2 my-1 border-t border-surface-border" />
            )}
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const active = isNavItemActive(item);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "water-glitter flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors",
                        active
                          ? "bg-brand-light text-blue-300 border border-brand-soft"
                          : "text-ink-secondary hover:bg-surface-elevated hover:text-white border border-transparent",
                        collapsed && "justify-center px-2"
                      )}
                    >
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-blue-400" : "text-ink-secondary"
                        )}
                      />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                      {!collapsed && item.label === "Notifications" && failedCount > 0 ? (
                        <span className="ml-auto rounded-full bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                          {failedCount}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-surface-border p-3">
        <Link
          href="/request-service"
          target="_blank"
          className={cn(
            "flex items-center gap-2 rounded-lg border border-surface-border bg-surface-bg px-2.5 py-2 text-[12px] font-medium text-ink-main transition hover:border-brand-soft hover:bg-brand-light hover:text-blue-300",
            collapsed && "justify-center"
          )}
          title="Open Public Customer Form"
        >
          <Inbox className="h-3.5 w-3.5 shrink-0 text-blue-400" />
          {!collapsed ? <span className="truncate">Public Enquiry Form ↗</span> : null}
        </Link>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-surface-bg text-ink-main">
      <aside
        className={cn(
          "hidden shrink-0 border-r border-surface-border bg-surface-card transition-all duration-200 lg:block",
          collapsed ? "w-[68px]" : "w-64"
        )}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 max-w-[82vw] border-r border-surface-border bg-surface-card shadow-elevated">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-surface-border bg-surface-card/90 px-4 backdrop-blur-md sm:px-6 max-sm:gap-2 max-sm:px-3">
          <div className="flex items-center gap-3 max-sm:min-w-0 max-sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-surface-border p-1.5 text-ink-main hover:bg-surface-elevated lg:hidden max-sm:shrink-0"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] max-sm:min-w-0">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <React.Fragment key={crumb.href + idx}>
                    {idx > 0 ? <span className="text-slate-600 max-sm:hidden">/</span> : null}
                    <Link
                      href={crumb.href}
                      className={cn(
                        "transition hover:text-blue-400 max-sm:truncate",
                        isLast
                          ? "font-semibold text-white"
                          : "text-ink-secondary max-sm:hidden"
                      )}
                    >
                      {crumb.label}
                    </Link>
                  </React.Fragment>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3 max-sm:shrink-0 max-sm:gap-2">
            <div
              className="hidden items-center gap-1.5 rounded-full border border-surface-border bg-surface-bg px-2.5 py-1 text-[11px] font-medium sm:flex"
              title={
                socketStatus === "polling"
                  ? "Serverless auto-refresh active (15s)"
                  : "Real-time Socket.IO connection status"
              }
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  socketStatus === "connected"
                    ? "bg-emerald-400"
                    : socketStatus === "polling"
                      ? "bg-blue-400"
                      : socketStatus === "connecting"
                        ? "bg-amber-400 animate-pulse"
                        : "bg-slate-500"
                )}
              />
              <span className="text-ink-secondary">
                {socketStatus === "connected"
                  ? "Live Sync"
                  : socketStatus === "polling"
                    ? "Auto Sync"
                    : socketStatus === "connecting"
                      ? "Connecting"
                      : "Standby"}
              </span>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setProfileOpen(false);
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-surface-border bg-surface-bg text-ink-secondary transition hover:bg-surface-elevated hover:text-white"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {failedCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-status-error px-1 text-[10px] font-bold text-white">
                    {failedCount}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-surface-border bg-surface-card shadow-elevated max-sm:fixed max-sm:left-3 max-sm:right-3 max-sm:top-[4.25rem] max-sm:z-30 max-sm:mt-0 max-sm:w-auto">
                  <div className="flex items-center justify-between border-b border-surface-border px-4 py-2.5">
                    <span className="text-[13px] font-semibold text-white">
                      Recent Notifications
                    </span>
                    <Link
                      href="/admin/notifications"
                      onClick={() => setNotifOpen(false)}
                      className="text-[12px] font-medium text-blue-400 hover:underline"
                    >
                      View all
                    </Link>
                  </div>
                  <div className="max-h-72 divide-y divide-surface-border overflow-y-auto">
                    {recentNotifs.length === 0 ? (
                      <p className="p-4 text-center text-[12px] text-ink-secondary">
                        No notifications logged yet.
                      </p>
                    ) : (
                      recentNotifs.map((n) => (
                        <div key={n._id} className="px-4 py-2.5 text-[12px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-ink-main">{n.title}</span>
                            <span
                              className={cn(
                                "shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase",
                                n.deliveryStatus === "sent"
                                  ? "bg-emerald-500/15 text-emerald-300"
                                  : n.deliveryStatus === "failed"
                                    ? "bg-red-500/15 text-red-300"
                                    : "bg-amber-500/15 text-amber-300"
                              )}
                            >
                              {n.deliveryStatus}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                className="flex items-center gap-2 rounded-lg border border-surface-border bg-surface-bg px-2.5 py-1.5 text-left transition hover:bg-surface-elevated"
              >
                <div className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-primary text-[11px] font-semibold text-white">
                  {admin.name.slice(0, 1).toUpperCase()}
                </div>
                <div className="hidden sm:block">
                  <p className="text-[12px] font-semibold leading-tight text-white">
                    {admin.name}
                  </p>
                  <p className="text-[10px] leading-tight text-ink-secondary">{admin.email}</p>
                </div>
                <ChevronDown className="h-3.5 w-3.5 text-ink-secondary" />
              </button>

              {profileOpen ? (
                <div className="absolute right-0 mt-2 w-56 rounded-xl border border-surface-border bg-surface-card p-1.5 shadow-elevated">
                  <div className="border-b border-surface-border px-3 py-2">
                    <p className="text-[12px] font-semibold text-white">{admin.name}</p>
                    <p className="truncate text-[11px] text-ink-secondary">{admin.email}</p>
                  </div>
                  <Link
                    href="/admin/settings?tab=general"
                    onClick={() => setProfileOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-ink-main hover:bg-surface-elevated"
                  >
                    <Settings className="h-4 w-4 text-ink-secondary" />
                    Settings
                  </Link>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-red-400 hover:bg-red-500/10"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign Out
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 max-sm:p-3">{children}</main>
      </div>
    </div>
  );
}
