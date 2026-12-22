import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { leadRepository } from "@/repositories/lead.repository";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";

export function formatPublicEnquiryReceipt(lead: {
  leadCode: string;
  customerName: string;
  city: string;
  description: string;
  allocationStatus: string;
  pendingReason?: string | null;
  createdAt: Date | string;
  allocatedAt?: Date | string | null;
  serviceId?: unknown;
  assignedProviders?: unknown;
}) {
  const svc = lead.serviceId as { name?: string } | null | undefined;
  const providers = Array.isArray(lead.assignedProviders)
    ? (lead.assignedProviders as Array<{ businessName?: string; city?: string }>)
    : [];

  return {
    leadCode: lead.leadCode,
    customerName: lead.customerName,
    city: lead.city,
    serviceName: svc?.name ?? "Service",
    description: lead.description,
    allocationStatus: lead.allocationStatus,
    assignedCount: providers.length,
    matchedProviders: providers
      .filter((p) => p?.businessName)
      .map((p) => ({
        businessName: p.businessName!,
        city: p.city || "",
      })),
    statusNote:
      lead.allocationStatus === "Allocated"
        ? "Matched with 3 verified service providers."
        : "Your request is currently queued for eligible provider allocation.",
    createdAt: lead.createdAt,
    allocatedAt: lead.allocatedAt ?? null,
  };
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ ref: string }> }
) {
  try {
    await connectToDatabase();
    const { ref } = await context.params;
    const lead = await leadRepository.findByCode(ref.trim());
    if (!lead) {
      throw new AppError("Enquiry reference not found.", 404, "NOT_FOUND");
    }

    return okResponse({
      enquiry: formatPublicEnquiryReceipt(lead),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
