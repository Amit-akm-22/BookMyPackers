import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { LeadAssignment } from "@/models/LeadAssignment";
import { RotationState } from "@/models/RotationState";
import { Lead } from "@/models/Lead";
import { AllocationRule } from "@/models/AllocationRule";
import { safeParseInt } from "@/lib/utils";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/constants";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await connectToDatabase();

    const sp = request.nextUrl.searchParams;
    const page = safeParseInt(sp.get("page"), 1);
    const limit = Math.min(MAX_PAGE_SIZE, safeParseInt(sp.get("limit"), DEFAULT_PAGE_SIZE));
    const status = sp.get("status") || "all";
    const serviceId = sp.get("serviceId") || "all";

    const filter: Record<string, unknown> = {};
    if (status !== "all") filter.status = status;
    if (serviceId !== "all") filter.serviceId = serviceId;

    const skip = (page - 1) * limit;
    const [assignments, total, rotationStates, rules, pendingLeads, distribution] =
      await Promise.all([
        LeadAssignment.find(filter)
          .populate("leadId", "leadCode customerName city allocationStatus createdAt")
          .populate("providerId", "providerCode name businessName")
          .populate("serviceId", "name slug")
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        LeadAssignment.countDocuments(filter),
        RotationState.find({})
          .populate("serviceId", "name slug")
          .populate("lastSelectedProviderIds", "providerCode name")
          .lean(),
        AllocationRule.find({})
          .populate("serviceId", "name slug")
          .populate("mandatoryProviderIds", "providerCode name isActive monthlyLeadQuota leadsReceivedThisMonth")
          .populate("rotatingProviderIds", "providerCode name isActive monthlyLeadQuota leadsReceivedThisMonth")
          .lean(),
        Lead.find({ allocationStatus: "Pending Allocation", isArchived: false })
          .populate("serviceId", "name slug")
          .sort({ createdAt: -1 })
          .limit(25)
          .lean(),
        LeadAssignment.aggregate([
          { $match: { status: "active" } },
          {
            $group: {
              _id: "$providerId",
              totalAssigned: { $sum: 1 },
              mandatoryCount: {
                $sum: { $cond: [{ $eq: ["$assignmentType", "mandatory"] }, 1, 0] },
              },
              rotatingCount: {
                $sum: { $cond: [{ $eq: ["$assignmentType", "rotating"] }, 1, 0] },
              },
              manualCount: {
                $sum: { $cond: [{ $eq: ["$assignmentType", "manual"] }, 1, 0] },
              },
            },
          },
          {
            $lookup: {
              from: "providers",
              localField: "_id",
              foreignField: "_id",
              as: "provider",
            },
          },
          { $unwind: "$provider" },
          {
            $project: {
              providerId: "$_id",
              providerCode: "$provider.providerCode",
              providerName: "$provider.name",
              monthlyLeadQuota: "$provider.monthlyLeadQuota",
              leadsReceivedThisMonth: "$provider.leadsReceivedThisMonth",
              totalAssigned: 1,
              mandatoryCount: 1,
              rotatingCount: 1,
              manualCount: 1,
            },
          },
          { $sort: { providerCode: 1 } },
        ]),
      ]);

    return okResponse(
      {
        assignments,
        rotationStates,
        rules,
        pendingLeads,
        distribution,
      },
      {
        meta: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
