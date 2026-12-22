import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { getDashboardCharts } from "@/services/dashboard.service";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    const sp = request.nextUrl.searchParams;
    const charts = await getDashboardCharts({
      dateFrom: sp.get("dateFrom"),
      dateTo: sp.get("dateTo"),
    });
    return okResponse(charts);
  } catch (error) {
    return handleApiError(error);
  }
}
