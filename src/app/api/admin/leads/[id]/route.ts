import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { objectIdSchema, updateLeadSchema } from "@/lib/validators";
import { getLeadDetailForAdmin, updateLeadForAdmin } from "@/services/lead.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);
    const detail = await getLeadDetailForAdmin(validId);
    return okResponse(detail);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);
    const body = await request.json();
    const validated = updateLeadSchema.parse(body);

    const lead = await updateLeadForAdmin(validId, validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse({ lead }, { message: "Lead updated successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
