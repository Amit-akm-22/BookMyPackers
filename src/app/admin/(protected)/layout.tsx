import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { getAdminSessionFromCookies } from "@/lib/auth";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getAdminSessionFromCookies();
  if (!session) {
    redirect("/admin/login");
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-surface-bg" />}>
      <AdminShell
        admin={{
          id: session.sub,
          name: session.name,
          email: session.email,
          role: session.role,
        }}
      >
        {children}
      </AdminShell>
    </Suspense>
  );
}
