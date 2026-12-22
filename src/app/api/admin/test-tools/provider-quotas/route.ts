import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { Provider } from "@/models/Provider";
import { Service } from "@/models/Service";
import { RotationState } from "@/models/RotationState";
import { Lead } from "@/models/Lead";
import { Notification } from "@/models/Notification";
import { Payment } from "@/models/Payment";
import { PaymentEvent } from "@/models/PaymentEvent";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await connectToDatabase();

    const [providers, services, rotationStates, pendingLeads, failedNotifications, pendingPayments, recentPaymentEvents] =
      await Promise.all([
        Provider.find({ isDeleted: false })
          .populate("servicesOffered", "name slug")
          .sort({ providerCode: 1 })
          .lean(),
        Service.find({ isDeleted: false }).sort({ createdAt: 1 }).lean(),
        RotationState.find({})
          .populate("serviceId", "name slug")
          .populate("lastSelectedProviderIds", "providerCode name")
          .lean(),
        Lead.find({ allocationStatus: "Pending Allocation", isArchived: false })
          .populate("serviceId", "name")
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        Notification.find({ deliveryStatus: "failed" })
          .populate("leadId", "leadCode customerName")
          .populate("providerId", "providerCode name")
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        Payment.find({ status: "pending" })
          .populate("providerId", "providerCode name")
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
        PaymentEvent.find({})
          .sort({ createdAt: -1 })
          .limit(20)
          .lean(),
      ]);

    return okResponse({
      providers: providers.map((p) => ({
        ...p,
        remainingQuota: Math.max(0, p.monthlyLeadQuota - p.leadsReceivedThisMonth),
      })),
      services,
      rotationStates,
      pendingLeads,
      failedNotifications,
      pendingPayments,
      recentPaymentEvents,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
