import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Notification } from "@/models/Notification";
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
    if (status !== "all") filter.deliveryStatus = status;

    const skip = (page - 1) * limit;
    const [notifications, total, countsRaw] = await Promise.all([
      Notification.find(filter)
        .populate("leadId", "leadCode customerName city allocationStatus")
        .populate("providerId", "providerCode name email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Notification.countDocuments(filter),
      Notification.aggregate([
        { $group: { _id: "$deliveryStatus", count: { $sum: 1 } } },
      ]),
    ]);

    const counts: Record<"sent" | "pending" | "failed", number> = {
      sent: 0,
      pending: 0,
      failed: 0,
    };
    for (const row of countsRaw) {
      if (row._id === "sent" || row._id === "pending" || row._id === "failed") {
        counts[row._id as "sent" | "pending" | "failed"] = Number(row.count);
      }
    }

    return okResponse(
      { notifications, counts },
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
