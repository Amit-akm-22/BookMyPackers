import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearTestDatabase,
  startTestReplicaSet,
  type TestReplicaContext,
} from "./helpers/mongo-replica-harness";
import { seedDatabase } from "@/services/seed.service";
import {
  initiateSubscriptionPayment,
  processPaymentWebhook,
  signWebhookPayload,
} from "@/services/payment.service";
import { Provider } from "@/models/Provider";
import { Payment } from "@/models/Payment";
import { Subscription } from "@/models/Subscription";
import { PaymentEvent } from "@/models/PaymentEvent";

describe("Subscription & Payment Webhook HMAC Security", () => {
  let ctx: TestReplicaContext;

  beforeAll(async () => {
    ctx = await startTestReplicaSet("payment");
  });

  afterAll(async () => {
    await ctx.stop();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    await seedDatabase();
  });

  it("rejects invalid HMAC signatures and keeps subscription pending", async () => {
    const p1 = await Provider.findOne({ providerCode: "P1" });
    expect(p1).not.toBeNull();
    p1!.leadsReceivedThisMonth = 10;
    p1!.subscriptionStatus = "expired";
    await p1!.save();

    const { payment, subscription } = await initiateSubscriptionPayment(
      { providerId: String(p1!._id) },
      { id: "admin-1", email: "admin@prowider-test.io" }
    );

    const payload = JSON.stringify({
      eventId: "evt_invalid_sig_001",
      eventType: "payment.succeeded",
      paymentReference: payment.paymentReference,
      amount: payment.amount,
      currency: payment.currency,
    });

    const outcome = await processPaymentWebhook({
      rawBody: payload,
      signatureHeader: "sha256=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef",
    });

    expect(outcome.statusCode).toBe(401);

    const p1After = await Provider.findById(p1!._id).lean();
    const subAfter = await Subscription.findById(subscription._id).lean();
    const payAfter = await Payment.findById(payment._id).lean();
    const badEvent = await PaymentEvent.findOne({ processingStatus: "rejected_invalid_signature" }).lean();

    expect(p1After?.leadsReceivedThisMonth).toBe(10);
    expect(p1After?.subscriptionStatus).toBe("expired");
    expect(subAfter?.status).toBe("pending");
    expect(payAfter?.status).toBe("pending");
    expect(badEvent).not.toBeNull();
  });

  it("handles payment.failed webhooks cleanly without activating subscription", async () => {
    const p2 = await Provider.findOne({ providerCode: "P2" });
    p2!.subscriptionStatus = "pending";
    p2!.leadsReceivedThisMonth = 7;
    await p2!.save();

    const { payment, subscription } = await initiateSubscriptionPayment(
      { providerId: String(p2!._id) },
      { id: "admin-1", email: "admin@prowider-test.io" }
    );

    const rawBody = JSON.stringify({
      eventId: "evt_failed_001",
      eventType: "payment.failed",
      paymentReference: payment.paymentReference,
      amount: payment.amount,
      currency: payment.currency,
      failureReason: "Insufficient funds",
    });
    const sig = signWebhookPayload(rawBody);

    const outcome = await processPaymentWebhook({
      rawBody,
      signatureHeader: sig,
    });

    expect(outcome.statusCode).toBe(200);
    const payAfter = await Payment.findById(payment._id).lean();
    const subAfter = await Subscription.findById(subscription._id).lean();
    const p2After = await Provider.findById(p2!._id).lean();

    expect(payAfter?.status).toBe("failed");
    expect(subAfter?.status).toBe("failed");
    expect(p2After?.subscriptionStatus).toBe("pending");
    expect(p2After?.leadsReceivedThisMonth).toBe(7);
  });

  it("activates subscription, resets quota once, and rejects duplicate webhooks", async () => {
    const p1 = await Provider.findOne({ providerCode: "P1" });
    p1!.leadsReceivedThisMonth = 10;
    p1!.subscriptionStatus = "expired";
    await p1!.save();

    const { payment, subscription } = await initiateSubscriptionPayment(
      { providerId: String(p1!._id), amount: 99, currency: "USD", quotaLimit: 10 },
      { id: "admin-1", email: "admin@prowider-test.io" }
    );

    const rawBody = JSON.stringify({
      eventId: "evt_success_001",
      eventType: "payment.succeeded",
      paymentReference: payment.paymentReference,
      amount: 99,
      currency: "USD",
    });
    const sig = signWebhookPayload(rawBody);

    // 1. Valid webhook succeeds & resets quota from 10 -> 0
    const first = await processPaymentWebhook({ rawBody, signatureHeader: sig });
    expect(first.statusCode).toBe(200);

    const p1AfterFirst = await Provider.findById(p1!._id).lean();
    const subAfterFirst = await Subscription.findById(subscription._id).lean();
    expect(p1AfterFirst?.subscriptionStatus).toBe("active");
    expect(p1AfterFirst?.leadsReceivedThisMonth).toBe(0);
    expect(p1AfterFirst?.monthlyLeadQuota).toBe(10);
    expect(subAfterFirst?.status).toBe("active");

    // Simulate provider receiving 3 leads after renewal
    await Provider.updateOne({ _id: p1!._id }, { $set: { leadsReceivedThisMonth: 3 } });

    // 2. Exact same eventId replayed -> must reject 409 & NOT reset quota back to 0!
    const dupSameEvent = await processPaymentWebhook({ rawBody, signatureHeader: sig });
    expect(dupSameEvent.statusCode).toBe(409);

    const p1AfterDup = await Provider.findById(p1!._id).lean();
    expect(p1AfterDup?.leadsReceivedThisMonth).toBe(3);

    // 3. Different eventId for already succeeded paymentReference -> must reject 409!
    const secondEventBody = JSON.stringify({
      eventId: "evt_success_002",
      eventType: "payment.succeeded",
      paymentReference: payment.paymentReference,
      amount: 99,
      currency: "USD",
    });
    const secondOutcome = await processPaymentWebhook({
      rawBody: secondEventBody,
      signatureHeader: signWebhookPayload(secondEventBody),
    });
    expect(secondOutcome.statusCode).toBe(409);

    const p1AfterSecondDup = await Provider.findById(p1!._id).lean();
    expect(p1AfterSecondDup?.leadsReceivedThisMonth).toBe(3);
  });
});
