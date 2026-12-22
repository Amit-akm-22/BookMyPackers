import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { Admin } from "@/models/Admin";
import { handleApiError, okResponse } from "@/middleware/error.middleware";

export async function GET(request: NextRequest) {
  try {
    const session = await requireAdmin(request);
    const admin = await Admin.findById(session.sub)
      .select("name email role isActive lastLoginAt createdAt")
      .lean();

    return okResponse({ admin });
  } catch (error) {
    return handleApiError(error);
  }
}
