import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { manualAllocateLeadSchema, objectIdSchema } from "@/lib/validators";
import { manualAssignLead } from "@/services/allocation.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);
    const body = await request.json();
    const validated = manualAllocateLeadSchema.parse(body);

    const allocation = await manualAssignLead({
      leadId: validId,
      providerIds: validated.providerIds,
      reason: validated.reason,
      actor: { id: admin.sub, email: admin.email },
    });

    return okResponse({ allocation }, { message: "Providers assigned successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
