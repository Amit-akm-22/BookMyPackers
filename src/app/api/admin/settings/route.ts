import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { SystemSetting } from "@/models/SystemSetting";
import { AllocationRule } from "@/models/AllocationRule";
import { Service } from "@/models/Service";
import { Provider } from "@/models/Provider";
import { updateSettingsSchema } from "@/lib/validators";
import { recordAuditLog } from "@/services/audit.service";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await connectToDatabase();

    const [general, rules, services, providers] = await Promise.all([
      SystemSetting.findOne({ key: "global" }).lean(),
      AllocationRule.find({})
        .populate("serviceId", "name slug status")
        .populate("mandatoryProviderIds", "providerCode name isActive")
        .populate("rotatingProviderIds", "providerCode name isActive")
        .lean(),
      Service.find({ isDeleted: false }).select("name slug status").sort({ createdAt: 1 }).lean(),
      Provider.find({ isDeleted: false })
        .select("providerCode name isActive servicesOffered subscriptionStatus monthlyLeadQuota leadsReceivedThisMonth")
        .sort({ providerCode: 1 })
        .lean(),
    ]);

    return okResponse({ general, rules, services, providers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    await connectToDatabase();

    const body = await request.json();
    const validated = updateSettingsSchema.parse(body);

    if (validated.general) {
      await SystemSetting.findOneAndUpdate(
        { key: "global" },
        { $set: validated.general },
        { upsert: true, new: true }
      );
      await recordAuditLog({
        actorType: "admin",
        actorId: admin.sub,
        actorEmail: admin.email,
        action: "settings.general_update",
        entityType: "Settings",
        entityId: "global",
        details: validated.general,
      });
    }

    if (validated.allocationRule) {
      const { serviceId, mandatoryProviderIds, rotatingProviderIds } = validated.allocationRule;
      if (mandatoryProviderIds.length > 3) {
        throw new AppError(
          "A service cannot have more than 3 mandatory providers.",
          422,
          "TOO_MANY_MANDATORY"
        );
      }

      const overlap = mandatoryProviderIds.filter((id) => rotatingProviderIds.includes(id));
      if (overlap.length > 0) {
        throw new AppError(
          "A provider cannot be both mandatory and rotating in the same service rule.",
          422,
          "RULE_OVERLAP"
        );
      }

      await AllocationRule.findOneAndUpdate(
        { serviceId },
        {
          $set: {
            ...(validated.allocationRule.strategyKey
              ? { strategyKey: validated.allocationRule.strategyKey }
              : {}),
            mandatoryProviderIds,
            rotatingProviderIds,
            ...(validated.allocationRule.allowDynamicRotatingPool !== undefined
              ? { allowDynamicRotatingPool: validated.allocationRule.allowDynamicRotatingPool }
              : {}),
            ...(validated.allocationRule.isActive !== undefined
              ? { isActive: validated.allocationRule.isActive }
              : {}),
          },
        },
        { upsert: true, new: true }
      );

      await recordAuditLog({
        actorType: "admin",
        actorId: admin.sub,
        actorEmail: admin.email,
        action: "settings.allocation_rule_update",
        entityType: "AllocationRule",
        entityId: serviceId,
        details: validated.allocationRule,
      });
    }

    const [general, rules] = await Promise.all([
      SystemSetting.findOne({ key: "global" }).lean(),
      AllocationRule.find({})
        .populate("serviceId", "name slug status")
        .populate("mandatoryProviderIds", "providerCode name isActive")
        .populate("rotatingProviderIds", "providerCode name isActive")
        .lean(),
    ]);

    return okResponse({ general, rules }, { message: "Settings updated successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
