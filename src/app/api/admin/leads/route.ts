import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { leadRepository } from "@/repositories/lead.repository";
import { createLeadAndDistribute } from "@/services/lead.service";
import { createAdminLeadSchema } from "@/lib/validators";
import { safeParseInt } from "@/lib/utils";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/constants";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await connectToDatabase();

    const sp = request.nextUrl.searchParams;
    const page = safeParseInt(sp.get("page"), 1);
    const limit = Math.min(MAX_PAGE_SIZE, safeParseInt(sp.get("limit"), DEFAULT_PAGE_SIZE));
    const search = sp.get("search") || undefined;
    const serviceId = sp.get("serviceId") || "all";
    const city = sp.get("city") || "all";
    const allocationStatus = sp.get("allocationStatus") || "all";
    const leadStatus = sp.get("leadStatus") || "all";
    const dateFrom = sp.get("dateFrom") || undefined;
    const dateTo = sp.get("dateTo") || undefined;
    const includeArchived = sp.get("includeArchived") === "true";

    const { items, total } = await leadRepository.findPaginated({
      page,
      limit,
      search,
      serviceId,
      city,
      allocationStatus,
      leadStatus,
      dateFrom,
      dateTo,
      includeArchived,
    });

    return okResponse(
      { leads: items },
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

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdmin(request);
    const body = await request.json();
    const validated = createAdminLeadSchema.parse(body);

    const result = await createLeadAndDistribute({
      customerName: validated.customerName,
      mobileNumber: validated.mobileNumber,
      city: validated.city,
      serviceId: validated.serviceId,
      description: validated.description,
      source: "admin_manual",
      autoAllocate: validated.autoAllocate,
      actor: { id: admin.sub, email: admin.email },
    });

    return okResponse(result, {
      status: 201,
      message: validated.autoAllocate
        ? "Lead created and processed through automatic distribution."
        : "Lead created without automatic distribution.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
