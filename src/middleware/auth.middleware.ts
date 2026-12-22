import type { NextRequest } from "next/server";
import { getAdminSessionFromRequest, type AdminTokenPayload } from "@/lib/auth";
import { AppError } from "./error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Admin } from "@/models/Admin";

export async function requireAdmin(request: NextRequest): Promise<AdminTokenPayload> {
  const session = await getAdminSessionFromRequest(request);
  if (!session) {
    throw new AppError("Authentication required. Please log in as an administrator.", 401, "UNAUTHORIZED");
  }

  await connectToDatabase();
  const admin = await Admin.findById(session.sub).select("isActive role email name").lean();
  if (!admin || !admin.isActive) {
    throw new AppError("Administrator account is inactive or no longer exists.", 401, "UNAUTHORIZED");
  }

  return session;
}

export function applyCorsHeaders(headers: Headers, origin: string | null): void {
  const autoVercelOrigins = [
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "",
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
  ].filter(Boolean);

  const allowedRaw =
    process.env.CORS_ALLOWED_ORIGINS ||
    process.env.NEXT_PUBLIC_APP_URL ||
    autoVercelOrigins.join(",") ||
    "http://localhost:3000";
  const allowed = allowedRaw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (origin && (allowed.includes(origin) || allowed.includes("*"))) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization, x-prowider-signature");
  }
}
