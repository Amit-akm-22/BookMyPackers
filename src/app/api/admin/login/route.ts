import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { Admin } from "@/models/Admin";
import { loginSchema } from "@/lib/validators";
import { setAdminAuthCookie, signAdminToken, verifyPassword } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { recordAuditLog } from "@/services/audit.service";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`admin-login:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      throw new AppError("Too many login attempts. Please try again in a minute.", 429, "RATE_LIMITED");
    }

    const body = await request.json();
    const { email, password } = loginSchema.parse(body);

    await connectToDatabase();
    const admin = await Admin.findOne({ email });
    if (!admin || !admin.isActive) {
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    const passwordMatches = await verifyPassword(password, admin.passwordHash);
    if (!passwordMatches) {
      await recordAuditLog({
        actorType: "admin",
        actorEmail: email,
        action: "admin.login_failed",
        entityType: "Admin",
        entityId: String(admin._id),
        ipAddress: ip,
      });
      throw new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS");
    }

    admin.lastLoginAt = new Date();
    await admin.save();

    const token = await signAdminToken({
      sub: String(admin._id),
      email: admin.email,
      name: admin.name,
      role: admin.role,
    });

    await recordAuditLog({
      actorType: "admin",
      actorId: String(admin._id),
      actorEmail: admin.email,
      action: "admin.login",
      entityType: "Admin",
      entityId: String(admin._id),
      ipAddress: ip,
    });

    const response = okResponse({
      admin: {
        id: String(admin._id),
        name: admin.name,
        email: admin.email,
        role: admin.role,
        lastLoginAt: admin.lastLoginAt,
      },
    });
    setAdminAuthCookie(response, token);
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
