import type { NextRequest } from "next/server";
import { createPublicLeadSchema } from "@/lib/validators";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { createLeadAndDistribute } from "@/services/lead.service";
import { connectToDatabase } from "@/lib/mongodb";
import { leadRepository } from "@/repositories/lead.repository";
import { formatPublicEnquiryReceipt } from "./[ref]/route";
import { Service } from "@/models/Service";
import { AppError, handleApiError, okResponse } from "@/middleware/error.middleware";

export async function GET(request: NextRequest) {
  try {
    await connectToDatabase();
    const refsRaw = request.nextUrl.searchParams.get("refs") || "";
    const refs = refsRaw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^PRW-[A-Z0-9-]+$/i.test(s))
      .slice(0, 50);

    const leads =
      refs.length > 0
        ? await leadRepository.findByCodes(refs)
        : await leadRepository.findAllPublicReceipts(50);

    return okResponse({
      enquiries: leads.map((lead) => formatPublicEnquiryReceipt(lead)),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request.headers);
    const rate = checkRateLimit(`public-lead:${ip}`, 60, 60_000);
    if (!rate.allowed) {
      throw new AppError("Too many requests submitted. Please wait a moment.", 429, "RATE_LIMITED");
    }

    const body = await request.json();
    const validated = createPublicLeadSchema.parse(body);

    const { lead, allocation } = await createLeadAndDistribute({
      customerName: validated.customerName,
      mobileNumber: validated.mobileNumber,
      city: validated.city,
      serviceId: validated.serviceId,
      description: validated.description,
      source: "public_form",
      autoAllocate: true,
    });

    const service = await Service.findById(lead.serviceId).select("name slug").lean();

    return okResponse(
      {
        enquiry: {
          leadCode: lead.leadCode,
          customerName: lead.customerName,
          city: lead.city,
          serviceName: service?.name ?? "Requested Service",
          allocationStatus: allocation?.status ?? lead.allocationStatus,
          assignedCount: allocation?.assignedProviderIds.length ?? lead.assignedProviders.length,
          pendingReason:
            allocation?.status === "Pending Allocation"
              ? "Your request is queued for specialist matching."
              : null,
          createdAt: lead.createdAt,
        },
      },
      {
        status: 201,
        message:
          allocation?.status === "Allocated"
            ? "Enquiry submitted and matched with 3 verified providers."
            : "Enquiry received and queued for provider allocation.",
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
