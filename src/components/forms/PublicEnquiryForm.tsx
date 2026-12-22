"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Send } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/FormControls";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/Card";

interface ActiveServiceItem {
  _id: string;
  name: string;
  slug: string;
  description: string;
}

export function PublicEnquiryForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectedServiceId = searchParams.get("serviceId") || "";

  const [services, setServices] = useState<ActiveServiceItem[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const [form, setForm] = useState({
    customerName: "",
    mobileNumber: "",
    city: "",
    serviceId: preselectedServiceId,
    description: "",
  });

  useEffect(() => {
    let active = true;
    async function loadServices() {
      try {
        const res = await fetch("/api/services", { cache: "no-store" });
        const json = await res.json();
        if (active && json.success && Array.isArray(json.data?.services)) {
          const list: ActiveServiceItem[] = json.data.services;
          setServices(list);
          if (preselectedServiceId && list.some((s) => s._id === preselectedServiceId)) {
            setForm((prev) => ({ ...prev, serviceId: preselectedServiceId }));
          } else if (list.length > 0) {
            setForm((prev) => ({ ...prev, serviceId: prev.serviceId || list[0]._id }));
          }
        }
      } catch {
        if (active) setServerError("Unable to load active services. Please refresh.");
      } finally {
        if (active) setLoadingServices(false);
      }
    }
    loadServices();
    return () => {
      active = false;
    };
  }, [preselectedServiceId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setServerError(
          json?.error?.message || "Unable to submit your service enquiry. Please check your details."
        );
        return;
      }

      const refCode = json.data?.enquiry?.leadCode;
      if (refCode) {
        try {
          const raw = localStorage.getItem("prowider_customer_refs");
          const existing: string[] = raw ? JSON.parse(raw) : [];
          const updated = [refCode, ...existing.filter((r) => r !== refCode)].slice(0, 15);
          localStorage.setItem("prowider_customer_refs", JSON.stringify(updated));
          window.dispatchEvent(new CustomEvent("prowider:customer-requests-updated"));
        } catch {
          // ignore localStorage errors
        }
      }
      router.push(`/request-success?ref=${encodeURIComponent(refCode)}`);
    } catch {
      setServerError("Network error while submitting your enquiry. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const selectedService = services.find((s) => s._id === form.serviceId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Service Enquiry Details</CardTitle>
        <CardDescription>
          Submit your requirement once. Prowider verifies availability and routes your request to 3
          eligible service providers automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {serverError ? (
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-3 text-[13px] text-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <div>
              <p className="font-medium text-white">Submission could not be completed</p>
              <p className="mt-0.5 text-[12px] text-red-300">{serverError}</p>
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="customerName" required>
                Customer Name
              </Label>
              <Input
                id="customerName"
                name="customerName"
                placeholder="e.g. Jordan Rivera"
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                required
                minLength={2}
                className="mt-1.5"
              />
            </div>

            <div>
              <Label htmlFor="mobileNumber" required>
                Mobile Number
              </Label>
              <Input
                id="mobileNumber"
                name="mobileNumber"
                type="tel"
                placeholder="e.g. 9876543210"
                value={form.mobileNumber}
                onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
                required
                className="mt-1.5"
              />
              <p className="mt-1 text-[11px] text-ink-secondary">
                10–15 digits. One active enquiry per mobile number per service.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="city" required>
                City
              </Label>
              <Input
                id="city"
                name="city"
                placeholder="e.g. New York"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                required
                minLength={2}
                className="mt-1.5"
              />
            </div>

            <div>
              <Label htmlFor="serviceId" required>
                Service Type
              </Label>
              <Select
                id="serviceId"
                name="serviceId"
                value={form.serviceId}
                onChange={(e) => setForm({ ...form, serviceId: e.target.value })}
                disabled={loadingServices || services.length === 0}
                required
                className="mt-1.5"
              >
                {loadingServices ? (
                  <option value="">Loading active services...</option>
                ) : services.length === 0 ? (
                  <option value="">No active services currently available</option>
                ) : (
                  services.map((svc) => (
                    <option key={svc._id} value={svc._id}>
                      {svc.name}
                    </option>
                  ))
                )}
              </Select>
            </div>
          </div>

          {selectedService ? (
            <div className="flex items-start gap-2 rounded-lg border border-brand-soft bg-brand-light px-3 py-2.5 text-[12px] text-blue-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
              <span>{selectedService.description}</span>
            </div>
          ) : null}

          <div>
            <Label htmlFor="description" required>
              Description of Requirement
            </Label>
            <Textarea
              id="description"
              name="description"
              rows={4}
              placeholder="Describe your scope, timeline, location details, and any specific preferences..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              required
              minLength={10}
              className="mt-1.5"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-[12px] text-ink-secondary">
              No account registration required. Instant reference ID generated on submission.
            </p>
            <Button
              type="submit"
              size="lg"
              loading={submitting}
              disabled={loadingServices || services.length === 0}
              className="max-sm:w-full"
            >
              <Send className="h-4 w-4" />
              Submit Service Enquiry
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
