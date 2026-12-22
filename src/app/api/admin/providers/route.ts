import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { providerRepository } from "@/repositories/provider.repository";
import { createProviderAdmin } from "@/services/provider.service";
import { createProviderSchema } from "@/lib/validators";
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
    const status = sp.get("status") || "all";
    const subscriptionStatus = sp.get("subscriptionStatus") || "all";
    const serviceId = sp.get("serviceId") || "all";

    const { items, total } = await providerRepository.findPaginated({
      page,
      limit,
      search,
      status,
      subscriptionStatus,
      serviceId,
    });

    const enriched = items.map((p) => ({
      ...p,
      remainingQuota: Math.max(0, (p.monthlyLeadQuota ?? 0) - (p.leadsReceivedThisMonth ?? 0)),
    }));

    return okResponse(
      { providers: enriched },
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
    const validated = createProviderSchema.parse(body);

    const provider = await createProviderAdmin(validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse({ provider }, { status: 201, message: "Provider created successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
