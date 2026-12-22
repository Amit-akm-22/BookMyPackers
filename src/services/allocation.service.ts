import type { ClientSession, Types } from "mongoose";
import { Lead, type ILead } from "@/models/Lead";
import { Service, type IService } from "@/models/Service";
import { Provider, type IProvider } from "@/models/Provider";
import { AllocationRule, type IAllocationRule } from "@/models/AllocationRule";
import { RotationState, type IRotationState } from "@/models/RotationState";
import { LeadAssignment } from "@/models/LeadAssignment";
import { SystemSetting } from "@/models/SystemSetting";
import {
  createOutboxNotifications,
  dispatchNotificationsByIds,
} from "./notification.service";
import { recordAuditLog } from "./audit.service";
import { runInTransaction, type TransactionMode } from "@/lib/mongodb";
import { getCurrentBillingPeriodKey } from "@/lib/utils";
import { emitAdminRealtimeEvent } from "@/lib/socket";
import { REQUIRED_PROVIDERS_PER_LEAD, SOCKET_EVENTS } from "@/constants";
import { AppError } from "@/middleware/error.middleware";
import type { AllocationResult } from "@/types";

export interface EligibilityEvaluation {
  eligible: boolean;
  reason?: string;
}

export interface ProviderSelectionPlan {
  strategyUsed: string;
  mandatoryProviders: IProvider[];
  rotatingProviders: IProvider[];
  newCursorIndex: number | null;
  rotatingPoolIds: Types.ObjectId[];
}

interface AllocationContext {
  lead: ILead;
  service: IService;
  rule: IAllocationRule | null;
  rotationState: IRotationState;
  allServiceProviders: IProvider[];
  existingAssignedIds: Set<string>;
  requireActiveSubscription: boolean;
  now: Date;
}

class AllocationQuotaRaceError extends Error {
  providerId: string;
  providerCode: string;
  constructor(providerId: string, providerCode: string) {
    super(`Concurrent quota race on provider ${providerCode}`);
    this.providerId = providerId;
    this.providerCode = providerCode;
  }
}

/**
 * Validates every provider eligibility requirement from business rules.
 */
export function checkProviderEligibility(
  provider: IProvider | null | undefined,
  serviceId: Types.ObjectId | string,
  options: {
    requireActiveSubscription: boolean;
    existingAssignedIds: Set<string>;
    now?: Date;
  }
): EligibilityEvaluation {
  if (!provider || provider.isDeleted) {
    return { eligible: false, reason: "Provider record does not exist or is archived" };
  }
  if (!provider.isActive) {
    return { eligible: false, reason: `Provider ${provider.providerCode} is inactive` };
  }

  const offersService = provider.servicesOffered.some(
    (id) => String(id) === String(serviceId)
  );
  if (!offersService) {
    return {
      eligible: false,
      reason: `Provider ${provider.providerCode} does not offer this service`,
    };
  }

  if (options.requireActiveSubscription) {
    if (provider.subscriptionStatus !== "active") {
      return {
        eligible: false,
        reason: `Provider ${provider.providerCode} subscription status is ${provider.subscriptionStatus}`,
      };
    }
    const now = options.now ?? new Date();
    if (provider.subscriptionExpiresAt && provider.subscriptionExpiresAt <= now) {
      return {
        eligible: false,
        reason: `Provider ${provider.providerCode} subscription has expired`,
      };
    }
  }

  if (!validateProviderQuota(provider)) {
    return {
      eligible: false,
      reason: `Provider ${provider.providerCode} monthly quota exhausted (${provider.leadsReceivedThisMonth}/${provider.monthlyLeadQuota})`,
    };
  }

  if (options.existingAssignedIds.has(String(provider._id))) {
    return {
      eligible: false,
      reason: `Provider ${provider.providerCode} is already assigned to this lead`,
    };
  }

  return { eligible: true };
}

export function validateProviderQuota(provider: Pick<IProvider, "leadsReceivedThisMonth" | "monthlyLeadQuota">): boolean {
  return provider.leadsReceivedThisMonth < provider.monthlyLeadQuota;
}

/**
 * Deterministic circular round-robin selection using persistent RotationState.
 * Advancing cursor to firstPickedPoolIdx ensures fair sliding windows:
 *   e.g. pool [P2, P3, P4], pick 2 -> (P2,P3), (P3,P4), (P4,P2)
 *   e.g. pool [P2, P3, P5, P6, P7, P8], pick 1 -> (P2), (P3), (P5), (P6), (P7), (P8)
 */
export function selectRotatingProviders(
  rotatingCandidates: IProvider[],
  countNeeded: number,
  rotationState: Pick<IRotationState, "lastCursorIndex">,
  ctx: Pick<AllocationContext, "service" | "requireActiveSubscription" | "existingAssignedIds" | "now">
): {
  selected: IProvider[];
  newCursorIndex: number | null;
  ineligibleReasons: string[];
} {
  if (countNeeded <= 0) {
    return { selected: [], newCursorIndex: rotationState.lastCursorIndex, ineligibleReasons: [] };
  }
  if (rotatingCandidates.length === 0) {
    return {
      selected: [],
      newCursorIndex: rotationState.lastCursorIndex,
      ineligibleReasons: ["No rotating providers configured or offering this service."],
    };
  }

  const poolLen = rotatingCandidates.length;
  const startIdx =
    rotationState.lastCursorIndex >= 0
      ? (rotationState.lastCursorIndex + 1) % poolLen
      : 0;

  const selected: IProvider[] = [];
  const ineligibleReasons: string[] = [];
  let firstPickedPoolIdx: number | null = null;

  for (let offset = 0; offset < poolLen && selected.length < countNeeded; offset++) {
    const idx = (startIdx + offset) % poolLen;
    const candidate = rotatingCandidates[idx];
    const check = checkProviderEligibility(candidate, ctx.service._id as Types.ObjectId, {
      requireActiveSubscription: ctx.requireActiveSubscription,
      existingAssignedIds: ctx.existingAssignedIds,
      now: ctx.now,
    });

    if (check.eligible) {
      selected.push(candidate);
      if (firstPickedPoolIdx === null) {
        firstPickedPoolIdx = idx;
      }
    } else if (check.reason) {
      ineligibleReasons.push(check.reason);
    }
  }

  return {
    selected,
    newCursorIndex: firstPickedPoolIdx ?? rotationState.lastCursorIndex,
    ineligibleReasons,
  };
}

function buildOrderedRotatingPool(
  rule: IAllocationRule | null,
  allServiceProviders: IProvider[],
  mandatoryIdsSet: Set<string>
): IProvider[] {
  const byId = new Map(allServiceProviders.map((p) => [String(p._id), p]));
  const ordered: IProvider[] = [];
  const seen = new Set<string>();

  if (rule?.rotatingProviderIds?.length) {
    for (const rid of rule.rotatingProviderIds) {
      const idStr = String(rid);
      if (mandatoryIdsSet.has(idStr) || seen.has(idStr)) continue;
      const found = byId.get(idStr);
      if (found) {
        ordered.push(found);
        seen.add(idStr);
      }
    }
  }

  const allowDynamic = rule ? rule.allowDynamicRotatingPool : true;
  if (allowDynamic) {
    const extras = allServiceProviders
      .filter((p) => !mandatoryIdsSet.has(String(p._id)) && !seen.has(String(p._id)))
      .sort((a, b) => a.providerCode.localeCompare(b.providerCode));
    for (const p of extras) {
      ordered.push(p);
      seen.add(String(p._id));
    }
  }

  return ordered;
}

function executeRuleBasedSelection(
  ctx: AllocationContext,
  strategyLabel: string
): { ok: true; plan: ProviderSelectionPlan } | { ok: false; reason: string } {
  const mandatoryIds = (ctx.rule?.mandatoryProviderIds ?? []).map(String);
  const mandatoryIdsSet = new Set(mandatoryIds);
  const byId = new Map(ctx.allServiceProviders.map((p) => [String(p._id), p]));

  const mandatoryProviders: IProvider[] = [];
  for (const mId of mandatoryIds) {
    const candidate = byId.get(mId);
    const check = checkProviderEligibility(candidate, ctx.service._id as Types.ObjectId, {
      requireActiveSubscription: ctx.requireActiveSubscription,
      existingAssignedIds: ctx.existingAssignedIds,
      now: ctx.now,
    });
    if (!check.eligible || !candidate) {
      return {
        ok: false,
        reason: `Mandatory provider unavailable: ${check.reason || `Provider ${mId} does not offer ${ctx.service.name}`}`,
      };
    }
    mandatoryProviders.push(candidate);
  }

  const requiredTotal = ctx.rule?.requiredProvidersCount ?? REQUIRED_PROVIDERS_PER_LEAD;
  const rotatingNeeded = Math.max(0, requiredTotal - mandatoryProviders.length);

  const rotatingPool = buildOrderedRotatingPool(ctx.rule, ctx.allServiceProviders, mandatoryIdsSet);
  const rotationResult = selectRotatingProviders(
    rotatingPool,
    rotatingNeeded,
    ctx.rotationState,
    ctx
  );

  if (rotationResult.selected.length < rotatingNeeded) {
    const detail =
      rotationResult.ineligibleReasons.length > 0
        ? ` Reasons: ${rotationResult.ineligibleReasons.slice(0, 3).join("; ")}`
        : "";
    return {
      ok: false,
      reason: `Insufficient eligible rotating providers for ${ctx.service.name}: required ${rotatingNeeded}, found ${rotationResult.selected.length}.${detail}`,
    };
  }

  const totalSelected = mandatoryProviders.length + rotationResult.selected.length;
  if (totalSelected !== REQUIRED_PROVIDERS_PER_LEAD) {
    return {
      ok: false,
      reason: `Allocation invariant failed: expected exactly ${REQUIRED_PROVIDERS_PER_LEAD} providers, got ${totalSelected}.`,
    };
  }

  return {
    ok: true,
    plan: {
      strategyUsed: strategyLabel,
      mandatoryProviders,
      rotatingProviders: rotationResult.selected,
      newCursorIndex: rotationResult.newCursorIndex,
      rotatingPoolIds: rotatingPool.map((p) => p._id as Types.ObjectId),
    },
  };
}

/**
 * Dedicated Service 1 allocation strategy:
 * Mandatory: P1 (configured mandatory); Rotating: 2 from P2, P3, P4.
 */
export function allocateService1Lead(ctx: AllocationContext) {
  return executeRuleBasedSelection(ctx, "service_1");
}

/**
 * Dedicated Service 2 allocation strategy:
 * Mandatory: P5 (configured mandatory); Rotating: 2 from P6, P7, P8.
 */
export function allocateService2Lead(ctx: AllocationContext) {
  return executeRuleBasedSelection(ctx, "service_2");
}

/**
 * Dedicated Service 3 allocation strategy:
 * Mandatory: P1, P4 (configured mandatory); Rotating: 1 from P2, P3, P5, P6, P7, P8.
 */
export function allocateService3Lead(ctx: AllocationContext) {
  return executeRuleBasedSelection(ctx, "service_3");
}

/**
 * Allocation strategy for admin-created custom services (Service 4+).
 */
export function allocateCustomServiceLead(ctx: AllocationContext) {
  return executeRuleBasedSelection(ctx, "custom");
}

async function getOrCreateRotationState(
  serviceId: Types.ObjectId,
  session: ClientSession | null
): Promise<IRotationState> {
  const doc = await RotationState.findOneAndUpdate(
    { serviceId },
    {
      $setOnInsert: {
        serviceId,
        lastCursorIndex: -1,
        lastSelectedProviderIds: [],
        providerSelectionCounts: {},
        totalAllocationsCount: 0,
        history: [],
        version: 0,
      },
    },
    { upsert: true, new: true, session: session ?? undefined }
  );
  return doc;
}

/**
 * Persists a full 3-provider allocation atomically inside the active transaction/session,
 * using atomic conditional updates to guarantee quota never exceeds monthlyLeadQuota.
 */
export async function persistLeadAllocation(params: {
  lead: ILead;
  service: IService;
  plan: ProviderSelectionPlan;
  rotationState: IRotationState;
  requireActiveSubscription: boolean;
  session: ClientSession | null;
  mode: TransactionMode;
  now: Date;
}): Promise<{
  assignedProviderIds: Types.ObjectId[];
  assignedProviderCodes: string[];
  notificationIds: Types.ObjectId[];
  updatedProviders: IProvider[];
}> {
  const { lead, service, plan, rotationState, requireActiveSubscription, session, mode, now } = params;
  const allSelected = [...plan.mandatoryProviders, ...plan.rotatingProviders];
  const billingPeriodKey = getCurrentBillingPeriodKey(now);

  const incrementedProviders: IProvider[] = [];

  try {
    // 1. Atomic conditional quota increment per provider
    for (const provider of allSelected) {
      const filter: Record<string, unknown> = {
        _id: provider._id,
        isActive: true,
        isDeleted: false,
        servicesOffered: service._id,
        $expr: { $lt: ["$leadsReceivedThisMonth", "$monthlyLeadQuota"] },
      };
      if (requireActiveSubscription) {
        filter.subscriptionStatus = "active";
        filter.$or = [
          { subscriptionExpiresAt: null },
          { subscriptionExpiresAt: { $gt: now } },
        ];
      }

      const updated = await Provider.findOneAndUpdate(
        filter,
        {
          $inc: { leadsReceivedThisMonth: 1 },
          $set: { lastLeadAssignedAt: now },
        },
        { new: true, session: session ?? undefined }
      );

      if (!updated) {
        throw new AllocationQuotaRaceError(String(provider._id), provider.providerCode);
      }
      incrementedProviders.push(updated);
    }

    // 2. Persist 3 LeadAssignment records (unique index leadId + providerId prevents duplicates)
    const mandatoryIdSet = new Set(plan.mandatoryProviders.map((p) => String(p._id)));
    const assignmentDocs = allSelected.map((p) => ({
      leadId: lead._id,
      providerId: p._id,
      serviceId: service._id,
      assignmentType: mandatoryIdSet.has(String(p._id)) ? ("mandatory" as const) : ("rotating" as const),
      assignmentMode: "automatic" as const,
      status: "active" as const,
      billingPeriodKey,
      assignedBy: "system",
      notes: `Allocated via ${plan.strategyUsed} engine`,
    }));

    const createdAssignments = await LeadAssignment.insertMany(
      assignmentDocs,
      session ? { session, ordered: true } : { ordered: true }
    );
    const assignmentByProviderId = new Map(
      createdAssignments.map((a) => [String(a.providerId), a._id as Types.ObjectId])
    );

    // 3. Persist RotationState cursor + selection counts + history
    const countsUpdate: Record<string, number> = {};
    for (const p of allSelected) {
      countsUpdate[`providerSelectionCounts.${String(p._id)}`] = 1;
    }

    const updatedRotation = await RotationState.findOneAndUpdate(
      { _id: rotationState._id, version: rotationState.version },
      {
        $set: {
          ...(plan.newCursorIndex !== null ? { lastCursorIndex: plan.newCursorIndex } : {}),
          lastSelectedProviderIds: allSelected.map((p) => p._id),
        },
        $inc: {
          totalAllocationsCount: 1,
          version: 1,
          ...countsUpdate,
        },
        $push: {
          history: {
            $each: [
              {
                leadId: lead._id,
                leadCode: lead.leadCode,
                mandatoryProviderIds: plan.mandatoryProviders.map((p) => p._id),
                rotatingProviderIds: plan.rotatingProviders.map((p) => p._id),
                selectedProviderCodes: allSelected.map((p) => p.providerCode),
                selectedAt: now,
              },
            ],
            $slice: -50,
          },
        },
      },
      { new: true, session: session ?? undefined }
    );

    if (!updatedRotation) {
      throw new Error("Transient rotation state version conflict; retrying transaction.");
    }

    // 4. Update Lead document
    const selectedCodes = allSelected.map((p) => p.providerCode);
    await Lead.updateOne(
      { _id: lead._id },
      {
        $set: {
          leadStatus: "Allocated",
          allocationStatus: "Allocated",
          assignedProviders: allSelected.map((p) => p._id),
          pendingReason: null,
          allocatedAt: now,
          lastAllocationAttemptAt: now,
        },
        $inc: { allocationAttempts: 1 },
        $push: {
          timeline: {
            $each: [
              {
                step: "Provider Selection",
                status: "success",
                message: `Selected 3 eligible providers (${selectedCodes.join(", ")}) via ${plan.strategyUsed}.`,
                timestamp: now,
                metadata: {
                  mandatory: plan.mandatoryProviders.map((p) => p.providerCode),
                  rotating: plan.rotatingProviders.map((p) => p.providerCode),
                },
              },
              {
                step: "Allocation Committed",
                status: "success",
                message: `Lead allocated atomically (${mode}) and quotas updated.`,
                timestamp: now,
              },
            ],
          },
        },
      },
      session ? { session } : undefined
    );

    // 5. Outbox Notification rows inside the same transaction
    const outboxNotifications = await createOutboxNotifications(
      allSelected.map((p) => ({
        leadId: lead._id as Types.ObjectId,
        leadCode: lead.leadCode,
        providerId: p._id as Types.ObjectId,
        providerName: p.name,
        providerEmail: p.email,
        assignmentId: assignmentByProviderId.get(String(p._id)) ?? null,
        serviceName: service.name,
        customerName: lead.customerName,
        city: lead.city,
      })),
      session
    );

    // 6. Audit log inside transaction
    await recordAuditLog(
      {
        actorType: "system",
        action: "lead.auto_allocate",
        entityType: "Lead",
        entityId: String(lead._id),
        details: {
          leadCode: lead.leadCode,
          serviceId: String(service._id),
          serviceName: service.name,
          strategy: plan.strategyUsed,
          assignedProviderCodes: selectedCodes,
          mode,
        },
      },
      session
    );

    return {
      assignedProviderIds: allSelected.map((p) => p._id as Types.ObjectId),
      assignedProviderCodes: selectedCodes,
      notificationIds: outboxNotifications.map((n) => n._id as Types.ObjectId),
      updatedProviders: incrementedProviders,
    };
  } catch (err) {
    // Compensating rollback ONLY needed if running in explicit standalone_fallback mode
    if (mode === "standalone_fallback" && incrementedProviders.length > 0) {
      for (const p of incrementedProviders) {
        await Provider.updateOne(
          { _id: p._id, leadsReceivedThisMonth: { $gt: 0 } },
          { $inc: { leadsReceivedThisMonth: -1 } }
        );
      }
      await LeadAssignment.deleteMany({ leadId: lead._id });
    }
    throw err;
  }
}

/**
 * Executes automatic lead distribution inside a MongoDB replica-set transaction.
 * Guarantees either 3 valid providers are assigned or the lead is marked Pending Allocation.
 */
export async function allocateLeadById(
  leadId: string,
  options?: { forceFailNotification?: boolean }
): Promise<AllocationResult> {
  let txResult!: {
    allocation: AllocationResult;
    updatedProviders: Array<{
      id: string;
      providerCode: string;
      leadsReceivedThisMonth: number;
      monthlyLeadQuota: number;
    }>;
  };

  // Up to 3 outer retries if a concurrent quota race happens on a rotating provider
  // (MongoDB WriteConflicts are already retried automatically by session.withTransaction)
  const maxOuterAttempts = 3;
  for (let attempt = 1; attempt <= maxOuterAttempts; attempt++) {
    try {
      txResult = await runInTransaction(async (session, mode) => {
        const now = new Date();
        const lead = await Lead.findById(leadId).session(session ?? null);
        if (!lead) {
          throw new AppError("Lead not found", 404, "NOT_FOUND");
        }
        if (lead.isArchived || lead.leadStatus === "Archived") {
          throw new AppError("Cannot allocate an archived lead", 409, "LEAD_ARCHIVED");
        }
        if (lead.allocationStatus === "Allocated") {
          throw new AppError("Lead is already allocated", 409, "ALREADY_ALLOCATED");
        }

        const service = await Service.findOne({
          _id: lead.serviceId,
          isDeleted: false,
        }).session(session ?? null);

        if (!service || service.status !== "active") {
          const reason = !service
            ? "Associated service no longer exists."
            : `Service "${service.name}" is currently ${service.status}.`;
          await Lead.updateOne(
            { _id: lead._id },
            {
              $set: {
                leadStatus: "Pending Allocation",
                allocationStatus: "Pending Allocation",
                pendingReason: reason,
                lastAllocationAttemptAt: now,
              },
              $inc: { allocationAttempts: 1 },
              $push: {
                timeline: {
                  step: "Allocation Pending",
                  status: "warning",
                  message: reason,
                  timestamp: now,
                },
              },
            },
            session ? { session } : undefined
          );
          return {
            allocation: {
              leadId: String(lead._id),
              leadCode: lead.leadCode,
              status: "Pending Allocation" as const,
              assignedProviderIds: [],
              assignedProviderCodes: [],
              mandatoryProviderIds: [],
              rotatingProviderIds: [],
              pendingReason: reason,
              notificationIds: [],
              transactionMode: mode,
            },
            updatedProviders: [],
          };
        }

        const [rule, settings, allServiceProviders, existingAssignments, rotationState] =
          await Promise.all([
            AllocationRule.findOne({ serviceId: service._id }).session(session ?? null),
            SystemSetting.findOne({ key: "global" }).session(session ?? null).lean(),
            Provider.find({
              $or: [{ servicesOffered: service._id }, { _id: { $in: [] } }],
              isDeleted: false,
            })
              .sort({ providerCode: 1, createdAt: 1 })
              .session(session ?? null),
            LeadAssignment.find({ leadId: lead._id, status: "active" })
              .select("providerId")
              .session(session ?? null)
              .lean(),
            getOrCreateRotationState(service._id as Types.ObjectId, session),
          ]);

        // Also fetch any mandatory providers explicitly referenced by rule even if their service mapping changed,
        // so eligibility checks detect & report why a mandatory provider was ineligible.
        const mandatoryIds = rule?.mandatoryProviderIds ?? [];
        const loadedIds = new Set(allServiceProviders.map((p) => String(p._id)));
        const missingMandatoryIds = mandatoryIds.filter((id) => !loadedIds.has(String(id)));
        if (missingMandatoryIds.length > 0) {
          const extraProviders = await Provider.find({
            _id: { $in: missingMandatoryIds },
          }).session(session ?? null);
          allServiceProviders.push(...extraProviders);
        }

        const existingAssignedIds = new Set(existingAssignments.map((a) => String(a.providerId)));
        const requireActiveSubscription = settings?.requireActiveSubscription ?? true;

        const ctx: AllocationContext = {
          lead,
          service,
          rule,
          rotationState,
          allServiceProviders,
          existingAssignedIds,
          requireActiveSubscription,
          now,
        };

        const strategyKey = rule?.strategyKey ?? "custom";
        const selection =
          strategyKey === "service_1"
            ? allocateService1Lead(ctx)
            : strategyKey === "service_2"
              ? allocateService2Lead(ctx)
              : strategyKey === "service_3"
                ? allocateService3Lead(ctx)
                : allocateCustomServiceLead(ctx);

        if (!selection.ok) {
          await Lead.updateOne(
            { _id: lead._id },
            {
              $set: {
                leadStatus: "Pending Allocation",
                allocationStatus: "Pending Allocation",
                pendingReason: selection.reason,
                lastAllocationAttemptAt: now,
              },
              $inc: { allocationAttempts: 1 },
              $push: {
                timeline: {
                  step: "Allocation Pending",
                  status: "warning",
                  message: selection.reason,
                  timestamp: now,
                },
              },
            },
            session ? { session } : undefined
          );

          await recordAuditLog(
            {
              actorType: "system",
              action: "lead.pending",
              entityType: "Lead",
              entityId: String(lead._id),
              details: {
                leadCode: lead.leadCode,
                serviceName: service.name,
                reason: selection.reason,
              },
            },
            session
          );

          return {
            allocation: {
              leadId: String(lead._id),
              leadCode: lead.leadCode,
              status: "Pending Allocation" as const,
              assignedProviderIds: [],
              assignedProviderCodes: [],
              mandatoryProviderIds: [],
              rotatingProviderIds: [],
              pendingReason: selection.reason,
              notificationIds: [],
              transactionMode: mode,
            },
            updatedProviders: [],
          };
        }

        const persisted = await persistLeadAllocation({
          lead,
          service,
          plan: selection.plan,
          rotationState,
          requireActiveSubscription,
          session,
          mode,
          now,
        });

        return {
          allocation: {
            leadId: String(lead._id),
            leadCode: lead.leadCode,
            status: "Allocated" as const,
            assignedProviderIds: persisted.assignedProviderIds.map(String),
            assignedProviderCodes: persisted.assignedProviderCodes,
            mandatoryProviderIds: selection.plan.mandatoryProviders.map((p) => String(p._id)),
            rotatingProviderIds: selection.plan.rotatingProviders.map((p) => String(p._id)),
            pendingReason: null,
            notificationIds: persisted.notificationIds.map(String),
            transactionMode: mode,
          },
          updatedProviders: persisted.updatedProviders.map((p) => ({
            id: String(p._id),
            providerCode: p.providerCode,
            leadsReceivedThisMonth: p.leadsReceivedThisMonth,
            monthlyLeadQuota: p.monthlyLeadQuota,
          })),
        };
      });
      break;
    } catch (err) {
      if (err instanceof AllocationQuotaRaceError && attempt < maxOuterAttempts) {
        continue;
      }
      if (err instanceof AllocationQuotaRaceError) {
        // Record pending state if retries still raced
        await Lead.updateOne(
          { _id: leadId },
          {
            $set: {
              leadStatus: "Pending Allocation",
              allocationStatus: "Pending Allocation",
              pendingReason: `Concurrent quota limit reached for provider ${err.providerCode}. Retry available.`,
              lastAllocationAttemptAt: new Date(),
            },
            $inc: { allocationAttempts: 1 },
          }
        );
        const leadDoc = await Lead.findById(leadId).lean();
        return {
          leadId,
          leadCode: leadDoc?.leadCode ?? leadId,
          status: "Pending Allocation",
          assignedProviderIds: [],
          assignedProviderCodes: [],
          mandatoryProviderIds: [],
          rotatingProviderIds: [],
          pendingReason: leadDoc?.pendingReason ?? err.message,
          notificationIds: [],
          transactionMode: "replica_set_transaction",
        };
      }
      throw err;
    }
  }

  // Post-commit outbox notification delivery & real-time events
  if (txResult.allocation.status === "Allocated") {
    await dispatchNotificationsByIds(txResult.allocation.notificationIds, {
      forceFail: options?.forceFailNotification,
    });

    emitAdminRealtimeEvent(SOCKET_EVENTS.LEAD_ALLOCATED, {
      leadId: txResult.allocation.leadId,
      leadCode: txResult.allocation.leadCode,
      assignedProviderCodes: txResult.allocation.assignedProviderCodes,
    });

    for (const p of txResult.updatedProviders) {
      emitAdminRealtimeEvent(SOCKET_EVENTS.PROVIDER_QUOTA_UPDATED, {
        providerId: p.id,
        providerCode: p.providerCode,
        leadsReceivedThisMonth: p.leadsReceivedThisMonth,
        monthlyLeadQuota: p.monthlyLeadQuota,
        remainingQuota: Math.max(0, p.monthlyLeadQuota - p.leadsReceivedThisMonth),
      });
    }
  } else {
    emitAdminRealtimeEvent(SOCKET_EVENTS.LEAD_PENDING, {
      leadId: txResult.allocation.leadId,
      leadCode: txResult.allocation.leadCode,
      pendingReason: txResult.allocation.pendingReason,
    });
  }

  return txResult.allocation;
}

export async function retryLeadAllocation(
  leadId: string,
  actor?: { id: string; email: string }
): Promise<AllocationResult> {
  if (actor) {
    await recordAuditLog({
      actorType: "admin",
      actorId: actor.id,
      actorEmail: actor.email,
      action: "lead.retry_allocation_requested",
      entityType: "Lead",
      entityId: leadId,
    });
  }
  return allocateLeadById(leadId);
}

/**
 * Admin manual assignment / reassignment strictly enforcing all business rules:
 * - Exactly 3 distinct providers
 * - All providers active & offering the requested service
 * - Mandatory providers cannot be skipped
 * - Newly assigned providers must have remaining monthly quota
 * - Duplicate assignments prevented & history preserved
 */
export async function manualAssignLead(params: {
  leadId: string;
  providerIds: string[];
  reason: string;
  actor: { id: string; email: string };
}): Promise<AllocationResult> {
  const uniqueIds = Array.from(new Set(params.providerIds.map(String)));
  if (uniqueIds.length !== REQUIRED_PROVIDERS_PER_LEAD) {
    throw new AppError(
      `Exactly ${REQUIRED_PROVIDERS_PER_LEAD} distinct providers must be assigned.`,
      422,
      "INVALID_PROVIDER_COUNT"
    );
  }

  const txResult = await runInTransaction(async (session, mode) => {
    const now = new Date();
    const billingPeriodKey = getCurrentBillingPeriodKey(now);

    const lead = await Lead.findById(params.leadId).session(session ?? null);
    if (!lead) {
      throw new AppError("Lead not found", 404, "NOT_FOUND");
    }
    if (lead.isArchived || lead.leadStatus === "Archived") {
      throw new AppError("Cannot assign an archived lead", 409, "LEAD_ARCHIVED");
    }

    const service = await Service.findById(lead.serviceId).session(session ?? null);
    if (!service || service.isDeleted) {
      throw new AppError("Service not found for this lead", 404, "SERVICE_NOT_FOUND");
    }

    const [rule, settings, selectedProviders, existingAssignments] = await Promise.all([
      AllocationRule.findOne({ serviceId: service._id }).session(session ?? null),
      SystemSetting.findOne({ key: "global" }).session(session ?? null).lean(),
      Provider.find({ _id: { $in: uniqueIds }, isDeleted: false }).session(session ?? null),
      LeadAssignment.find({ leadId: lead._id }).session(session ?? null),
    ]);

    if (selectedProviders.length !== REQUIRED_PROVIDERS_PER_LEAD) {
      throw new AppError(
        "One or more selected providers were not found or are archived.",
        404,
        "PROVIDER_NOT_FOUND"
      );
    }

    // Enforce mandatory providers cannot be skipped
    const mandatoryIds = (rule?.mandatoryProviderIds ?? []).map(String);
    const selectedSet = new Set(uniqueIds);
    for (const mId of mandatoryIds) {
      if (!selectedSet.has(mId)) {
        const mProvider = await Provider.findById(mId).select("providerCode name").lean();
        throw new AppError(
          `Mandatory provider ${mProvider?.providerCode ?? mId} (${mProvider?.name ?? ""}) cannot be skipped for ${service.name}.`,
          422,
          "MANDATORY_PROVIDER_REQUIRED"
        );
      }
    }

    const activeAssignments = existingAssignments.filter((a) => a.status === "active");
    const activeAssignedSet = new Set(activeAssignments.map((a) => String(a.providerId)));
    const requireActiveSubscription = settings?.requireActiveSubscription ?? true;

    // Validate eligibility of every selected provider
    for (const provider of selectedProviders) {
      const isAlreadyActiveOnLead = activeAssignedSet.has(String(provider._id));
      // If already active on this lead, quota was already counted for this lead
      if (!isAlreadyActiveOnLead && !validateProviderQuota(provider)) {
        throw new AppError(
          `Provider ${provider.providerCode} (${provider.name}) has exhausted monthly quota (${provider.leadsReceivedThisMonth}/${provider.monthlyLeadQuota}).`,
          422,
          "QUOTA_EXHAUSTED"
        );
      }
      if (!provider.isActive) {
        throw new AppError(
          `Provider ${provider.providerCode} is inactive.`,
          422,
          "PROVIDER_INACTIVE"
        );
      }
      const offersService = provider.servicesOffered.some(
        (sid) => String(sid) === String(service._id)
      );
      if (!offersService) {
        throw new AppError(
          `Provider ${provider.providerCode} does not offer ${service.name}.`,
          422,
          "SERVICE_MISMATCH"
        );
      }
      if (requireActiveSubscription && provider.subscriptionStatus !== "active") {
        throw new AppError(
          `Provider ${provider.providerCode} subscription is ${provider.subscriptionStatus}.`,
          422,
          "SUBSCRIPTION_INELIGIBLE"
        );
      }
    }

    // Supersede removed active assignments & decrement their quota (only if same billing period)
    const removedAssignments = activeAssignments.filter(
      (a) => !selectedSet.has(String(a.providerId))
    );
    const updatedProviders: IProvider[] = [];

    for (const removed of removedAssignments) {
      await LeadAssignment.updateOne(
        { _id: removed._id },
        {
          $set: {
            status: "superseded",
            supersededAt: now,
            supersededBy: params.actor.email,
            notes: `Superseded by manual reassignment: ${params.reason}`,
          },
        },
        session ? { session } : undefined
      );

      if (removed.billingPeriodKey === billingPeriodKey) {
        const decremented = await Provider.findOneAndUpdate(
          { _id: removed.providerId, leadsReceivedThisMonth: { $gt: 0 } },
          { $inc: { leadsReceivedThisMonth: -1 } },
          { new: true, session: session ?? undefined }
        );
        if (decremented) updatedProviders.push(decremented);
      }
    }

    // Assign newly added providers atomically
    const existingByProviderId = new Map(
      existingAssignments.map((a) => [String(a.providerId), a])
    );
    const mandatorySet = new Set(mandatoryIds);
    const newlyNotifiedProviders: Array<{ provider: IProvider; assignmentId: Types.ObjectId }> = [];

    for (const provider of selectedProviders) {
      const pIdStr = String(provider._id);
      if (activeAssignedSet.has(pIdStr)) {
        continue; // Kept intact
      }

      const incResult = await Provider.findOneAndUpdate(
        {
          _id: provider._id,
          isActive: true,
          isDeleted: false,
          servicesOffered: service._id,
          ...(requireActiveSubscription ? { subscriptionStatus: "active" } : {}),
          $expr: { $lt: ["$leadsReceivedThisMonth", "$monthlyLeadQuota"] },
        },
        {
          $inc: { leadsReceivedThisMonth: 1 },
          $set: { lastLeadAssignedAt: now },
        },
        { new: true, session: session ?? undefined }
      );

      if (!incResult) {
        throw new AppError(
          `Quota or eligibility changed concurrently for ${provider.providerCode}. Please retry.`,
          409,
          "QUOTA_CONFLICT"
        );
      }
      updatedProviders.push(incResult);

      const priorDoc = existingByProviderId.get(pIdStr);
      let assignmentId: Types.ObjectId;
      if (priorDoc) {
        await LeadAssignment.updateOne(
          { _id: priorDoc._id },
          {
            $set: {
              status: "active",
              assignmentMode: "manual",
              assignmentType: mandatorySet.has(pIdStr) ? "mandatory" : "manual",
              billingPeriodKey,
              assignedBy: params.actor.email,
              supersededAt: null,
              supersededBy: null,
              notes: `Manual assignment: ${params.reason}`,
            },
          },
          session ? { session } : undefined
        );
        assignmentId = priorDoc._id as Types.ObjectId;
      } else {
        const [created] = await LeadAssignment.create(
          [
            {
              leadId: lead._id,
              providerId: provider._id,
              serviceId: service._id,
              assignmentType: mandatorySet.has(pIdStr) ? "mandatory" : "manual",
              assignmentMode: "manual",
              status: "active",
              billingPeriodKey,
              assignedBy: params.actor.email,
              notes: `Manual assignment: ${params.reason}`,
            },
          ],
          session ? { session } : undefined
        );
        assignmentId = created._id as Types.ObjectId;
      }

      newlyNotifiedProviders.push({ provider: incResult, assignmentId });
    }

    const selectedCodes = selectedProviders.map((p) => p.providerCode);
    await Lead.updateOne(
      { _id: lead._id },
      {
        $set: {
          leadStatus: "Allocated",
          allocationStatus: "Allocated",
          assignedProviders: selectedProviders.map((p) => p._id),
          pendingReason: null,
          allocatedAt: lead.allocatedAt ?? now,
          lastAllocationAttemptAt: now,
        },
        $inc: { allocationAttempts: 1 },
        $push: {
          timeline: {
            step: "Manual Allocation",
            status: "info",
            message: `Admin ${params.actor.email} assigned providers (${selectedCodes.join(", ")}). Reason: ${params.reason}`,
            timestamp: now,
          },
        },
      },
      session ? { session } : undefined
    );

    const outbox = await createOutboxNotifications(
      newlyNotifiedProviders.map(({ provider, assignmentId }) => ({
        leadId: lead._id as Types.ObjectId,
        leadCode: lead.leadCode,
        providerId: provider._id as Types.ObjectId,
        providerName: provider.name,
        providerEmail: provider.email,
        assignmentId,
        serviceName: service.name,
        customerName: lead.customerName,
        city: lead.city,
      })),
      session
    );

    await recordAuditLog(
      {
        actorType: "admin",
        actorId: params.actor.id,
        actorEmail: params.actor.email,
        action: activeAssignments.length > 0 ? "lead.manual_reassign" : "lead.manual_allocate",
        entityType: "Lead",
        entityId: String(lead._id),
        details: {
          leadCode: lead.leadCode,
          previousProviderIds: Array.from(activeAssignedSet),
          newProviderIds: uniqueIds,
          newProviderCodes: selectedCodes,
          reason: params.reason,
        },
      },
      session
    );

    return {
      allocation: {
        leadId: String(lead._id),
        leadCode: lead.leadCode,
        status: "Allocated" as const,
        assignedProviderIds: uniqueIds,
        assignedProviderCodes: selectedCodes,
        mandatoryProviderIds: mandatoryIds,
        rotatingProviderIds: uniqueIds.filter((id) => !mandatoryIds.includes(id)),
        pendingReason: null,
        notificationIds: outbox.map((n) => String(n._id)),
        transactionMode: mode,
      },
      updatedProviders: updatedProviders.map((p) => ({
        id: String(p._id),
        providerCode: p.providerCode,
        leadsReceivedThisMonth: p.leadsReceivedThisMonth,
        monthlyLeadQuota: p.monthlyLeadQuota,
      })),
    };
  });

  if (txResult.allocation.notificationIds.length > 0) {
    await dispatchNotificationsByIds(txResult.allocation.notificationIds);
  }

  emitAdminRealtimeEvent(SOCKET_EVENTS.LEAD_ALLOCATED, {
    leadId: txResult.allocation.leadId,
    leadCode: txResult.allocation.leadCode,
    assignedProviderCodes: txResult.allocation.assignedProviderCodes,
    manual: true,
  });

  for (const p of txResult.updatedProviders) {
    emitAdminRealtimeEvent(SOCKET_EVENTS.PROVIDER_QUOTA_UPDATED, {
      providerId: p.id,
      providerCode: p.providerCode,
      leadsReceivedThisMonth: p.leadsReceivedThisMonth,
      monthlyLeadQuota: p.monthlyLeadQuota,
      remainingQuota: Math.max(0, p.monthlyLeadQuota - p.leadsReceivedThisMonth),
    });
  }

  return txResult.allocation;
}
