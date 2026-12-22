import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { subscribeSchema } from "@/lib/validators";
import { initiateSubscriptionPayment } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_TOOLS !== "true") {
      throw new AppError("Testing tools are disabled in this environment.", 403, "TEST_TOOLS_DISABLED");
    }

    const body = await request.json();
    const validated = subscribeSchema.parse(body);

    const { subscription, payment } = await initiateSubscriptionPayment(validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse(
      { subscription, payment },
      { status: 201, message: "Pending subscription payment created for webhook testing." }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
