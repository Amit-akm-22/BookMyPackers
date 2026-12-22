import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { subscribeSchema } from "@/lib/validators";
import { initiateSubscriptionPayment } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    const body = await request.json();
    const validated = subscribeSchema.parse(body);

    const { subscription, payment } = await initiateSubscriptionPayment(validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse(
      {
        subscription,
        payment,
      },
      {
        status: 201,
        message:
          "Pending subscription and payment record created. Awaiting signed payment gateway webhook confirmation.",
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
