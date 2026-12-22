import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { Payment } from "@/models/Payment";
import { processPaymentWebhook, signWebhookPayload } from "@/services/payment.service";
import { connectToDatabase } from "@/lib/mongodb";
import { getClientIp } from "@/lib/rate-limit";

const simWebhookSchema = z.object({
  paymentReference: z.string().trim().min(3),
  scenario: z.enum(["success", "failed", "duplicate", "invalid_signature"]),
  eventId: z.string().trim().optional(),
  amount: z.coerce.number().optional(),
});

export async function POST(request: NextRequest) {
  try {
    await requireAdmin(request);
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_TOOLS !== "true") {
      throw new AppError("Testing tools are disabled in this environment.", 403, "TEST_TOOLS_DISABLED");
    }
    await connectToDatabase();

    const body = await request.json();
    const input = simWebhookSchema.parse(body);

    const payment = await Payment.findOne({ paymentReference: input.paymentReference }).lean();
    if (!payment) {
      throw new AppError(`Payment ${input.paymentReference} not found.`, 404, "PAYMENT_NOT_FOUND");
    }

    const ipAddress = getClientIp(request.headers);

    if (input.scenario === "duplicate") {
      const eventId = input.eventId || `evt_dup_${crypto.randomBytes(4).toString("hex")}`;
      const payload = {
        eventId,
        eventType: "payment.succeeded" as const,
        paymentReference: payment.paymentReference,
        amount: input.amount ?? payment.amount,
        currency: payment.currency,
        timestamp: Date.now(),
      };
      const rawBody = JSON.stringify(payload);
      const signature = signWebhookPayload(rawBody);

      const firstAttempt = await processPaymentWebhook({
        rawBody,
        signatureHeader: signature,
        ipAddress,
      });
      const secondAttempt = await processPaymentWebhook({
        rawBody,
        signatureHeader: signature,
        ipAddress,
      });

      return okResponse({
        scenario: input.scenario,
        eventId,
        firstAttempt,
        secondAttempt,
      });
    }

    const eventId = input.eventId || `evt_sim_${crypto.randomBytes(5).toString("hex")}`;
    const payload = {
      eventId,
      eventType: input.scenario === "failed" ? ("payment.failed" as const) : ("payment.succeeded" as const),
      paymentReference: payment.paymentReference,
      amount: input.amount ?? payment.amount,
      currency: payment.currency,
      ...(input.scenario === "failed" ? { failureReason: "Simulated card decline (test mode)" } : {}),
      timestamp: Date.now(),
    };

    const rawBody = JSON.stringify(payload);
    const signature =
      input.scenario === "invalid_signature"
        ? "sha256=000000000000000000000000000000000000000000000000000000000000dead"
        : signWebhookPayload(rawBody);

    const outcome = await processPaymentWebhook({
      rawBody,
      signatureHeader: signature,
      ipAddress,
    });

    return okResponse({
      scenario: input.scenario,
      eventId,
      signatureUsed: input.scenario === "invalid_signature" ? "INVALID_TAMPERED_HMAC" : "VALID_HMAC_SHA256",
      outcome,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
