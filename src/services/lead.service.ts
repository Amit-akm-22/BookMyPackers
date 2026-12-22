import { Lead, type ILead } from "@/models/Lead";
import { Service } from "@/models/Service";
import { LeadAssignment } from "@/models/LeadAssignment";
import { Notification } from "@/models/Notification";
import { AuditLog } from "@/models/AuditLog";
import { connectToDatabase } from "@/lib/mongodb";
import { generateReferenceCode, normalizeMobileNumber } from "@/lib/utils";
import { emitAdminRealtimeEvent } from "@/lib/socket";
import { SOCKET_EVENTS } from "@/constants";
import { AppError } from "@/middleware/error.middleware";
import { allocateLeadById } from "./allocation.service";
import { recordAuditLog } from "./audit.service";
import type { AllocationResult } from "@/types";

export interface CreateLeadInput {
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceId: string;
  description: string;
  source?: "public_form" | "admin_manual" | "test_tool";
  autoAllocate?: boolean;
  forceFailNotification?: boolean;
  actor?: { id: string; email: string } | null;
}

export async function createLeadAndDistribute(input: CreateLeadInput): Promise<{
  lead: ILead;
  allocation: AllocationResult | null;
}> {
  await connectToDatabase();

  const service = await Service.findOne({ _id: input.serviceId, isDeleted: false }).lean();
  if (!service) {
    throw new AppError("Selected service was not found.", 404, "SERVICE_NOT_FOUND");
  }
  if (service.status !== "active") {
    throw new AppError(
      `Service "${service.name}" is currently ${service.status} and cannot accept new enquiries.`,
      400,
      "SERVICE_INACTIVE"
    );
  }

  const normalizedMobile = normalizeMobileNumber(input.mobileNumber);
  const now = new Date();
  const leadCode = generateReferenceCode("PRW");

  let lead: ILead;
  try {
    lead = await Lead.create({
      leadCode,
      customerName: input.customerName.trim(),
      mobileNumber: input.mobileNumber.trim(),
      normalizedMobile,
      city: input.city.trim(),
      serviceId: service._id,
      description: input.description.trim(),
      leadStatus: "New",
      allocationStatus: "Pending",
      assignedProviders: [],
      source: input.source ?? "public_form",
      timeline: [
        {
          step: "Lead Created",
          status: "info",
          message: `Enquiry ${leadCode} submitted via ${input.source ?? "public_form"}.`,
          timestamp: now,
        },
        {
          step: "Service Identified",
          status: "info",
          message: `Matched requested service "${service.name}".`,
          timestamp: now,
        },
      ],
    });
  } catch (err) {
    // Handle MongoDB unique index violation on { normalizedMobile, serviceId }
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError(
        `An enquiry with mobile number ${input.mobileNumber} already exists for "${service.name}". You may submit an enquiry for a different service.`,
        409,
        "DUPLICATE_LEAD"
      );
    }
    throw err;
  }

  await recordAuditLog({
    actorType: input.actor ? "admin" : "customer",
    actorId: input.actor?.id ?? null,
    actorEmail: input.actor?.email ?? null,
    action: "lead.create",
    entityType: "Lead",
    entityId: String(lead._id),
    details: {
      leadCode: lead.leadCode,
      serviceId: String(service._id),
      serviceName: service.name,
      city: lead.city,
      source: lead.source,
    },
  });

  emitAdminRealtimeEvent(SOCKET_EVENTS.LEAD_CREATED, {
    leadId: String(lead._id),
    leadCode: lead.leadCode,
    customerName: lead.customerName,
    serviceName: service.name,
    city: lead.city,
  });

  const shouldAllocate = input.autoAllocate !== false;
  let allocation: AllocationResult | null = null;

  if (shouldAllocate) {
    allocation = await allocateLeadById(String(lead._id), {
      forceFailNotification: input.forceFailNotification,
    });
    const refreshed = await Lead.findById(lead._id);
    if (refreshed) {
      lead = refreshed;
    }
  }

  return { lead, allocation };
}

export async function getLeadDetailForAdmin(leadId: string) {
  await connectToDatabase();
  const lead = await Lead.findById(leadId)
    .populate("serviceId", "name slug status icon")
    .populate("assignedProviders", "providerCode name businessName email mobile city monthlyLeadQuota leadsReceivedThisMonth subscriptionStatus isActive")
    .lean();

  if (!lead) {
    throw new AppError("Lead not found", 404, "NOT_FOUND");
  }

  const [assignments, notifications, auditLogs] = await Promise.all([
    LeadAssignment.find({ leadId })
      .populate("providerId", "providerCode name businessName email mobile isActive subscriptionStatus")
      .sort({ createdAt: -1 })
      .lean(),
    Notification.find({ leadId })
      .populate("providerId", "providerCode name email")
      .sort({ createdAt: -1 })
      .lean(),
    AuditLog.find({ entityType: "Lead", entityId: String(lead._id) })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
  ]);

  return {
    lead,
    assignments,
    notifications,
    auditLogs,
  };
}

export async function updateLeadForAdmin(
  leadId: string,
  updates: {
    customerName?: string;
    city?: string;
    description?: string;
    leadStatus?: ILead["leadStatus"];
    isArchived?: boolean;
  },
  actor: { id: string; email: string }
) {
  await connectToDatabase();
  const lead = await Lead.findById(leadId);
  if (!lead) {
    throw new AppError("Lead not found", 404, "NOT_FOUND");
  }

  if (updates.customerName !== undefined) lead.customerName = updates.customerName;
  if (updates.city !== undefined) lead.city = updates.city;
  if (updates.description !== undefined) lead.description = updates.description;
  if (updates.isArchived !== undefined) {
    lead.isArchived = updates.isArchived;
    if (updates.isArchived) {
      lead.leadStatus = "Archived";
      lead.timeline.push({
        step: "Lead Archived",
        status: "warning",
        message: `Archived by ${actor.email}.`,
        timestamp: new Date(),
      });
    }
  } else if (updates.leadStatus !== undefined) {
    lead.leadStatus = updates.leadStatus;
    if (updates.leadStatus === "Archived") {
      lead.isArchived = true;
    }
  }

  await lead.save();

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "lead.update",
    entityType: "Lead",
    entityId: String(lead._id),
    details: updates,
  });

  return lead;
}
