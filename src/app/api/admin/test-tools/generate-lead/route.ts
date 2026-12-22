import crypto from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { createLeadAndDistribute } from "@/services/lead.service";
import { Service } from "@/models/Service";
import { Provider } from "@/models/Provider";
import { objectIdSchema } from "@/lib/validators";
import { connectToDatabase } from "@/lib/mongodb";

const generateSingleSchema = z.object({
  serviceId: objectIdSchema.optional(),
  secondServiceId: objectIdSchema.optional(),
  mode: z
    .enum(["single", "duplicate", "different_service_same_mobile", "failed_notification"])
    .default("single"),
  mobileNumber: z.string().trim().optional(),
  customerName: z.string().trim().optional(),
  city: z.string().trim().optional(),
});

function assertTestToolsEnabled() {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_TOOLS !== "true") {
    throw new AppError("Testing tools are disabled in this environment.", 403, "TEST_TOOLS_DISABLED");
  }
}

function randomMobile(): string {
  const num = crypto.randomInt(7000000000, 9999999999);
  return String(num);
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    assertTestToolsEnabled();
    await connectToDatabase();

    const body = await request.json();
    const input = generateSingleSchema.parse(body);

    const activeServices = await Service.find({ status: "active", isDeleted: false })
      .sort({ createdAt: 1 })
      .lean();
    if (activeServices.length === 0) {
      throw new AppError("No active services found to test.", 400, "NO_ACTIVE_SERVICES");
    }

    const primaryServiceId = input.serviceId || String(activeServices[0]._id);
    const mobile = input.mobileNumber || randomMobile();
    const actor = { id: admin.sub, email: admin.email };

    if (input.mode === "duplicate") {
      const first = await createLeadAndDistribute({
        customerName: input.customerName || "Test Customer Primary",
        mobileNumber: mobile,
        city: input.city || "New York",
        serviceId: primaryServiceId,
        description: "Test enquiry #1 before duplicate submission check.",
        source: "test_tool",
        autoAllocate: true,
        actor,
      });

      let duplicateRejected = false;
      let duplicateError: string | null = null;
      try {
        await createLeadAndDistribute({
          customerName: input.customerName || "Test Customer Duplicate",
          mobileNumber: mobile,
          city: input.city || "New York",
          serviceId: primaryServiceId,
          description: "Duplicate test enquiry on same mobile & same service.",
          source: "test_tool",
          autoAllocate: true,
          actor,
        });
      } catch (err) {
        duplicateRejected = true;
        duplicateError = err instanceof Error ? err.message : "Duplicate rejected";
      }

      return okResponse({
        mode: input.mode,
        mobileNumber: mobile,
        firstLead: {
          leadCode: first.lead.leadCode,
          status: first.allocation?.status ?? first.lead.allocationStatus,
          assignedProviders: first.allocation?.assignedProviderCodes ?? [],
        },
        duplicateRejected,
        duplicateError,
      });
    }

    if (input.mode === "different_service_same_mobile") {
      const secondSvc =
        activeServices.find((s) => String(s._id) === input.secondServiceId) ||
        activeServices.find((s) => String(s._id) !== primaryServiceId);
      if (!secondSvc) {
        throw new AppError(
          "At least two active services are required to test same-mobile across services.",
          400,
          "NEED_TWO_SERVICES"
        );
      }

      const first = await createLeadAndDistribute({
        customerName: input.customerName || "Cross-Service Customer",
        mobileNumber: mobile,
        city: input.city || "Chicago",
        serviceId: primaryServiceId,
        description: "Enquiry on first service for cross-service mobile verification.",
        source: "test_tool",
        autoAllocate: true,
        actor,
      });

      const second = await createLeadAndDistribute({
        customerName: input.customerName || "Cross-Service Customer",
        mobileNumber: mobile,
        city: input.city || "Chicago",
        serviceId: String(secondSvc._id),
        description: "Enquiry on second service with identical mobile number.",
        source: "test_tool",
        autoAllocate: true,
        actor,
      });

      return okResponse({
        mode: input.mode,
        mobileNumber: mobile,
        firstLead: {
          leadCode: first.lead.leadCode,
          serviceId: primaryServiceId,
          status: first.allocation?.status,
          assignedProviders: first.allocation?.assignedProviderCodes ?? [],
        },
        secondLead: {
          leadCode: second.lead.leadCode,
          serviceId: String(secondSvc._id),
          status: second.allocation?.status,
          assignedProviders: second.allocation?.assignedProviderCodes ?? [],
        },
      });
    }

    const result = await createLeadAndDistribute({
      customerName: input.customerName || `Test Lead ${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      mobileNumber: mobile,
      city: input.city || "Austin",
      serviceId: primaryServiceId,
      description: "Automated test enquiry generated from Prowider Testing Tools.",
      source: "test_tool",
      autoAllocate: true,
      forceFailNotification: input.mode === "failed_notification",
      actor,
    });

    const quotas = await Provider.find({ isDeleted: false })
      .select("providerCode name leadsReceivedThisMonth monthlyLeadQuota isActive subscriptionStatus")
      .sort({ providerCode: 1 })
      .lean();

    return okResponse({
      mode: input.mode,
      lead: {
        id: String(result.lead._id),
        leadCode: result.lead.leadCode,
        allocationStatus: result.allocation?.status ?? result.lead.allocationStatus,
        assignedProviders: result.allocation?.assignedProviderCodes ?? [],
        pendingReason: result.allocation?.pendingReason ?? null,
      },
      quotas,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
