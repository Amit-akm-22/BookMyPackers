import type { NextRequest } from "next/server";
import { requireAdmin } from "@/middleware/auth.middleware";
import { handleApiError, okResponse } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";
import { serviceRepository } from "@/repositories/service.repository";
import { createServiceAdmin } from "@/services/service.service";
import { createServiceSchema } from "@/lib/validators";
import { safeParseInt } from "@/lib/utils";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/constants";
import { Provider } from "@/models/Provider";
import { Lead } from "@/models/Lead";

export async function GET(request: NextRequest) {
  try {
    await requireAdmin(request);
    await connectToDatabase();

    const sp = request.nextUrl.searchParams;
    const page = safeParseInt(sp.get("page"), 1);
    const limit = Math.min(MAX_PAGE_SIZE, safeParseInt(sp.get("limit"), DEFAULT_PAGE_SIZE));
    const search = sp.get("search") || undefined;
    const status = sp.get("status") || "all";

    const { items, total } = await serviceRepository.findPaginated({
      page,
      limit,
      search,
      status,
    });

    const serviceIds = items.map((s) => s._id);
    const [providerCountsRaw, leadCountsRaw] = await Promise.all([
      Provider.aggregate([
        { $match: { isDeleted: false, servicesOffered: { $in: serviceIds } } },
        { $unwind: "$servicesOffered" },
        { $match: { servicesOffered: { $in: serviceIds } } },
        { $group: { _id: "$servicesOffered", count: { $sum: 1 } } },
      ]),
      Lead.aggregate([
        { $match: { serviceId: { $in: serviceIds } } },
        { $group: { _id: "$serviceId", count: { $sum: 1 } } },
      ]),
    ]);

    const providerCountMap = new Map(providerCountsRaw.map((r) => [String(r._id), r.count]));
    const leadCountMap = new Map(leadCountsRaw.map((r) => [String(r._id), r.count]));

    const enriched = items.map((s) => ({
      ...s,
      providerCount: providerCountMap.get(String(s._id)) ?? 0,
      leadCount: leadCountMap.get(String(s._id)) ?? 0,
    }));

    return okResponse(
      { services: enriched },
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
    const validated = createServiceSchema.parse(body);

    const service = await createServiceAdmin(validated, {
      id: admin.sub,
      email: admin.email,
    });

    return okResponse({ service }, { status: 201, message: "Service created successfully." });
  } catch (error) {
    return handleApiError(error);
  }
}
