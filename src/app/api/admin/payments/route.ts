import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Payment } from "@/models/Payment";
import { PaymentEvent } from "@/models/PaymentEvent";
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

    const filter: Record<string, unknown> = {};
    if (status !== "all") filter.status = status;

    const skip = (page - 1) * limit;
    const [payments, total, events] = await Promise.all([
      Payment.find(filter)
        .populate("providerId", "providerCode name businessName email")
        .populate("subscriptionId", "planName status quotaLimit billingPeriodKey")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payment.countDocuments(filter),
      PaymentEvent.find({})
        .populate("providerId", "providerCode name")
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    ]);

    return okResponse(
      { payments, events },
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
