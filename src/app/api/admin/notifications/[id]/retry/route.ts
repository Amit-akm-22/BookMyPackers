import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { objectIdSchema } from "@/lib/validators";
import { retryNotificationById } from "@/services/notification.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin(request);
    const { id } = await context.params;
    const validId = objectIdSchema.parse(id);

    const notification = await retryNotificationById(validId, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse(
      { notification },
      {
        message:
          notification.deliveryStatus === "sent"
            ? "Notification delivered successfully on retry."
            : `Retry failed: ${notification.lastError}`,
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
