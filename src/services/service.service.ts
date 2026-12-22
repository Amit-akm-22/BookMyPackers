import { Service, type IService } from "@/models/Service";
import { Provider } from "@/models/Provider";
import { Lead } from "@/models/Lead";
import { AllocationRule } from "@/models/AllocationRule";
import { RotationState } from "@/models/RotationState";
import { connectToDatabase } from "@/lib/mongodb";
import { slugify } from "@/lib/utils";
import { AppError } from "@/middleware/error.middleware";
import { recordAuditLog } from "./audit.service";

export async function createServiceAdmin(
  input: {
    name: string;
    slug?: string;
    description: string;
    icon?: string;
    status?: IService["status"];
  },
  actor: { id: string; email: string }
) {
  await connectToDatabase();
  const baseSlug = slugify(input.slug || input.name);
  if (!baseSlug) {
    throw new AppError("Invalid service slug or name", 422, "INVALID_SLUG");
  }

  const existing = await Service.findOne({ slug: baseSlug });
  if (existing) {
    throw new AppError(`A service with slug "${baseSlug}" already exists.`, 409, "DUPLICATE_SERVICE");
  }

  const service = await Service.create({
    name: input.name,
    slug: baseSlug,
    description: input.description,
    icon: input.icon || "Briefcase",
    status: input.status || "active",
  });

  // Automatically create default AllocationRule & RotationState for new services
  await Promise.all([
    AllocationRule.create({
      serviceId: service._id,
      strategyKey: "custom",
      requiredProvidersCount: 3,
      mandatoryProviderIds: [],
      rotatingProviderIds: [],
      allowDynamicRotatingPool: true,
      isActive: true,
    }),
    RotationState.create({
      serviceId: service._id,
      lastCursorIndex: -1,
      lastSelectedProviderIds: [],
      providerSelectionCounts: {},
      totalAllocationsCount: 0,
      history: [],
      version: 0,
    }),
  ]);

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "service.create",
    entityType: "Service",
    entityId: String(service._id),
    details: { name: service.name, slug: service.slug, status: service.status },
  });

  return service;
}

export async function getServiceDetailAdmin(serviceId: string) {
  await connectToDatabase();
  const service = await Service.findOne({ _id: serviceId, isDeleted: false }).lean();
  if (!service) {
    throw new AppError("Service not found", 404, "NOT_FOUND");
  }

  const [providers, totalLeads, allocatedLeads, pendingLeads, rule] = await Promise.all([
    Provider.find({ servicesOffered: service._id, isDeleted: false })
      .select("providerCode name businessName email mobile city isActive subscriptionStatus monthlyLeadQuota leadsReceivedThisMonth")
      .sort({ providerCode: 1 })
      .lean(),
    Lead.countDocuments({ serviceId: service._id }),
    Lead.countDocuments({ serviceId: service._id, allocationStatus: "Allocated" }),
    Lead.countDocuments({ serviceId: service._id, allocationStatus: "Pending Allocation" }),
    AllocationRule.findOne({ serviceId: service._id })
      .populate("mandatoryProviderIds", "providerCode name")
      .populate("rotatingProviderIds", "providerCode name")
      .lean(),
  ]);

  return {
    service,
    providers,
    stats: {
      totalLeads,
      allocatedLeads,
      pendingLeads,
      providerCount: providers.length,
    },
    rule,
  };
}

export async function updateServiceAdmin(
  serviceId: string,
  updates: Partial<{
    name: string;
    slug: string;
    description: string;
    icon: string;
    status: IService["status"];
  }>,
  actor: { id: string; email: string }
) {
  await connectToDatabase();
  const service = await Service.findOne({ _id: serviceId, isDeleted: false });
  if (!service) {
    throw new AppError("Service not found", 404, "NOT_FOUND");
  }

  if (updates.slug) {
    const cleanSlug = slugify(updates.slug);
    const conflict = await Service.findOne({ slug: cleanSlug, _id: { $ne: service._id } });
    if (conflict) {
      throw new AppError(`Slug "${cleanSlug}" is already in use.`, 409, "DUPLICATE_SLUG");
    }
    service.slug = cleanSlug;
  }

  if (updates.name !== undefined) service.name = updates.name;
  if (updates.description !== undefined) service.description = updates.description;
  if (updates.icon !== undefined) service.icon = updates.icon;
  if (updates.status !== undefined) service.status = updates.status;

  await service.save();

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "service.update",
    entityType: "Service",
    entityId: String(service._id),
    details: updates,
  });

  return service;
}

/**
 * Safely deletes a service ONLY when it has zero dependent leads/providers;
 * otherwise archives / soft-deletes it to preserve historical lead integrity.
 */
export async function deleteOrArchiveServiceAdmin(
  serviceId: string,
  actor: { id: string; email: string }
) {
  await connectToDatabase();
  const service = await Service.findOne({ _id: serviceId, isDeleted: false });
  if (!service) {
    throw new AppError("Service not found", 404, "NOT_FOUND");
  }

  const [leadCount, providerCount] = await Promise.all([
    Lead.countDocuments({ serviceId: service._id }),
    Provider.countDocuments({ servicesOffered: service._id, isDeleted: false }),
  ]);

  if (leadCount > 0 || providerCount > 0) {
    service.status = "archived";
    await service.save();

    await recordAuditLog({
      actorType: "admin",
      actorId: actor.id,
      actorEmail: actor.email,
      action: "service.archive",
      entityType: "Service",
      entityId: String(service._id),
      details: { reason: "Has dependent leads or providers", leadCount, providerCount },
    });

    return {
      archived: true,
      deleted: false,
      service,
      message: `Service has ${leadCount} lead(s) and ${providerCount} provider(s), so it was safely archived instead of permanently deleted.`,
    };
  }

  await Promise.all([
    AllocationRule.deleteOne({ serviceId: service._id }),
    RotationState.deleteOne({ serviceId: service._id }),
    Service.deleteOne({ _id: service._id }),
  ]);

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "service.delete",
    entityType: "Service",
    entityId: serviceId,
    details: { name: service.name },
  });

  return {
    archived: false,
    deleted: true,
    service: null,
    message: "Service had no dependent records and was permanently deleted.",
  };
}
