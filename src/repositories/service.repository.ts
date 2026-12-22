import { Service, type IService } from "@/models/Service";
import { escapeRegex } from "@/lib/utils";
import type { ClientSession, FilterQuery } from "mongoose";

export class ServiceRepository {
  async findActiveServices() {
    return Service.find({ status: "active", isDeleted: false }).sort({ createdAt: 1 }).lean();
  }

  async findById(id: string, session?: ClientSession | null) {
    return Service.findOne({ _id: id, isDeleted: false }).session(session ?? null);
  }

  async findPaginated(params: {
    page: number;
    limit: number;
    search?: string;
    status?: string;
  }) {
    const filter: FilterQuery<IService> = { isDeleted: false };
    if (params.status && params.status !== "all") {
      filter.status = params.status;
    }
    if (params.search?.trim()) {
      const rx = new RegExp(escapeRegex(params.search.trim()), "i");
      filter.$or = [{ name: rx }, { slug: rx }, { description: rx }];
    }

    const skip = (params.page - 1) * params.limit;
    const [items, total] = await Promise.all([
      Service.find(filter).sort({ createdAt: -1 }).skip(skip).limit(params.limit).lean(),
      Service.countDocuments(filter),
    ]);

    return { items, total };
  }
}

export const serviceRepository = new ServiceRepository();
