import { Admin } from "@/models/Admin";
import { Service, type IService } from "@/models/Service";
import { Provider, type IProvider } from "@/models/Provider";
import { AllocationRule } from "@/models/AllocationRule";
import { RotationState } from "@/models/RotationState";
import { Subscription } from "@/models/Subscription";
import { SystemSetting } from "@/models/SystemSetting";
import { connectToDatabase } from "@/lib/mongodb";
import { hashPassword } from "@/lib/auth";
import { getCurrentBillingPeriodKey, normalizeMobileNumber } from "@/lib/utils";
import {
  DEFAULT_MONTHLY_QUOTA,
  DEFAULT_SUBSCRIPTION_CURRENCY,
  DEFAULT_SUBSCRIPTION_DAYS,
  DEFAULT_SUBSCRIPTION_PRICE,
} from "@/constants";

export interface SeedOptions {
  adminEmail?: string;
  adminPassword?: string;
  adminName?: string;
}

export interface SeedSummary {
  adminCreated: boolean;
  servicesSeeded: number;
  providersSeeded: number;
  rulesSeeded: number;
}

/**
 * Idempotent database seed.
 * Never overwrites existing admin-edited services, providers, or allocation rules.
 */
export async function seedDatabase(options?: SeedOptions): Promise<SeedSummary> {
  await connectToDatabase();

  const adminEmail = (
    options?.adminEmail ||
    process.env.ADMIN_SEED_EMAIL ||
    ""
  )
    .trim()
    .toLowerCase();
  const adminPassword = options?.adminPassword || process.env.ADMIN_SEED_PASSWORD || "";
  const adminName = (
    options?.adminName ||
    process.env.ADMIN_SEED_NAME ||
    "Prowider Administrator"
  ).trim();

  if (!adminEmail || !adminPassword) {
    throw new Error(
      "ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD must be configured in environment variables before running seed."
    );
  }

  // 1. Seed SystemSetting singleton
  await SystemSetting.updateOne(
    { key: "global" },
    {
      $setOnInsert: {
        key: "global",
        platformName: "Prowider Enterprise",
        supportEmail: "support@prowider.io",
        defaultMonthlyQuota: DEFAULT_MONTHLY_QUOTA,
        requireActiveSubscription: true,
        simulateEmailNotifications: false,
        simulateNotificationFailure: false,
      },
    },
    { upsert: true }
  );

  // 2. Seed initial Admin account (only if none exists with this email)
  let adminCreated = false;
  const existingAdmin = await Admin.findOne({ email: adminEmail }).lean();
  if (!existingAdmin) {
    const passwordHash = await hashPassword(adminPassword);
    await Admin.create({
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: "super_admin",
      isActive: true,
    });
    adminCreated = true;
  }

  // 3. Seed 3 initial Services only if missing by slug
  const initialServices = [
    {
      name: "Service 1",
      slug: "service-1",
      description:
        "Enterprise core operations & residential facility fulfillment handled by certified tier-1 specialists.",
      icon: "Wrench",
      status: "active" as const,
    },
    {
      name: "Service 2",
      slug: "service-2",
      description:
        "Commercial infrastructure diagnostics, preventive maintenance, and rapid deployment consulting.",
      icon: "Building2",
      status: "active" as const,
    },
    {
      name: "Service 3",
      slug: "service-3",
      description:
        "Multi-disciplinary enterprise audit, compliance verification, and end-to-end systems integration.",
      icon: "ShieldCheck",
      status: "active" as const,
    },
  ];

  let servicesSeeded = 0;
  const serviceDocsBySlug = new Map<string, IService>();

  for (const svcDef of initialServices) {
    let svc = await Service.findOne({ slug: svcDef.slug });
    if (!svc) {
      svc = await Service.create(svcDef);
      servicesSeeded += 1;
    }
    serviceDocsBySlug.set(svcDef.slug, svc);
  }

  const s1 = serviceDocsBySlug.get("service-1")!;
  const s2 = serviceDocsBySlug.get("service-2")!;
  const s3 = serviceDocsBySlug.get("service-3")!;

  // 4. Seed 8 initial Providers (P1-P8) with exact mapping & monthly quota = 10
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DEFAULT_SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);
  const billingPeriodKey = getCurrentBillingPeriodKey(now);

  const initialProviders = [
    {
      providerCode: "P1",
      name: "Provider 1",
      email: "provider1@prowider-partners.io",
      mobile: "9810000001",
      businessName: "Apex Core Solutions",
      city: "New York",
      servicesOffered: [s1._id, s3._id],
    },
    {
      providerCode: "P2",
      name: "Provider 2",
      email: "provider2@prowider-partners.io",
      mobile: "9810000002",
      businessName: "BlueLine Field Services",
      city: "Chicago",
      servicesOffered: [s1._id, s3._id],
    },
    {
      providerCode: "P3",
      name: "Provider 3",
      email: "provider3@prowider-partners.io",
      mobile: "9810000003",
      businessName: "Crestpoint Operations",
      city: "Austin",
      servicesOffered: [s1._id, s3._id],
    },
    {
      providerCode: "P4",
      name: "Provider 4",
      email: "provider4@prowider-partners.io",
      mobile: "9810000004",
      businessName: "DeltaGrid Partners",
      city: "Boston",
      servicesOffered: [s1._id, s3._id],
    },
    {
      providerCode: "P5",
      name: "Provider 5",
      email: "provider5@prowider-partners.io",
      mobile: "9810000005",
      businessName: "Everest Infra Group",
      city: "Seattle",
      servicesOffered: [s2._id, s3._id],
    },
    {
      providerCode: "P6",
      name: "Provider 6",
      email: "provider6@prowider-partners.io",
      mobile: "9810000006",
      businessName: "FusionWorks Enterprise",
      city: "San Francisco",
      servicesOffered: [s2._id, s3._id],
    },
    {
      providerCode: "P7",
      name: "Provider 7",
      email: "provider7@prowider-partners.io",
      mobile: "9810000007",
      businessName: "Granite Peak Systems",
      city: "Denver",
      servicesOffered: [s2._id, s3._id],
    },
    {
      providerCode: "P8",
      name: "Provider 8",
      email: "provider8@prowider-partners.io",
      mobile: "9810000008",
      businessName: "Horizon Tech Field",
      city: "Atlanta",
      servicesOffered: [s2._id, s3._id],
    },
  ];

  let providersSeeded = 0;
  const providerDocsByCode = new Map<string, IProvider>();

  for (const pDef of initialProviders) {
    let provider = await Provider.findOne({ providerCode: pDef.providerCode });
    if (!provider) {
      provider = await Provider.create({
        providerCode: pDef.providerCode,
        name: pDef.name,
        email: pDef.email,
        mobile: pDef.mobile,
        normalizedMobile: normalizeMobileNumber(pDef.mobile),
        businessName: pDef.businessName,
        city: pDef.city,
        servicesOffered: pDef.servicesOffered,
        monthlyLeadQuota: DEFAULT_MONTHLY_QUOTA,
        leadsReceivedThisMonth: 0,
        billingPeriodKey,
        isActive: true,
        subscriptionStatus: "active",
        subscriptionExpiresAt: expiresAt,
      });

      const sub = await Subscription.create({
        providerId: provider._id,
        planName: `Monthly Pro - ${DEFAULT_MONTHLY_QUOTA} Leads`,
        amount: DEFAULT_SUBSCRIPTION_PRICE,
        currency: DEFAULT_SUBSCRIPTION_CURRENCY,
        quotaLimit: DEFAULT_MONTHLY_QUOTA,
        billingPeriodKey,
        status: "active",
        startsAt: now,
        expiresAt,
        activatedAt: now,
      });

      provider.activeSubscriptionId = sub._id as typeof provider.activeSubscriptionId;
      await provider.save();
      providersSeeded += 1;
    }
    providerDocsByCode.set(pDef.providerCode, provider);
  }

  const p = (code: string) => providerDocsByCode.get(code)!._id;

  // 5. Seed AllocationRules & RotationStates idempotently
  const initialRules = [
    {
      serviceId: s1._id,
      strategyKey: "service_1" as const,
      requiredProvidersCount: 3,
      mandatoryProviderIds: [p("P1")],
      rotatingProviderIds: [p("P2"), p("P3"), p("P4")],
      allowDynamicRotatingPool: true,
      isActive: true,
    },
    {
      serviceId: s2._id,
      strategyKey: "service_2" as const,
      requiredProvidersCount: 3,
      mandatoryProviderIds: [p("P5")],
      rotatingProviderIds: [p("P6"), p("P7"), p("P8")],
      allowDynamicRotatingPool: true,
      isActive: true,
    },
    {
      serviceId: s3._id,
      strategyKey: "service_3" as const,
      requiredProvidersCount: 3,
      mandatoryProviderIds: [p("P1"), p("P4")],
      rotatingProviderIds: [p("P2"), p("P3"), p("P5"), p("P6"), p("P7"), p("P8")],
      allowDynamicRotatingPool: true,
      isActive: true,
    },
  ];

  let rulesSeeded = 0;
  for (const ruleDef of initialRules) {
    const existingRule = await AllocationRule.findOne({ serviceId: ruleDef.serviceId });
    if (!existingRule) {
      await AllocationRule.create(ruleDef);
      rulesSeeded += 1;
    }

    const existingRotation = await RotationState.findOne({ serviceId: ruleDef.serviceId });
    if (!existingRotation) {
      await RotationState.create({
        serviceId: ruleDef.serviceId,
        lastCursorIndex: -1,
        lastSelectedProviderIds: [],
        providerSelectionCounts: {},
        totalAllocationsCount: 0,
        history: [],
        version: 0,
      });
    }
  }

  return {
    adminCreated,
    servicesSeeded,
    providersSeeded,
    rulesSeeded,
  };
}
