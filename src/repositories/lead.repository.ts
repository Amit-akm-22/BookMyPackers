import { Lead, type ILead } from "@/models/Lead";
import { escapeRegex } from "@/lib/utils";
import type { ClientSession, FilterQuery } from "mongoose";

export class LeadRepository {
  async findById(id: string, session?: ClientSession | null) {
    return Lead.findById(id).session(session ?? null);
  }

  async findByCode(leadCode: string) {
    return Lead.findOne({ leadCode: leadCode.toUpperCase() })
      .populate("serviceId", "name slug")
      .populate("assignedProviders", "businessName city")
      .lean();
  }

  async findByCodes(leadCodes: string[]) {
    if (leadCodes.length === 0) return [];
    return Lead.find({
      leadCode: { $in: leadCodes.map((c) => c.trim().toUpperCase()).slice(0, 50) },
      isArchived: false,
    })
      .populate("serviceId", "name slug")
      .populate("assignedProviders", "businessName city")
      .sort({ createdAt: -1 })
      .lean();
  }

  async findAllPublicReceipts(limit = 50) {
    return Lead.find({ isArchived: false })
      .select(
        "leadCode customerName city description allocationStatus pendingReason createdAt allocatedAt serviceId assignedProviders"
      )
      .populate("serviceId", "name slug")
      .populate("assignedProviders", "businessName city")
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
  }

  async findPaginated(params: {
    page: number;
    limit: number;
    search?: string;
    serviceId?: string;
    city?: string;
    allocationStatus?: string;
    leadStatus?: string;
    dateFrom?: string;
    dateTo?: string;
    includeArchived?: boolean;
  }) {
    const filter: FilterQuery<ILead> = {};
    if (!params.includeArchived && params.leadStatus !== "Archived") {
      filter.isArchived = false;
    }
    if (params.serviceId && params.serviceId !== "all") {
      filter.serviceId = params.serviceId;
    }
    if (params.city && params.city !== "all") {
      filter.city = new RegExp(`^${escapeRegex(params.city.trim())}$`, "i");
    }
    if (params.allocationStatus && params.allocationStatus !== "all") {
      filter.allocationStatus = params.allocationStatus;
    }
    if (params.leadStatus && params.leadStatus !== "all") {
      filter.leadStatus = params.leadStatus;
    }
    if (params.dateFrom || params.dateTo) {
      filter.createdAt = {};
      if (params.dateFrom) {
        (filter.createdAt as Record<string, Date>).$gte = new Date(params.dateFrom);
      }
      if (params.dateTo) {
        const end = new Date(params.dateTo);
        end.setUTCHours(23, 59, 59, 999);
        (filter.createdAt as Record<string, Date>).$lte = end;
      }
    }
    if (params.search?.trim()) {
      const rx = new RegExp(escapeRegex(params.search.trim()), "i");
      filter.$or = [
        { customerName: rx },
        { mobileNumber: rx },
        { normalizedMobile: rx },
        { leadCode: rx },
        { city: rx },
      ];
    }

    const skip = (params.page - 1) * params.limit;
    const [items, total] = await Promise.all([
      Lead.find(filter)
        .populate("serviceId", "name slug icon")
        .populate("assignedProviders", "providerCode name businessName email mobile")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(params.limit)
        .lean(),
      Lead.countDocuments(filter),
    ]);

    return { items, total };
  }
}

export const leadRepository = new LeadRepository();
