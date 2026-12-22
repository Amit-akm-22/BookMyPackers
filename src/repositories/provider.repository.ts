import { Provider, type IProvider } from "@/models/Provider";
import { escapeRegex } from "@/lib/utils";
import type { ClientSession, FilterQuery } from "mongoose";

export class ProviderRepository {
  async findById(id: string, session?: ClientSession | null) {
    return Provider.findOne({ _id: id, isDeleted: false }).session(session ?? null);
  }

  async findEligibleCandidatesForService(serviceId: string, session?: ClientSession | null) {
    return Provider.find({
      servicesOffered: serviceId,
      isDeleted: false,
    })
      .sort({ providerCode: 1, createdAt: 1 })
      .session(session ?? null);
  }

  async findPaginated(params: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
    subscriptionStatus?: string;
    serviceId?: string;
  }) {
    const filter: FilterQuery<IProvider> = { isDeleted: false };
    if (params.status === "active") filter.isActive = true;
    if (params.status === "inactive") filter.isActive = false;
    if (params.status === "quota_full") {
      filter.$expr = { $gte: ["$leadsReceivedThisMonth", "$monthlyLeadQuota"] };
    }
    if (params.subscriptionStatus && params.subscriptionStatus !== "all") {
      filter.subscriptionStatus = params.subscriptionStatus;
    }
    if (params.serviceId && params.serviceId !== "all") {
      filter.servicesOffered = params.serviceId;
    }
    if (params.search?.trim()) {
      const rx = new RegExp(escapeRegex(params.search.trim()), "i");
      filter.$or = [
        { name: rx },
        { providerCode: rx },
        { businessName: rx },
        { email: rx },
        { mobile: rx },
        { city: rx },
      ];
    }

    const skip = (params.page - 1) * params.limit;
    const [items, total] = await Promise.all([
      Provider.find(filter)
        .populate("servicesOffered", "name slug status")
        .sort({ providerCode: 1, createdAt: -1 })
        .skip(skip)
        .limit(params.limit)
        .lean(),
      Provider.countDocuments(filter),
    ]);

    return { items, total };
  }
}

export const providerRepository = new ProviderRepository();
