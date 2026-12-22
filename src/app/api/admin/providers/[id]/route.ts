import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { objectIdSchema, updateProviderSchema } from "@/lib/validators";
import {
  deleteOrArchiveProviderAdmin,
  getProviderDetailAdmin,
  updateProviderAdmin,
} from "@/services/provider.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);
    const detail = await getProviderDetailAdmin(validId);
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
    const validated = updateProviderSchema.parse(body);

    const provider = await updateProviderAdmin(validId, validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse({ provider }, { message: "Provider updated successfully." });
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

    const result = await deleteOrArchiveProviderAdmin(validId, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse(result, { message: result.message });
  } catch (error) {
    return handleApiError(error);
  }
}
