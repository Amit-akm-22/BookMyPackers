import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { objectIdSchema, updateServiceSchema } from "@/lib/validators";
import {
  deleteOrArchiveServiceAdmin,
  getServiceDetailAdmin,
  updateServiceAdmin,
} from "@/services/service.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);
    const detail = await getServiceDetailAdmin(validId);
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
    const validated = updateServiceSchema.parse(body);

    const service = await updateServiceAdmin(validId, validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse({ service }, { message: "Service updated successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);

    const result = await deleteOrArchiveServiceAdmin(validId, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse(result, { message: result.message });
  } catch (error) {
    return handleApiError(error);
  }
}
