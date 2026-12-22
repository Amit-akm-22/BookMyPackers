import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { getDashboardRecentActivity } from "@/services/dashboard.service";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const activity = await getDashboardRecentActivity();
    return okResponse(activity);
  } catch (error) {
    return handleApiError(error);
  }
}
