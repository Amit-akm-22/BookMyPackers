import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Lead } from "@/models/Lead";
import { Notification } from "@/models/Notification";
import { retryLeadAllocation } from "@/services/allocation.service";
import { retryNotificationById } from "@/services/notification.service";

const retrySchema = z.object({
  target: z.enum(["allocations", "notifications"]),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_TOOLS !== "true") {
      throw new AppError("Testing tools are disabled in this environment.", 403, "TEST_TOOLS_DISABLED");
    }
    await connectToDatabase();

    const body = await request.json();
    const { target } = retrySchema.parse(body);
    const actor = { id: admin.sub, email: admin.email };

    if (target === "allocations") {
      const pending = await Lead.find({
        allocationStatus: "Pending Allocation",
        isArchived: false,
      })
        .select("_id leadCode")
        .lean();

      const results = [];
      for (const lead of pending) {
        const res = await retryLeadAllocation(String(lead._id), actor);
        results.push({
          leadCode: res.leadCode,
          status: res.status,
          assignedProviders: res.assignedProviderCodes,
          pendingReason: res.pendingReason ?? null,
        });
      }

      return okResponse({
        target,
        attempted: pending.length,
        succeeded: results.filter((r) => r.status === "Allocated").length,
        stillPending: results.filter((r) => r.status !== "Allocated").length,
        results,
      });
    } else {
      const failed = await Notification.find({ deliveryStatus: "failed" })
        .select("_id notificationCode")
        .lean();

      const results = [];
      for (const notif of failed) {
        try {
          const updated = await retryNotificationById(String(notif._id), actor);
          results.push({
            notificationCode: updated.notificationCode,
            deliveryStatus: updated.deliveryStatus,
            retryCount: updated.retryCount,
            error: updated.lastError ?? null,
          });
        } catch (err) {
          results.push({
            notificationCode: notif.notificationCode,
            deliveryStatus: "failed",
            error: err instanceof Error ? err.message : "Unknown error",
          });
        }
      }

      return okResponse({
        target,
        attempted: failed.length,
        succeeded: results.filter((r) => r.deliveryStatus === "sent").length,
        stillFailed: results.filter((r) => r.deliveryStatus !== "sent").length,
        results,
      });
    }
  } catch (error) {
    return handleApiError(error);
  }
}
