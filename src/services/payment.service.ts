import crypto from "node:crypto";
import { Provider } from "@/models/Provider";
import { Subscription } from "@/models/Subscription";
import { Payment } from "@/models/Payment";
import { PaymentEvent } from "@/models/PaymentEvent";
import { connectToDatabase, runInTransaction } from "@/lib/mongodb";
import { generateReferenceCode, getCurrentBillingPeriodKey } from "@/lib/utils";
import { webhookPaymentSchema } from "@/lib/validators";
import { emitAdminRealtimeEvent } from "@/lib/socket";
import {
  DEFAULT_MONTHLY_QUOTA,
  DEFAULT_SUBSCRIPTION_CURRENCY,
  DEFAULT_SUBSCRIPTION_DAYS,
  DEFAULT_SUBSCRIPTION_PRICE,
  SOCKET_EVENTS,
} from "@/constants";
import { AppError } from "@/middleware/error.middleware";
import { recordAuditLog } from "./audit.service";

export function getWebhookSecret(): string {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "PAYMENT_WEBHOOK_SECRET must be set (at least 16 characters) in environment variables."
    );
  }
  return secret;
}

export function signWebhookPayload(rawBody: string, secret = getWebhookSecret()): string {
  const digest = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return `sha256=${digest}`;
}

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret = getWebhookSecret()
): boolean {
  if (!signatureHeader) return false;
  const provided = signatureHeader.trim().replace(/^sha256=/i, "");
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

export async function initiateSubscriptionPayment(
  input: {
    providerId: string;
    planName?: string;
    amount?: number;
    currency?: string;
    quotaLimit?: number;
  },
  actor: { id: string; email: string }
) {
  await connectToDatabase();

  const provider = await Provider.findOne({ _id: input.providerId, isDeleted: false });
  if (!provider) {
    throw new AppError("Provider not found", 404, "PROVIDER_NOT_FOUND");
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + DEFAULT_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);
  const amount = input.amount ?? DEFAULT_SUBSCRIPTION_PRICE;
  const currency = (input.currency ?? DEFAULT_SUBSCRIPTION_CURRENCY).toUpperCase();
  const quotaLimit = input.quotaLimit ?? DEFAULT_MONTHLY_QUOTA;
  const planName = input.planName ?? `Monthly Pro - ${quotaLimit} Leads`;
  const billingPeriodKey = getCurrentBillingPeriodKey(now);
  const paymentReference = generateReferenceCode("PAY");

  const result = await runInTransaction(async (session) => {
    const [subscription] = await Subscription.create(
      [
        {
          providerId: provider._id,
          planName,
          amount,
          currency,
          quotaLimit,
          billingPeriodKey,
          status: "pending",
          startsAt: now,
          expiresAt,
        },
      ],
      session ? { session } : undefined
    );

    const [payment] = await Payment.create(
      [
        {
          providerId: provider._id,
          subscriptionId: subscription._id,
          paymentReference,
          amount,
          currency,
          status: "pending",
          gateway: "prowider_sim_gateway",
          metadata: {
            providerCode: provider.providerCode,
            planName,
            quotaLimit,
            initiatedBy: actor.email,
          },
        },
      ],
      session ? { session } : undefined
    );

    subscription.lastPaymentId = payment._id as typeof subscription.lastPaymentId;
    await subscription.save(session ? { session } : undefined);

    await recordAuditLog(
      {
        actorType: "admin",
        actorId: actor.id,
        actorEmail: actor.email,
        action: "subscription.initiate",
        entityType: "Subscription",
        entityId: String(subscription._id),
        details: {
          providerId: String(provider._id),
          providerCode: provider.providerCode,
          paymentReference,
          amount,
          currency,
        },
      },
      session
    );

    return { subscription, payment };
  });

  emitAdminRealtimeEvent(SOCKET_EVENTS.SUBSCRIPTION_UPDATED, {
    subscriptionId: String(result.subscription._id),
    providerId: String(provider._id),
    status: "pending",
  });

  return result;
}

export async function processPaymentWebhook(params: {
  rawBody: string;
  signatureHeader: string | null;
  ipAddress?: string | null;
}): Promise<{
  statusCode: number;
  body: Record<string, unknown>;
}> {
  await connectToDatabase();

  let parsedRaw: Record<string, unknown>;
  try {
    parsedRaw = JSON.parse(params.rawBody);
  } catch {
    return {
      statusCode: 400,
      body: {
        success: false,
        error: { code: "INVALID_JSON", message: "Webhook payload must be valid JSON." },
      },
    };
  }

  // 1. Verify HMAC-SHA256 signature with timing-safe comparison BEFORE processing
  const sigValid = verifyWebhookSignature(params.rawBody, params.signatureHeader);
  if (!sigValid) {
    const fallbackEventId =
      typeof parsedRaw.eventId === "string" && parsedRaw.eventId.trim()
        ? `invsig-${parsedRaw.eventId}-${Date.now()}`
        : generateReferenceCode("BADSIG");

    await PaymentEvent.create({
      eventId: fallbackEventId,
      paymentReference:
        typeof parsedRaw.paymentReference === "string" ? parsedRaw.paymentReference : "unknown",
      eventType: "webhook.invalid_signature",
      signatureValid: false,
      processingStatus: "rejected_invalid_signature",
      payload: parsedRaw,
      errorMessage: "HMAC signature verification failed.",
      processedAt: new Date(),
    });

    await recordAuditLog({
      actorType: "webhook",
      action: "payment.webhook_invalid_signature",
      entityType: "PaymentEvent",
      entityId: fallbackEventId,
      details: {
        paymentReference: parsedRaw.paymentReference ?? null,
      },
      ipAddress: params.ipAddress ?? null,
    });

    return {
      statusCode: 401,
      body: {
        success: false,
        error: {
          code: "INVALID_SIGNATURE",
          message: "Webhook signature verification failed.",
        },
      },
    };
  }

  // 2. Validate payload structure
  const validated = webhookPaymentSchema.safeParse(parsedRaw);
  if (!validated.success) {
    return {
      statusCode: 422,
      body: {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid webhook payload fields.",
          details: validated.error.flatten(),
        },
      },
    };
  }

  const payload = validated.data;
  const now = new Date();

  const txOutcome = await runInTransaction(async (session) => {
    // 3. Duplicate eventId idempotency check
    const existingEvent = await PaymentEvent.findOne({ eventId: payload.eventId }).session(
      session ?? null
    );
    if (existingEvent) {
      await recordAuditLog(
        {
          actorType: "webhook",
          action: "payment.webhook_duplicate_rejected",
          entityType: "PaymentEvent",
          entityId: String(existingEvent._id),
          details: {
            eventId: payload.eventId,
            paymentReference: payload.paymentReference,
          },
          ipAddress: params.ipAddress ?? null,
        },
        session
      );

      return {
        statusCode: 409,
        duplicate: true,
        eventOutcome: "duplicate" as const,
        body: {
          success: false,
          duplicate: true,
          error: {
            code: "DUPLICATE_WEBHOOK",
            message: `Webhook event "${payload.eventId}" has already been processed; quota was not reset again.`,
          },
        },
      };
    }

    // 4. Find pending payment record
    const payment = await Payment.findOne({
      paymentReference: payload.paymentReference,
    }).session(session ?? null);

    if (!payment) {
      await PaymentEvent.create(
        [
          {
            eventId: payload.eventId,
            paymentReference: payload.paymentReference,
            eventType: "webhook.unknown_reference",
            signatureValid: true,
            processingStatus: "rejected_validation",
            payload: parsedRaw,
            errorMessage: "Payment reference not found.",
            processedAt: now,
          },
        ],
        session ? { session } : undefined
      );

      return {
        statusCode: 404,
        duplicate: false,
        eventOutcome: "rejected" as const,
        body: {
          success: false,
          error: {
            code: "PAYMENT_NOT_FOUND",
            message: `No payment record found for reference ${payload.paymentReference}.`,
          },
        },
      };
    }

    // 5. Guard against re-processing an already succeeded payment via a new eventId
    if (payment.status === "succeeded") {
      await PaymentEvent.create(
        [
          {
            eventId: payload.eventId,
            paymentReference: payload.paymentReference,
            paymentId: payment._id,
            providerId: payment.providerId,
            eventType: "webhook.duplicate",
            signatureValid: true,
            processingStatus: "rejected_duplicate",
            payload: parsedRaw,
            errorMessage: "Payment has already succeeded; duplicate settlement blocked.",
            processedAt: now,
          },
        ],
        session ? { session } : undefined
      );

      return {
        statusCode: 409,
        duplicate: true,
        eventOutcome: "duplicate" as const,
        body: {
          success: false,
          duplicate: true,
          error: {
            code: "PAYMENT_ALREADY_PROCESSED",
            message: `Payment ${payload.paymentReference} was already settled; quota was not reset again.`,
          },
        },
      };
    }

    // 6. Verify amount and currency match
    if (
      Math.abs(payment.amount - payload.amount) > 0.001 ||
      payment.currency !== payload.currency
    ) {
      await PaymentEvent.create(
        [
          {
            eventId: payload.eventId,
            paymentReference: payload.paymentReference,
            paymentId: payment._id,
            providerId: payment.providerId,
            eventType: "webhook.amount_mismatch",
            signatureValid: true,
            processingStatus: "rejected_validation",
            payload: parsedRaw,
            errorMessage: `Amount/currency mismatch. Expected ${payment.amount} ${payment.currency}, received ${payload.amount} ${payload.currency}.`,
            processedAt: now,
          },
        ],
        session ? { session } : undefined
      );

      return {
        statusCode: 422,
        duplicate: false,
        eventOutcome: "rejected" as const,
        body: {
          success: false,
          error: {
            code: "AMOUNT_MISMATCH",
            message: "Webhook payment amount or currency does not match pending payment record.",
          },
        },
      };
    }

    const subscription = await Subscription.findById(payment.subscriptionId).session(
      session ?? null
    );
    if (!subscription) {
      throw new AppError("Associated subscription not found", 404, "SUBSCRIPTION_NOT_FOUND");
    }

    if (payload.eventType === "payment.succeeded") {
      const expiresAt = new Date(now.getTime() + DEFAULT_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);
      const billingPeriodKey = getCurrentBillingPeriodKey(now);

      payment.status = "succeeded";
      payment.paidAt = now;
      payment.failureReason = null;
      await payment.save(session ? { session } : undefined);

      subscription.status = "active";
      subscription.activatedAt = now;
      subscription.startsAt = now;
      subscription.expiresAt = expiresAt;
      subscription.billingPeriodKey = billingPeriodKey;
      await subscription.save(session ? { session } : undefined);

      // Expire any older active subscriptions for the same provider
      await Subscription.updateMany(
        {
          providerId: payment.providerId,
          _id: { $ne: subscription._id },
          status: "active",
        },
        { $set: { status: "expired" } },
        session ? { session } : undefined
      );

      // Activate provider subscription & reset monthly quota to subscription quotaLimit
      const updatedProvider = await Provider.findOneAndUpdate(
        { _id: payment.providerId },
        {
          $set: {
            subscriptionStatus: "active",
            activeSubscriptionId: subscription._id,
            subscriptionExpiresAt: expiresAt,
            monthlyLeadQuota: subscription.quotaLimit,
            leadsReceivedThisMonth: 0,
            billingPeriodKey,
          },
        },
        { new: true, session: session ?? undefined }
      );

      await PaymentEvent.create(
        [
          {
            eventId: payload.eventId,
            paymentReference: payload.paymentReference,
            paymentId: payment._id,
            providerId: payment.providerId,
            eventType: "payment.succeeded",
            signatureValid: true,
            processingStatus: "processed",
            payload: parsedRaw,
            processedAt: now,
          },
        ],
        session ? { session } : undefined
      );

      await recordAuditLog(
        {
          actorType: "webhook",
          action: "payment.webhook_succeeded",
          entityType: "Payment",
          entityId: String(payment._id),
          details: {
            eventId: payload.eventId,
            paymentReference: payment.paymentReference,
            providerCode: updatedProvider?.providerCode,
            quotaResetTo: subscription.quotaLimit,
          },
          ipAddress: params.ipAddress ?? null,
        },
        session
      );

      return {
        statusCode: 200,
        duplicate: false,
        eventOutcome: "succeeded" as const,
        provider: updatedProvider,
        payment,
        subscription,
        body: {
          success: true,
          data: {
            eventId: payload.eventId,
            paymentReference: payment.paymentReference,
            paymentStatus: "succeeded",
            subscriptionStatus: "active",
            providerCode: updatedProvider?.providerCode,
            monthlyLeadQuota: updatedProvider?.monthlyLeadQuota,
            leadsReceivedThisMonth: updatedProvider?.leadsReceivedThisMonth,
          },
        },
      };
    } else {
      // payment.failed
      payment.status = "failed";
      payment.failureReason = payload.failureReason || "Simulated payment failure";
      await payment.save(session ? { session } : undefined);

      subscription.status = "failed";
      await subscription.save(session ? { session } : undefined);

      await PaymentEvent.create(
        [
          {
            eventId: payload.eventId,
            paymentReference: payload.paymentReference,
            paymentId: payment._id,
            providerId: payment.providerId,
            eventType: "payment.failed",
            signatureValid: true,
            processingStatus: "processed",
            payload: parsedRaw,
            errorMessage: payment.failureReason,
            processedAt: now,
          },
        ],
        session ? { session } : undefined
      );

      await recordAuditLog(
        {
          actorType: "webhook",
          action: "payment.webhook_failed",
          entityType: "Payment",
          entityId: String(payment._id),
          details: {
            eventId: payload.eventId,
            paymentReference: payment.paymentReference,
            failureReason: payment.failureReason,
          },
          ipAddress: params.ipAddress ?? null,
        },
        session
      );

      return {
        statusCode: 200,
        duplicate: false,
        eventOutcome: "failed" as const,
        payment,
        subscription,
        body: {
          success: true,
          data: {
            eventId: payload.eventId,
            paymentReference: payment.paymentReference,
            paymentStatus: "failed",
            subscriptionStatus: "failed",
            failureReason: payment.failureReason,
          },
        },
      };
    }
  });

  // Emit real-time updates after transaction commit
  if (txOutcome.eventOutcome === "succeeded" && "provider" in txOutcome && txOutcome.provider) {
    emitAdminRealtimeEvent(SOCKET_EVENTS.PAYMENT_SUCCESSFUL, {
      paymentReference: payload.paymentReference,
      providerId: String(txOutcome.provider._id),
      providerCode: txOutcome.provider.providerCode,
      amount: payload.amount,
      currency: payload.currency,
    });
    emitAdminRealtimeEvent(SOCKET_EVENTS.SUBSCRIPTION_UPDATED, {
      providerId: String(txOutcome.provider._id),
      status: "active",
    });
    emitAdminRealtimeEvent(SOCKET_EVENTS.PROVIDER_QUOTA_UPDATED, {
      providerId: String(txOutcome.provider._id),
      providerCode: txOutcome.provider.providerCode,
      leadsReceivedThisMonth: txOutcome.provider.leadsReceivedThisMonth,
      monthlyLeadQuota: txOutcome.provider.monthlyLeadQuota,
      remainingQuota: txOutcome.provider.monthlyLeadQuota - txOutcome.provider.leadsReceivedThisMonth,
    });
  } else if (txOutcome.eventOutcome === "failed") {
    emitAdminRealtimeEvent(SOCKET_EVENTS.PAYMENT_FAILED, {
      paymentReference: payload.paymentReference,
      amount: payload.amount,
      currency: payload.currency,
    });
  }

  return {
    statusCode: txOutcome.statusCode,
    body: txOutcome.body,
  };
}
