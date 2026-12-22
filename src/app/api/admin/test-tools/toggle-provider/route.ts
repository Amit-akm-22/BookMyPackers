import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Provider } from "@/models/Provider";
import { objectIdSchema } from "@/lib/validators";
import { recordAuditLog } from "@/services/audit.service";

const toggleSchema = z.object({
  providerId: objectIdSchema,
  action: z.enum(["deactivate", "activate", "exhaust_quota", "expire_subscription", "restore_subscription"]),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_TOOLS !== "true") {
      throw new AppError("Testing tools are disabled in this environment.", 403, "TEST_TOOLS_DISABLED");
    }
    await connectToDatabase();

    const body = await request.json();
    const { providerId, action } = toggleSchema.parse(body);

    const provider = await Provider.findOne({ _id: providerId, isDeleted: false });
    if (!provider) {
      throw new AppError("Provider not found", 404, "NOT_FOUND");
    }

    if (action === "deactivate") provider.isActive = false;
    if (action === "activate") provider.isActive = true;
    if (action === "exhaust_quota") provider.leadsReceivedThisMonth = provider.monthlyLeadQuota;
    if (action === "expire_subscription") provider.subscriptionStatus = "expired";
    if (action === "restore_subscription") provider.subscriptionStatus = "active";

    await provider.save();

    await recordAuditLog({
      actorType: "admin",
      actorId: admin.sub,
      actorEmail: admin.email,
      action: `test_tool.provider_${action}`,
      entityType: "Provider",
      entityId: String(provider._id),
      details: { providerCode: provider.providerCode, action },
    });

    return okResponse({ provider }, { message: `Provider ${provider.providerCode} updated (${action}).` });
  } catch (error) {
    return handleApiError(error);
  }
}
