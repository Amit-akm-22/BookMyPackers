"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Save, Settings, SlidersHorizontal } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/FormControls";
import { ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/ToastProvider";

interface RuleRow {
  _id: string;
  strategyKey: "service_1" | "service_2" | "service_3" | "custom";
  allowDynamicRotatingPool: boolean;
  isActive: boolean;
  serviceId: { _id: string; name: string; slug: string; status: string };
  mandatoryProviderIds: Array<{ _id: string; providerCode: string; name: string }>;
  rotatingProviderIds: Array<{ _id: string; providerCode: string; name: string }>;
}

interface ProviderOption {
  _id: string;
  providerCode: string;
  name: string;
  isActive: boolean;
  servicesOffered: string[];
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { addToast } = useToast();

  const activeTab = searchParams.get("tab") === "general" ? "general" : "allocation";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);

  const [general, setGeneral] = useState({
    platformName: "Prowider Enterprise",
    supportEmail: "support@prowider.io",
    defaultMonthlyQuota: 10,
    requireActiveSubscription: true,
    simulateEmailNotifications: false,
    simulateNotificationFailure: false,
  });

  const [rules, setRules] = useState<RuleRow[]>([]);
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [draftRules, setDraftRules] = useState<
    Record<
      string,
      {
        mandatoryIds: string[];
        rotatingIds: string[];
        allowDynamicRotatingPool: boolean;
        isActive: boolean;
      }
    >
  >({});

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/settings", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Failed loading");

      if (json.data.general) {
        setGeneral({
          platformName: json.data.general.platformName,
          supportEmail: json.data.general.supportEmail,
          defaultMonthlyQuota: json.data.general.defaultMonthlyQuota,
          requireActiveSubscription: json.data.general.requireActiveSubscription,
          simulateEmailNotifications: json.data.general.simulateEmailNotifications,
          simulateNotificationFailure: json.data.general.simulateNotificationFailure,
        });
      }
      const loadedRules: RuleRow[] = json.data.rules || [];
      setRules(loadedRules);
      setProviders(json.data.providers || []);

      const draft: typeof draftRules = {};
      for (const r of loadedRules) {
        draft[r.serviceId._id] = {
          mandatoryIds: r.mandatoryProviderIds.map((p) => p._id),
          rotatingIds: r.rotatingProviderIds.map((p) => p._id),
          allowDynamicRotatingPool: r.allowDynamicRotatingPool,
          isActive: r.isActive,
        };
      }
      setDraftRules(draft);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading settings");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  async function saveGeneralSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ general }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Save failed");
      addToast({ variant: "success", title: "General Settings Saved", description: json.message });
    } catch (err) {
      addToast({
        variant: "error",
        title: "Save Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSavingGeneral(false);
    }
  }

  async function saveAllocationRule(serviceId: string, strategyKey: RuleRow["strategyKey"]) {
    const draft = draftRules[serviceId];
    if (!draft) return;
    setSavingRuleId(serviceId);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocationRule: {
            serviceId,
            strategyKey,
            mandatoryProviderIds: draft.mandatoryIds,
            rotatingProviderIds: draft.rotatingIds,
            allowDynamicRotatingPool: draft.allowDynamicRotatingPool,
            isActive: draft.isActive,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json?.error?.message || "Rule save failed");
      addToast({
        variant: "success",
        title: "Allocation Rule Updated",
        description: "MongoDB distribution configuration updated.",
      });
      loadSettings();
    } catch (err) {
      addToast({
        variant: "error",
        title: "Save Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSavingRuleId(null);
    }
  }

  function toggleRole(serviceId: string, providerId: string, role: "mandatory" | "rotating") {
    setDraftRules((prev) => {
      const current = prev[serviceId];
      if (!current) return prev;

      if (role === "mandatory") {
        const exists = current.mandatoryIds.includes(providerId);
        const mandatoryIds = exists
          ? current.mandatoryIds.filter((x) => x !== providerId)
          : [...current.mandatoryIds, providerId];
        const rotatingIds = current.rotatingIds.filter((x) => x !== providerId);
        return { ...prev, [serviceId]: { ...current, mandatoryIds, rotatingIds } };
      } else {
        const exists = current.rotatingIds.includes(providerId);
        const rotatingIds = exists
          ? current.rotatingIds.filter((x) => x !== providerId)
          : [...current.rotatingIds, providerId];
        const mandatoryIds = current.mandatoryIds.filter((x) => x !== providerId);
        return { ...prev, [serviceId]: { ...current, mandatoryIds, rotatingIds } };
      }
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[26px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Platform Configuration
          </h1>
          <p className="mt-0.5 text-[13px] text-ink-secondary">
            Configure service allocation rules, mandatory/rotating pools, and global system
            policies.
          </p>
        </div>

        <div className="flex rounded-lg border border-surface-border bg-surface-card p-1 max-sm:w-full">
          <button
            type="button"
            onClick={() => router.push("/admin/settings?tab=allocation")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition max-sm:flex-1 max-sm:justify-center max-sm:text-[12px] ${
              activeTab === "allocation"
                ? "bg-brand-light text-blue-300"
                : "text-ink-secondary hover:text-white"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Allocation Settings
          </button>
          <button
            type="button"
            onClick={() => router.push("/admin/settings?tab=general")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition max-sm:flex-1 max-sm:justify-center max-sm:text-[12px] ${
              activeTab === "general"
                ? "bg-brand-light text-blue-300"
                : "text-ink-secondary hover:text-white"
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            General Settings
          </button>
        </div>
      </div>

      {error ? (
        <ErrorState message={error} onRetry={loadSettings} />
      ) : loading ? (
        <Skeleton className="h-80" />
      ) : activeTab === "general" ? (
        <Card>
          <CardHeader>
            <CardTitle>General Platform Settings</CardTitle>
            <CardDescription>
              Business policy flags persisted in MongoDB SystemSetting collection
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveGeneralSettings} className="max-w-2xl space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="gen-name">Platform Name</Label>
                  <Input
                    id="gen-name"
                    value={general.platformName}
                    onChange={(e) => setGeneral({ ...general, platformName: e.target.value })}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label htmlFor="gen-email">Support Email</Label>
                  <Input
                    id="gen-email"
                    type="email"
                    value={general.supportEmail}
                    onChange={(e) => setGeneral({ ...general, supportEmail: e.target.value })}
                    className="mt-1"
                  />
                </div>
              </div>

              <div className="w-56 max-sm:w-full">
                <Label htmlFor="gen-quota">Default Monthly Quota</Label>
                <Input
                  id="gen-quota"
                  type="number"
                  min={1}
                  max={1000}
                  value={general.defaultMonthlyQuota}
                  onChange={(e) =>
                    setGeneral({ ...general, defaultMonthlyQuota: Number(e.target.value) })
                  }
                  className="mt-1"
                />
              </div>

              <div className="space-y-2.5 rounded-lg border border-surface-border bg-surface-bg p-4 text-[13px]">
                <label className="flex items-center gap-2.5 font-medium text-white">
                  <input
                    type="checkbox"
                    checked={general.requireActiveSubscription}
                    onChange={(e) =>
                      setGeneral({ ...general, requireActiveSubscription: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-surface-border text-brand-primary"
                  />
                  Require active subscription status for provider lead eligibility
                </label>

                <label className="flex items-center gap-2.5 font-medium text-white">
                  <input
                    type="checkbox"
                    checked={general.simulateEmailNotifications}
                    onChange={(e) =>
                      setGeneral({ ...general, simulateEmailNotifications: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-surface-border text-brand-primary"
                  />
                  Attempt Nodemailer SMTP email delivery when SMTP credentials are configured
                </label>

                <label className="flex items-center gap-2.5 font-medium text-red-400">
                  <input
                    type="checkbox"
                    checked={general.simulateNotificationFailure}
                    onChange={(e) =>
                      setGeneral({ ...general, simulateNotificationFailure: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-surface-border text-status-error"
                  />
                  Simulate outbox notification delivery failure (for retry recovery testing)
                </label>
              </div>

              <Button type="submit" loading={savingGeneral}>
                <Save className="h-4 w-4" />
                Save General Settings
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {rules.map((rule) => {
            const serviceId = rule.serviceId._id;
            const draft = draftRules[serviceId];
            if (!draft) return null;

            const serviceProviders = providers.filter((p) =>
              p.servicesOffered.includes(serviceId)
            );

            return (
              <Card key={rule._id}>
                <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <CardTitle>{rule.serviceId.name}</CardTitle>
                      <Badge variant="info">{rule.strategyKey}</Badge>
                      <Badge variant={draft.isActive ? "success" : "neutral"}>
                        {draft.isActive ? "Rule Active" : "Rule Disabled"}
                      </Badge>
                    </div>
                    <CardDescription>
                      Every lead selects {draft.mandatoryIds.length} mandatory +{" "}
                      {Math.max(0, 3 - draft.mandatoryIds.length)} rotating = 3 total providers
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    loading={savingRuleId === serviceId}
                    onClick={() => saveAllocationRule(serviceId, rule.strategyKey)}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save Rule
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="overflow-x-auto rounded-lg border border-surface-border bg-surface-bg">
                    <table className="w-full text-left text-[13px]">
                      <thead className="border-b border-surface-border bg-surface-card text-[11px] font-semibold uppercase text-ink-secondary">
                        <tr>
                          <th className="px-4 py-2">Eligible Service Provider</th>
                          <th className="px-4 py-2 text-center">Mandatory</th>
                          <th className="px-4 py-2 text-center">Rotating Pool</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-surface-border">
                        {serviceProviders.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="px-4 py-4 text-center text-ink-secondary">
                              No providers currently offer {rule.serviceId.name}.
                            </td>
                          </tr>
                        ) : (
                          serviceProviders.map((p) => (
                            <tr key={p._id}>
                              <td className="px-4 py-2 text-white">
                                <span className="font-mono font-bold text-blue-300">
                                  {p.providerCode}
                                </span>{" "}
                                — {p.name}
                              </td>
                              <td className="px-4 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={draft.mandatoryIds.includes(p._id)}
                                  onChange={() => toggleRole(serviceId, p._id, "mandatory")}
                                  className="h-4 w-4 rounded border-surface-border text-brand-primary"
                                />
                              </td>
                              <td className="px-4 py-2 text-center">
                                <input
                                  type="checkbox"
                                  checked={draft.rotatingIds.includes(p._id)}
                                  onChange={() => toggleRole(serviceId, p._id, "rotating")}
                                  className="h-4 w-4 rounded border-surface-border text-brand-primary"
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap items-center gap-6 text-[13px]">
                    <label className="flex items-center gap-2 font-medium text-white">
                      <input
                        type="checkbox"
                        checked={draft.allowDynamicRotatingPool}
                        onChange={(e) =>
                          setDraftRules((prev) => ({
                            ...prev,
                            [serviceId]: {
                              ...draft,
                              allowDynamicRotatingPool: e.target.checked,
                            },
                          }))
                        }
                        className="h-4 w-4 rounded border-surface-border text-brand-primary"
                      />
                      Auto-include newly added providers offering this service in rotating pool
                    </label>

                    <Select
                      value={rule.strategyKey}
                      onChange={(e) => {
                        const val = e.target.value as RuleRow["strategyKey"];
                        setRules((prev) =>
                          prev.map((r) =>
                            r.serviceId._id === serviceId ? { ...r, strategyKey: val } : r
                          )
                        );
                      }}
                      className="w-44 max-sm:w-full"
                    >
                      <option value="service_1">Strategy: Service 1</option>
                      <option value="service_2">Strategy: Service 2</option>
                      <option value="service_3">Strategy: Service 3</option>
                      <option value="custom">Strategy: Custom</option>
                    </Select>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
