import crypto from "node:crypto";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { createLeadAndDistribute } from "@/services/lead.service";
import { Service } from "@/models/Service";
import { Provider } from "@/models/Provider";
import { LeadAssignment } from "@/models/LeadAssignment";
import { objectIdSchema } from "@/lib/validators";
import { connectToDatabase } from "@/lib/mongodb";

const bulkSchema = z.object({
  serviceId: objectIdSchema.optional(),
  count: z.coerce.number().int().min(1).max(30).default(10),
  includeDuplicates: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    if (process.env.NODE_ENV === "production" && process.env.ENABLE_TEST_TOOLS !== "true") {
      throw new AppError("Testing tools are disabled in this environment.", 403, "TEST_TOOLS_DISABLED");
    }
    await connectToDatabase();

    const body = await request.json();
    const { serviceId, count, includeDuplicates } = bulkSchema.parse(body);

    const targetService = serviceId
      ? await Service.findOne({ _id: serviceId, status: "active", isDeleted: false }).lean()
      : await Service.findOne({ status: "active", isDeleted: false }).sort({ createdAt: 1 }).lean();

    if (!targetService) {
      throw new AppError("Active service not found.", 404, "SERVICE_NOT_FOUND");
    }

    const cities = ["New York", "Chicago", "Austin", "Seattle", "Boston", "Denver"];
    const baseNum = crypto.randomInt(7100000000, 8999999999);
    const actor = { id: admin.sub, email: admin.email };

    const jobs = Array.from({ length: count }, (_, idx) => {
      const mobile = includeDuplicates && idx > 0 && idx % 5 === 0
        ? String(baseNum)
        : String(baseNum + idx);
      return createLeadAndDistribute({
        customerName: `Concurrent Burst Customer #${idx + 1}`,
        mobileNumber: mobile,
        city: cities[idx % cities.length],
        serviceId: String(targetService._id),
        description: `Simultaneous concurrency stress-test enquiry #${idx + 1} for ${targetService.name}.`,
        source: "test_tool",
        autoAllocate: true,
        actor,
      });
    });

    const settled = await Promise.allSettled(jobs);

    const results = settled.map((res, idx) => {
      if (res.status === "fulfilled") {
        return {
          index: idx + 1,
          ok: true,
          leadId: String(res.value.lead._id),
          leadCode: res.value.lead.leadCode,
          status: res.value.allocation?.status ?? res.value.lead.allocationStatus,
          assignedProviders: res.value.allocation?.assignedProviderCodes ?? [],
          pendingReason: res.value.allocation?.pendingReason ?? null,
        };
      }
      const errMsg = res.reason instanceof Error ? res.reason.message : "Unknown error";
      const errCode =
        res.reason && typeof res.reason === "object" && "code" in res.reason
          ? String((res.reason as { code: unknown }).code)
          : "ERROR";
      return {
        index: idx + 1,
        ok: false,
        code: errCode,
        error: errMsg,
      };
    });

    const allocatedLeads = results.filter((r) => r.ok && r.status === "Allocated");
    const pendingLeads = results.filter((r) => r.ok && r.status === "Pending Allocation");
    const duplicateRejected = results.filter((r) => !r.ok && r.code === "DUPLICATE_LEAD");
    const failedOther = results.filter((r) => !r.ok && r.code !== "DUPLICATE_LEAD");

    // Verify invariants directly from MongoDB
    const [providers, createdLeadIds] = await Promise.all([
      Provider.find({ isDeleted: false })
        .select("providerCode name leadsReceivedThisMonth monthlyLeadQuota isActive subscriptionStatus")
        .sort({ providerCode: 1 })
        .lean(),
      Promise.resolve(allocatedLeads.map((l) => l.leadId).filter(Boolean)),
    ]);

    const quotaOverflowViolations = providers.filter(
      (p) => p.leadsReceivedThisMonth > p.monthlyLeadQuota
    );

    const activeAssignmentsForCreated = await LeadAssignment.aggregate([
      {
        $match: {
          status: "active",
          leadId: {
            $in: createdLeadIds
              .filter((id): id is string => Boolean(id))
              .map((id) => new mongoose.Types.ObjectId(id)),
          },
        },
      },
      { $group: { _id: "$leadId", count: { $sum: 1 } } },
    ]);

    const invalidAssignmentCounts = activeAssignmentsForCreated.filter((a) => a.count !== 3);

    return okResponse({
      serviceName: targetService.name,
      requestedCount: count,
      summary: {
        succeededRequests: results.filter((r) => r.ok).length,
        allocatedCount: allocatedLeads.length,
        pendingCount: pendingLeads.length,
        duplicateRejectedCount: duplicateRejected.length,
        failedCount: failedOther.length,
      },
      invariants: {
        noQuotaExceeded: quotaOverflowViolations.length === 0,
        everyAllocatedHas3Providers: invalidAssignmentCounts.length === 0,
        maxQuotaObserved: Math.max(0, ...providers.map((p) => p.leadsReceivedThisMonth)),
      },
      results,
      providers,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
