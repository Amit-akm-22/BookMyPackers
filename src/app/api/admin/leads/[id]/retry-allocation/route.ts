import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { objectIdSchema } from "@/lib/validators";
import { retryLeadAllocation } from "@/services/allocation.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);

    const allocation = await retryLeadAllocation(validId, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse(
      { allocation },
      {
        message:
          allocation.status === "Allocated"
            ? "Lead allocation retry succeeded."
            : `Allocation still pending: ${allocation.pendingReason}`,
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
