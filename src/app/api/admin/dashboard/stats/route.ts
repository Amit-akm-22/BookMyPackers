import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { getDashboardStats } from "@/services/dashboard.service";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const sp = request.nextUrl.searchParams;
    const stats = await getDashboardStats({
      dateFrom: sp.get("dateFrom"),
      dateTo: sp.get("dateTo"),
    });
    return okResponse(stats);
  } catch (error) {
    return handleApiError(error);
  }
}
