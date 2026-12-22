import { Provider, type IProvider } from "@/models/Provider";
import { Service } from "@/models/Service";
import { LeadAssignment } from "@/models/LeadAssignment";
import { Subscription } from "@/models/Subscription";
import { Payment } from "@/models/Payment";
import { connectToDatabase } from "@/lib/mongodb";
import { getCurrentBillingPeriodKey, normalizeMobileNumber } from "@/lib/utils";
import { AppError } from "@/middleware/error.middleware";
import { recordAuditLog } from "./audit.service";

async function generateNextProviderCode(): Promise<string> {
  const count = await Provider.countDocuments({});
  let idx = count + 1;
  while (true) {
    const code = `P${idx}`;
    const exists = await Provider.exists({ providerCode: code });
    if (!exists) return code;
    idx += 1;
  }
}

export async function createProviderAdmin(
  input: {
    providerCode?: string;
    name: string;
    email: string;
    mobile: string;
    businessName: string;
    city: string;
    servicesOffered: string[];
    monthlyLeadQuota?: number;
    isActive?: boolean;
    subscriptionStatus?: "pending" | "active" | "expired";
  },
  actor: { id: string; email: string }
) {
  await connectToDatabase();

  const existingServices = await Service.find({
    _id: { $in: input.servicesOffered },
    isDeleted: false,
  }).select("_id");

  if (existingServices.length !== new Set(input.servicesOffered).size) {
    throw new AppError("One or more selected services do not exist.", 422, "INVALID_SERVICES");
  }

  const normalizedEmail = input.email.toLowerCase().trim();
  const emailExists = await Provider.exists({ email: normalizedEmail });
  if (emailExists) {
    throw new AppError(`Provider with email ${normalizedEmail} already exists.`, 409, "DUPLICATE_EMAIL");
  }

  const providerCode = input.providerCode?.trim().toUpperCase() || (await generateNextProviderCode());
  const codeExists = await Provider.exists({ providerCode });
  if (codeExists) {
    throw new AppError(`Provider code ${providerCode} is already in use.`, 409, "DUPLICATE_CODE");
  }

  const provider = await Provider.create({
    providerCode,
    name: input.name,
    email: normalizedEmail,
    mobile: input.mobile,
    normalizedMobile: normalizeMobileNumber(input.mobile),
    businessName: input.businessName,
    city: input.city,
    servicesOffered: Array.from(new Set(input.servicesOffered)),
    monthlyLeadQuota: input.monthlyLeadQuota ?? 10,
    leadsReceivedThisMonth: 0,
    billingPeriodKey: getCurrentBillingPeriodKey(),
    isActive: input.isActive ?? true,
    subscriptionStatus: input.subscriptionStatus ?? "pending",
  });

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "provider.create",
    entityType: "Provider",
    entityId: String(provider._id),
    details: {
      providerCode: provider.providerCode,
      email: provider.email,
      servicesOffered: input.servicesOffered,
    },
  });

  return provider.populate("servicesOffered", "name slug status");
}

export async function getProviderDetailAdmin(providerId: string) {
  await connectToDatabase();
  const provider = await Provider.findOne({ _id: providerId, isDeleted: false })
    .populate("servicesOffered", "name slug status icon")
    .lean();

  if (!provider) {
    throw new AppError("Provider not found", 404, "NOT_FOUND");
  }

  const [assignments, subscriptions, payments] = await Promise.all([
    LeadAssignment.find({ providerId: provider._id })
      .populate("leadId", "leadCode customerName mobileNumber city allocationStatus leadStatus createdAt")
      .populate("serviceId", "name slug")
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    Subscription.find({ providerId: provider._id }).sort({ createdAt: -1 }).lean(),
    Payment.find({ providerId: provider._id }).sort({ createdAt: -1 }).lean(),
  ]);

  return {
    provider: {
      ...provider,
      remainingQuota: Math.max(0, provider.monthlyLeadQuota - provider.leadsReceivedThisMonth),
    },
    assignments,
    subscriptions,
    payments,
  };
}

export async function updateProviderAdmin(
  providerId: string,
  updates: Partial<{
    name: string;
    email: string;
    mobile: string;
    businessName: string;
    city: string;
    servicesOffered: string[];
    monthlyLeadQuota: number;
    isActive: boolean;
    subscriptionStatus: IProvider["subscriptionStatus"];
  }>,
  actor: { id: string; email: string }
) {
  await connectToDatabase();
  const provider = await Provider.findOne({ _id: providerId, isDeleted: false });
  if (!provider) {
    throw new AppError("Provider not found", 404, "NOT_FOUND");
  }

  if (updates.email) {
    const cleanEmail = updates.email.toLowerCase().trim();
    const conflict = await Provider.exists({ email: cleanEmail, _id: { $ne: provider._id } });
    if (conflict) {
      throw new AppError(`Email ${cleanEmail} is already assigned to another provider.`, 409, "DUPLICATE_EMAIL");
    }
    provider.email = cleanEmail;
  }

  if (updates.servicesOffered) {
    const uniqueServices = Array.from(new Set(updates.servicesOffered));
    const count = await Service.countDocuments({ _id: { $in: uniqueServices }, isDeleted: false });
    if (count !== uniqueServices.length) {
      throw new AppError("One or more services in servicesOffered are invalid.", 422, "INVALID_SERVICES");
    }
    provider.servicesOffered = uniqueServices as unknown as IProvider["servicesOffered"];
  }

  if (updates.name !== undefined) provider.name = updates.name;
  if (updates.mobile !== undefined) {
    provider.mobile = updates.mobile;
    provider.normalizedMobile = normalizeMobileNumber(updates.mobile);
  }
  if (updates.businessName !== undefined) provider.businessName = updates.businessName;
  if (updates.city !== undefined) provider.city = updates.city;
  if (updates.monthlyLeadQuota !== undefined) {
    provider.monthlyLeadQuota = updates.monthlyLeadQuota;
  }
  if (updates.isActive !== undefined) provider.isActive = updates.isActive;
  if (updates.subscriptionStatus !== undefined) {
    provider.subscriptionStatus = updates.subscriptionStatus;
  }

  await provider.save();

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "provider.update",
    entityType: "Provider",
    entityId: String(provider._id),
    details: updates,
  });

  return provider.populate("servicesOffered", "name slug status");
}

export async function deleteOrArchiveProviderAdmin(
  providerId: string,
  actor: { id: string; email: string }
) {
  await connectToDatabase();
  const provider = await Provider.findOne({ _id: providerId, isDeleted: false });
  if (!provider) {
    throw new AppError("Provider not found", 404, "NOT_FOUND");
  }

  const assignmentCount = await LeadAssignment.countDocuments({ providerId: provider._id });
  if (assignmentCount > 0) {
    provider.isActive = false;
    provider.isDeleted = true;
    await provider.save();

    await recordAuditLog({
      actorType: "admin",
      actorId: actor.id,
      actorEmail: actor.email,
      action: "provider.archive",
      entityType: "Provider",
      entityId: String(provider._id),
      details: { assignmentCount },
    });

    return {
      archived: true,
      deleted: false,
      message: `Provider has ${assignmentCount} historical assignment(s) and was deactivated/archived safely.`,
    };
  }

  await Provider.deleteOne({ _id: provider._id });
  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "provider.delete",
    entityType: "Provider",
    entityId: providerId,
    details: { providerCode: provider.providerCode },
  });

  return {
    archived: false,
    deleted: true,
    message: "Provider had no historical assignments and was permanently deleted.",
  };
}
