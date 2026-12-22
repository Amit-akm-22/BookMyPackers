import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Subscription } from "@/models/Subscription";
import { safeParseInt } from "@/lib/utils";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/constants";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await connectToDatabase();

    const sp = request.nextUrl.searchParams;
    const page = safeParseInt(sp.get("page"), 1);
    const limit = Math.min(MAX_PAGE_SIZE, safeParseInt(sp.get("limit"), DEFAULT_PAGE_SIZE));
    const status = sp.get("status") || "all";
    const providerId = sp.get("providerId") || "all";

    const filter: Record<string, unknown> = {};
    if (status !== "all") filter.status = status;
    if (providerId !== "all") filter.providerId = providerId;

    const skip = (page - 1) * limit;
    const [subscriptions, total] = await Promise.all([
      Subscription.find(filter)
        .populate("providerId", "providerCode name businessName email monthlyLeadQuota leadsReceivedThisMonth subscriptionStatus")
        .populate("lastPaymentId", "paymentReference amount currency status paidAt")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Subscription.countDocuments(filter),
    ]);

    return okResponse(
      { subscriptions },
      {
        meta: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
