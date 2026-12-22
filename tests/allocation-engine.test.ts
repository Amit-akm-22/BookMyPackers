import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearTestDatabase,
  startTestReplicaSet,
  type TestReplicaContext,
} from "./helpers/mongo-replica-harness";
import { seedDatabase } from "@/services/seed.service";
import { createLeadAndDistribute } from "@/services/lead.service";
import { manualAssignLead, retryLeadAllocation } from "@/services/allocation.service";
import { retryNotificationById } from "@/services/notification.service";
import { Service } from "@/models/Service";
import { Provider } from "@/models/Provider";
import { Lead } from "@/models/Lead";
import { LeadAssignment } from "@/models/LeadAssignment";
import { Notification } from "@/models/Notification";
import { supportsTransactions } from "@/lib/mongodb";

describe("Automatic Lead Distribution Engine & Concurrency Safety", () => {
  let ctx: TestReplicaContext;

  beforeAll(async () => {
    ctx = await startTestReplicaSet("allocation");
  });

  afterAll(async () => {
    await ctx.stop();
  });

  beforeEach(async () => {
    await clearTestDatabase();
    await seedDatabase();
  });

  it("verifies MongoDB replica-set ACID transactions are active", async () => {
    const txReady = await supportsTransactions();
    expect(txReady).toBe(true);
  });

  it("seeds idempotently without overwriting admin-edited data", async () => {
    const s1 = await Service.findOne({ slug: "service-1" });
    expect(s1).not.toBeNull();
    s1!.name = "Custom Renamed Service 1";
    await s1!.save();

    const p1 = await Provider.findOne({ providerCode: "P1" });
    expect(p1).not.toBeNull();
    p1!.name = "Edited P1 Name";
    await p1!.save();

    await seedDatabase();

    const s1After = await Service.findOne({ slug: "service-1" }).lean();
    const p1After = await Provider.findOne({ providerCode: "P1" }).lean();
    expect(s1After?.name).toBe("Custom Renamed Service 1");
    expect(p1After?.name).toBe("Edited P1 Name");
  });

  it("distributes Service 1 leads cleanly: P1 mandatory + fair rotation across P2, P3, P4", async () => {
    const s1 = await Service.findOne({ slug: "service-1" }).lean();
    expect(s1).not.toBeNull();

    const r1 = await createLeadAndDistribute({
      customerName: "Lead 1",
      mobileNumber: "9100000001",
      city: "New York",
      serviceId: String(s1!._id),
      description: "Service 1 rotation verification lead 1",
    });
    const r2 = await createLeadAndDistribute({
      customerName: "Lead 2",
      mobileNumber: "9100000002",
      city: "New York",
      serviceId: String(s1!._id),
      description: "Service 1 rotation verification lead 2",
    });
    const r3 = await createLeadAndDistribute({
      customerName: "Lead 3",
      mobileNumber: "9100000003",
      city: "New York",
      serviceId: String(s1!._id),
      description: "Service 1 rotation verification lead 3",
    });

    expect(r1.allocation?.assignedProviderCodes).toEqual(["P1", "P2", "P3"]);
    expect(r2.allocation?.assignedProviderCodes).toEqual(["P1", "P3", "P4"]);
    expect(r3.allocation?.assignedProviderCodes).toEqual(["P1", "P4", "P2"]);
  });

  it("distributes Service 2 leads cleanly: P5 mandatory + fair rotation across P6, P7, P8", async () => {
    const s2 = await Service.findOne({ slug: "service-2" }).lean();
    expect(s2).not.toBeNull();

    const r1 = await createLeadAndDistribute({
      customerName: "S2 Lead 1",
      mobileNumber: "9200000001",
      city: "Seattle",
      serviceId: String(s2!._id),
      description: "Service 2 rotation verification lead 1",
    });
    const r2 = await createLeadAndDistribute({
      customerName: "S2 Lead 2",
      mobileNumber: "9200000002",
      city: "Seattle",
      serviceId: String(s2!._id),
      description: "Service 2 rotation verification lead 2",
    });
    const r3 = await createLeadAndDistribute({
      customerName: "S2 Lead 3",
      mobileNumber: "9200000003",
      city: "Seattle",
      serviceId: String(s2!._id),
      description: "Service 2 rotation verification lead 3",
    });

    expect(r1.allocation?.assignedProviderCodes).toEqual(["P5", "P6", "P7"]);
    expect(r2.allocation?.assignedProviderCodes).toEqual(["P5", "P7", "P8"]);
    expect(r3.allocation?.assignedProviderCodes).toEqual(["P5", "P8", "P6"]);
  });

  it("distributes Service 3 leads cleanly: P1 & P4 mandatory + fair rotation across P2,P3,P5,P6,P7,P8", async () => {
    const s3 = await Service.findOne({ slug: "service-3" }).lean();
    expect(s3).not.toBeNull();

    const expectedThird = ["P2", "P3", "P5", "P6", "P7", "P8"];
    for (let i = 0; i < expectedThird.length; i++) {
      const res = await createLeadAndDistribute({
        customerName: `S3 Lead ${i + 1}`,
        mobileNumber: `930000000${i + 1}`,
        city: "Austin",
        serviceId: String(s3!._id),
        description: `Service 3 rotation verification lead ${i + 1}`,
      });
      expect(res.allocation?.assignedProviderCodes).toEqual(["P1", "P4", expectedThird[i]]);
    }
  });

  it("prevents duplicate mobile+service at DB level while allowing same mobile for different services", async () => {
    const [s1, s2] = await Promise.all([
      Service.findOne({ slug: "service-1" }).lean(),
      Service.findOne({ slug: "service-2" }).lean(),
    ]);

    const first = await createLeadAndDistribute({
      customerName: "Same Customer",
      mobileNumber: "9876543210",
      city: "Chicago",
      serviceId: String(s1!._id),
      description: "First enquiry on Service 1",
    });
    expect(first.allocation?.status).toBe("Allocated");

    // Same mobile + same service must fail
    await expect(
      createLeadAndDistribute({
        customerName: "Same Customer",
        mobileNumber: "9876543210",
        city: "Chicago",
        serviceId: String(s1!._id),
        description: "Duplicate enquiry on Service 1",
      })
    ).rejects.toThrow(/already exists/i);

    // Same mobile + different service must succeed
    const crossService = await createLeadAndDistribute({
      customerName: "Same Customer",
      mobileNumber: "9876543210",
      city: "Chicago",
      serviceId: String(s2!._id),
      description: "Valid enquiry on Service 2 with same mobile",
    });
    expect(crossService.allocation?.status).toBe("Allocated");
  });

  it("skips inactive rotating provider cleanly and preserves 3-provider guarantee", async () => {
    const s1 = await Service.findOne({ slug: "service-1" }).lean();
    await Provider.updateOne({ providerCode: "P3" }, { $set: { isActive: false } });

    const res = await createLeadAndDistribute({
      customerName: "Inactive Skip Customer",
      mobileNumber: "9400000001",
      city: "Boston",
      serviceId: String(s1!._id),
      description: "Testing skipping inactive rotating provider P3",
    });

    expect(res.allocation?.status).toBe("Allocated");
    expect(res.allocation?.assignedProviderCodes).toEqual(["P1", "P2", "P4"]);
  });

  it("marks lead Pending Allocation when mandatory provider is unavailable and recovers on retry", async () => {
    const s1 = await Service.findOne({ slug: "service-1" }).lean();
    await Provider.updateOne({ providerCode: "P1" }, { $set: { isActive: false } });

    const pendingRes = await createLeadAndDistribute({
      customerName: "Mandatory Down Customer",
      mobileNumber: "9500000001",
      city: "Denver",
      serviceId: String(s1!._id),
      description: "Testing mandatory provider P1 unavailable scenario",
    });

    expect(pendingRes.allocation?.status).toBe("Pending Allocation");
    expect(pendingRes.allocation?.assignedProviderIds).toHaveLength(0);
    expect(pendingRes.allocation?.pendingReason).toMatch(/P1/i);

    const assignmentsBeforeRetry = await LeadAssignment.countDocuments({
      leadId: pendingRes.lead._id,
    });
    expect(assignmentsBeforeRetry).toBe(0);

    // Restore P1 and retry
    await Provider.updateOne({ providerCode: "P1" }, { $set: { isActive: true } });
    const retried = await retryLeadAllocation(String(pendingRes.lead._id));
    expect(retried.status).toBe("Allocated");
    expect(retried.assignedProviderCodes).toEqual(["P1", "P2", "P3"]);
  });

  it("handles 20 simultaneous lead submissions safely without exceeding quota of 10 or losing leads", async () => {
    const s1 = await Service.findOne({ slug: "service-1" }).lean();
    expect(s1).not.toBeNull();

    const concurrentRequests = Array.from({ length: 20 }, (_, i) =>
      createLeadAndDistribute({
        customerName: `Burst User ${i + 1}`,
        mobileNumber: `9600000${String(i + 1).padStart(3, "0")}`,
        city: "New York",
        serviceId: String(s1!._id),
        description: `20-way concurrent burst enquiry #${i + 1}`,
      })
    );

    const outcomes = await Promise.all(concurrentRequests);
    expect(outcomes).toHaveLength(20);

    const allocated = outcomes.filter((o) => o.allocation?.status === "Allocated");
    const pending = outcomes.filter((o) => o.allocation?.status === "Pending Allocation");

    // P1 is mandatory on Service 1 with quota = 10 -> strictly 10 allocated, 10 pending, 0 lost!
    expect(allocated).toHaveLength(10);
    expect(pending).toHaveLength(10);

    const totalLeadsInDb = await Lead.countDocuments({});
    expect(totalLeadsInDb).toBe(20);

    const p1 = await Provider.findOne({ providerCode: "P1" }).lean();
    const p2 = await Provider.findOne({ providerCode: "P2" }).lean();
    const p3 = await Provider.findOne({ providerCode: "P3" }).lean();
    const p4 = await Provider.findOne({ providerCode: "P4" }).lean();

    expect(p1!.leadsReceivedThisMonth).toBe(10);
    expect(p2!.leadsReceivedThisMonth).toBeLessThanOrEqual(10);
    expect(p3!.leadsReceivedThisMonth).toBeLessThanOrEqual(10);
    expect(p4!.leadsReceivedThisMonth).toBeLessThanOrEqual(10);
    expect(
      p2!.leadsReceivedThisMonth + p3!.leadsReceivedThisMonth + p4!.leadsReceivedThisMonth
    ).toBe(20);

    // Every allocated lead has exactly 3 active assignments
    const assignmentCounts = await LeadAssignment.aggregate([
      { $match: { status: "active" } },
      { $group: { _id: "$leadId", count: { $sum: 1 } } },
    ]);
    expect(assignmentCounts).toHaveLength(10);
    for (const row of assignmentCounts) {
      expect(row.count).toBe(3);
    }
  });

  it("enforces manual allocation business rules and logs reassignment history", async () => {
    const s1 = await Service.findOne({ slug: "service-1" }).lean();
    const [p1, p2, p3, p4, p5] = await Promise.all([
      Provider.findOne({ providerCode: "P1" }).lean(),
      Provider.findOne({ providerCode: "P2" }).lean(),
      Provider.findOne({ providerCode: "P3" }).lean(),
      Provider.findOne({ providerCode: "P4" }).lean(),
      Provider.findOne({ providerCode: "P5" }).lean(),
    ]);

    const created = await createLeadAndDistribute({
      customerName: "Manual Test Lead",
      mobileNumber: "9700000001",
      city: "Boston",
      serviceId: String(s1!._id),
      description: "Lead to test manual reassignment rules",
    });

    const actor = { id: "admin-1", email: "admin@prowider-test.io" };

    // Skipping mandatory P1 must fail
    await expect(
      manualAssignLead({
        leadId: String(created.lead._id),
        providerIds: [String(p2!._id), String(p3!._id), String(p4!._id)],
        reason: "Attempt skipping mandatory",
        actor,
      })
    ).rejects.toThrow(/Mandatory provider/i);

    // Assigning P5 (does not offer Service 1) must fail
    await expect(
      manualAssignLead({
        leadId: String(created.lead._id),
        providerIds: [String(p1!._id), String(p2!._id), String(p5!._id)],
        reason: "Attempt invalid service provider",
        actor,
      })
    ).rejects.toThrow(/does not offer/i);

    // Valid reassignment from P1,P2,P3 -> P1,P2,P4 must succeed & supersede P3
    const reassigned = await manualAssignLead({
      leadId: String(created.lead._id),
      providerIds: [String(p1!._id), String(p2!._id), String(p4!._id)],
      reason: "Partner territory reassignment",
      actor,
    });
    expect(reassigned.assignedProviderCodes.sort()).toEqual(["P1", "P2", "P4"]);

    const superseded = await LeadAssignment.findOne({
      leadId: created.lead._id,
      providerId: p3!._id,
    }).lean();
    expect(superseded?.status).toBe("superseded");

    const p3After = await Provider.findById(p3!._id).lean();
    const p4After = await Provider.findById(p4!._id).lean();
    expect(p3After?.leadsReceivedThisMonth).toBe(0);
    expect(p4After?.leadsReceivedThisMonth).toBe(1);
  });

  it("preserves lead allocation on failed notification and retries without duplicate assignments", async () => {
    const s1 = await Service.findOne({ slug: "service-1" }).lean();
    const res = await createLeadAndDistribute({
      customerName: "Notif Fail Customer",
      mobileNumber: "9800000001",
      city: "Miami",
      serviceId: String(s1!._id),
      description: "Testing notification outbox retry safety",
      forceFailNotification: true,
    });

    expect(res.allocation?.status).toBe("Allocated");
    const assignmentsBefore = await LeadAssignment.countDocuments({
      leadId: res.lead._id,
      status: "active",
    });
    expect(assignmentsBefore).toBe(3);

    const failedNotifs = await Notification.find({
      leadId: res.lead._id,
      deliveryStatus: "failed",
    }).lean();
    expect(failedNotifs).toHaveLength(3);

    const retried = await retryNotificationById(String(failedNotifs[0]._id), {
      id: "admin-1",
      email: "admin@prowider-test.io",
    });
    expect(retried.deliveryStatus).toBe("sent");
    expect(retried.retryCount).toBe(1);

    // Assignment count remains strictly 3
    const assignmentsAfter = await LeadAssignment.countDocuments({
      leadId: res.lead._id,
      status: "active",
    });
    expect(assignmentsAfter).toBe(3);
  });
});
