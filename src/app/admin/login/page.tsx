"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, Lock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/FormControls";
import { Card, CardContent } from "@/components/ui/Card";

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = searchParams.get("redirect") || "/admin/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json?.error?.message || "Invalid administrator credentials.");
        return;
      }

      router.push(redirectTarget.startsWith("/admin") ? redirectTarget : "/admin/dashboard");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-surface-bg px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <Image
            src="/images/prowider-emblem.png"
            alt="Prowider Logo"
            width={110}
            height={64}
            className="h-14 w-auto object-contain [filter:drop-shadow(0_0_12px_rgba(56,189,248,0.4))]"
            priority
          />
          <h1 className="mt-4 text-[24px] font-bold tracking-tight text-white max-sm:text-[22px]">
            Prowider Admin Console
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Sign in with your administrator credentials to manage distribution, quotas, and leads.
          </p>
        </div>

        <Card>
          <CardContent className="p-6 max-sm:p-5">
            {error ? (
              <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2.5 text-[13px] text-red-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span>{error}</span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="email" required>
                  Admin Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@prowider.io"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="mt-1.5"
                />
              </div>

              <div>
                <Label htmlFor="password" required>
                  Password
                </Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="mt-1.5"
                />
              </div>

              <Button type="submit" size="lg" loading={loading} className="w-full">
                <Lock className="h-4 w-4" />
                Sign In to Admin Panel
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="mt-5 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-secondary hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Return to Public Enquiry Portal
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-bg" />}>
      <AdminLoginForm />
    </Suspense>
  );
}
