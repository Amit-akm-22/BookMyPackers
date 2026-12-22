import { Service } from "@/models/Service";
import { Provider } from "@/models/Provider";
import { Lead } from "@/models/Lead";
import { LeadAssignment } from "@/models/LeadAssignment";
import { Notification } from "@/models/Notification";
import { Payment } from "@/models/Payment";
import { AuditLog } from "@/models/AuditLog";
import { connectToDatabase, inspectMongoTopology } from "@/lib/mongodb";
import { getSocketServer } from "@/lib/socket";
import { getCurrentBillingPeriodKey } from "@/lib/utils";

export interface DateRangeFilter {
  dateFrom?: string | null;
  dateTo?: string | null;
}

function buildDateFilter(range?: DateRangeFilter): Record<string, unknown> {
  if (!range?.dateFrom && !range?.dateTo) return {};
  const createdAt: Record<string, Date> = {};
  if (range.dateFrom) {
    const start = new Date(range.dateFrom);
    if (!Number.isNaN(start.getTime())) {
      createdAt.$gte = start;
    }
  }
  if (range.dateTo) {
    const end = new Date(range.dateTo);
    if (!Number.isNaN(end.getTime())) {
      end.setUTCHours(23, 59, 59, 999);
      createdAt.$lte = end;
    }
  }
  return Object.keys(createdAt).length > 0 ? { createdAt } : {};
}

export async function getDashboardStats(range?: DateRangeFilter) {
  await connectToDatabase();
  const dateFilter = buildDateFilter(range);
  const currentPeriod = getCurrentBillingPeriodKey();
  const now = new Date();
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  const [
    totalServices,
    activeServices,
    totalProviders,
    activeProviders,
    totalLeads,
    allocatedLeads,
    pendingAllocations,
    leadsDistributedThisMonth,
    failedNotifications,
    topology,
  ] = await Promise.all([
    Service.countDocuments({ isDeleted: false }),
    Service.countDocuments({ isDeleted: false, status: "active" }),
    Provider.countDocuments({ isDeleted: false }),
    Provider.countDocuments({ isDeleted: false, isActive: true }),
    Lead.countDocuments({ isArchived: false, ...dateFilter }),
    Lead.countDocuments({ isArchived: false, allocationStatus: "Allocated", ...dateFilter }),
    Lead.countDocuments({ isArchived: false, allocationStatus: "Pending Allocation", ...dateFilter }),
    Lead.countDocuments({
      isArchived: false,
      allocationStatus: "Allocated",
      allocatedAt: { $gte: startOfMonth },
    }),
    Notification.countDocuments({ deliveryStatus: "failed" }),
    inspectMongoTopology(),
  ]);

  const activeAssignmentsThisMonth = await LeadAssignment.countDocuments({
    status: "active",
    billingPeriodKey: currentPeriod,
  });

  const io = getSocketServer();
  const connectedSocketClients = io ? io.sockets.sockets.size : 0;

  return {
    summary: {
      totalServices,
      activeServices,
      totalProviders,
      activeProviders,
      totalLeads,
      successfullyAllocatedLeads: allocatedLeads,
      pendingAllocations,
      leadsDistributedThisMonth,
      activeAssignmentsThisMonth,
      failedNotifications,
    },
    health: {
      databaseConnected: true,
      replicaSetTransactions: topology.isReplicaSet,
      replicaSetName: topology.setName,
      socketServerOnline: Boolean(io),
      connectedSocketClients,
      runtimeMode: (process.env.VERCEL ? "vercel" : "node") as "vercel" | "node",
      pendingQueueCount: pendingAllocations,
      failedNotificationCount: failedNotifications,
    },
  };
}

export async function getDashboardCharts(range?: DateRangeFilter) {
  await connectToDatabase();
  const dateFilter = buildDateFilter(range);

  // Default 14-day window if no custom start date supplied
  const defaultStart = new Date();
  defaultStart.setUTCDate(defaultStart.getUTCDate() - 13);
  defaultStart.setUTCHours(0, 0, 0, 0);

  const timeMatchFilter =
    Object.keys(dateFilter).length > 0
      ? { isArchived: false, ...dateFilter }
      : { isArchived: false, createdAt: { $gte: defaultStart } };

  const [leadsOverTimeRaw, serviceWiseRaw, providerWiseRaw, providersList, statusBreakdownRaw] =
    await Promise.all([
      Lead.aggregate([
        { $match: timeMatchFilter },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            total: { $sum: 1 },
            allocated: {
              $sum: { $cond: [{ $eq: ["$allocationStatus", "Allocated"] }, 1, 0] },
            },
            pending: {
              $sum: { $cond: [{ $eq: ["$allocationStatus", "Pending Allocation"] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Lead.aggregate([
        { $match: { isArchived: false, ...dateFilter } },
        {
          $group: {
            _id: "$serviceId",
            total: { $sum: 1 },
            allocated: {
              $sum: { $cond: [{ $eq: ["$allocationStatus", "Allocated"] }, 1, 0] },
            },
            pending: {
              $sum: { $cond: [{ $eq: ["$allocationStatus", "Pending Allocation"] }, 1, 0] },
            },
          },
        },
        {
          $lookup: {
            from: "services",
            localField: "_id",
            foreignField: "_id",
            as: "service",
          },
        },
        { $unwind: { path: "$service", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            serviceId: "$_id",
            serviceName: { $ifNull: ["$service.name", "Unknown"] },
            total: 1,
            allocated: 1,
            pending: 1,
          },
        },
        { $sort: { serviceName: 1 } },
      ]),
      LeadAssignment.aggregate([
        { $match: { status: "active", ...dateFilter } },
        {
          $group: {
            _id: "$providerId",
            assignments: { $sum: 1 },
          },
        },
        {
          $lookup: {
            from: "providers",
            localField: "_id",
            foreignField: "_id",
            as: "provider",
          },
        },
        { $unwind: { path: "$provider", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            providerId: "$_id",
            providerCode: { $ifNull: ["$provider.providerCode", "?"] },
            providerName: { $ifNull: ["$provider.name", "Unknown"] },
            assignments: 1,
          },
        },
        { $sort: { providerCode: 1 } },
      ]),
      Provider.find({ isDeleted: false })
        .select("providerCode name monthlyLeadQuota leadsReceivedThisMonth isActive subscriptionStatus")
        .sort({ providerCode: 1 })
        .lean(),
      Lead.aggregate([
        { $match: { isArchived: false, ...dateFilter } },
        {
          $group: {
            _id: "$allocationStatus",
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

  const providerQuotaUtilization = providersList.map((p) => ({
    providerId: String(p._id),
    providerCode: p.providerCode,
    name: p.name,
    used: p.leadsReceivedThisMonth,
    quota: p.monthlyLeadQuota,
    remaining: Math.max(0, p.monthlyLeadQuota - p.leadsReceivedThisMonth),
    utilizationPercent:
      p.monthlyLeadQuota > 0
        ? Math.min(100, Math.round((p.leadsReceivedThisMonth / p.monthlyLeadQuota) * 100))
        : 0,
    isActive: p.isActive,
    subscriptionStatus: p.subscriptionStatus,
  }));

  const statusMap = new Map<string, number>(
    statusBreakdownRaw.map((item) => [String(item._id), item.count as number])
  );

  return {
    leadsOverTime: leadsOverTimeRaw.map((d) => ({
      date: d._id,
      total: d.total,
      allocated: d.allocated,
      pending: d.pending,
    })),
    serviceWiseDistribution: serviceWiseRaw,
    providerWiseAllocation: providerWiseRaw,
    providerQuotaUtilization,
    allocationOutcome: {
      allocated: statusMap.get("Allocated") ?? 0,
      pendingAllocation: statusMap.get("Pending Allocation") ?? 0,
      pending: statusMap.get("Pending") ?? 0,
      failed: statusMap.get("Failed") ?? 0,
    },
  };
}

export async function getDashboardRecentActivity() {
  await connectToDatabase();

  const [recentLeads, recentProviders, recentAllocations, recentPayments, recentLogs] =
    await Promise.all([
      Lead.find({ isArchived: false })
        .populate("serviceId", "name slug")
        .populate("assignedProviders", "providerCode name")
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      Provider.find({ isDeleted: false })
        .populate("servicesOffered", "name")
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      LeadAssignment.find({})
        .populate("leadId", "leadCode customerName allocationStatus")
        .populate("providerId", "providerCode name")
        .populate("serviceId", "name")
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
      Payment.find({})
        .populate("providerId", "providerCode name businessName")
        .sort({ createdAt: -1 })
        .limit(6)
        .lean(),
      AuditLog.find({})
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
    ]);

  return {
    recentLeads,
    recentProviders,
    recentAllocations,
    recentPayments,
    recentLogs,
  };
}
