import { z } from "zod";
import { normalizeMobileNumber } from "./utils";

export const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid identifier format");

export const mobileSchema = z
  .string()
  .trim()
  .min(7, "Mobile number is too short")
  .max(20, "Mobile number is too long")
  .transform((val) => val.trim())
  .refine((val) => {
    const digits = normalizeMobileNumber(val);
    return digits.length >= 10 && digits.length <= 15 && !/^0+$/.test(digits);
  }, "Please enter a valid 10 to 15 digit mobile number");

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, "Service name must be at least 2 characters").max(100),
  slug: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(5, "Description must be at least 5 characters").max(1000),
  icon: z.string().trim().max(200).optional().default("Briefcase"),
  status: z.enum(["active", "inactive", "archived"]).optional().default("active"),
});

export const updateServiceSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  slug: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(5).max(1000).optional(),
  icon: z.string().trim().max(200).optional(),
  status: z.enum(["active", "inactive", "archived"]).optional(),
});

export const createProviderSchema = z.object({
  providerCode: z.string().trim().min(2).max(20).optional(),
  name: z.string().trim().min(2, "Provider name is required").max(100),
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  mobile: mobileSchema,
  businessName: z.string().trim().min(2, "Business name is required").max(150),
  city: z.string().trim().min(2, "City is required").max(100),
  servicesOffered: z.array(objectIdSchema).min(1, "Select at least one service"),
  monthlyLeadQuota: z.coerce.number().int().min(1).max(1000).optional().default(10),
  isActive: z.boolean().optional().default(true),
  subscriptionStatus: z.enum(["pending", "active", "expired"]).optional().default("pending"),
});

export const updateProviderSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().toLowerCase().optional(),
  mobile: mobileSchema.optional(),
  businessName: z.string().trim().min(2).max(150).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  servicesOffered: z.array(objectIdSchema).min(1).optional(),
  monthlyLeadQuota: z.coerce.number().int().min(1).max(1000).optional(),
  isActive: z.boolean().optional(),
  subscriptionStatus: z.enum(["pending", "active", "expired"]).optional(),
});

export const createPublicLeadSchema = z.object({
  customerName: z.string().trim().min(2, "Customer name must be at least 2 characters").max(120),
  mobileNumber: mobileSchema,
  city: z.string().trim().min(2, "City is required").max(100),
  serviceId: objectIdSchema,
  description: z.string().trim().min(10, "Please describe your requirement (min 10 characters)").max(2000),
  idempotencyKey: z.string().trim().max(120).optional(),
});

export const createAdminLeadSchema = createPublicLeadSchema.extend({
  autoAllocate: z.boolean().optional().default(true),
});

export const updateLeadSchema = z.object({
  customerName: z.string().trim().min(2).max(120).optional(),
  city: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().min(5).max(2000).optional(),
  leadStatus: z.enum(["New", "Processing", "Allocated", "Pending Allocation", "Failed", "Archived"]).optional(),
  isArchived: z.boolean().optional(),
});

export const manualAllocateLeadSchema = z.object({
  providerIds: z
    .array(objectIdSchema)
    .length(3, "Exactly three distinct providers must be assigned to every lead"),
  reason: z.string().trim().min(3, "Provide a brief reason for manual assignment").max(500),
});

export const subscribeSchema = z.object({
  providerId: objectIdSchema,
  planName: z.string().trim().min(2).max(120).optional().default("Monthly Pro - 10 Leads"),
  amount: z.coerce.number().positive().max(100000).optional().default(99),
  currency: z.string().trim().length(3).toUpperCase().optional().default("USD"),
  quotaLimit: z.coerce.number().int().min(1).max(1000).optional().default(10),
});

export const webhookPaymentSchema = z.object({
  eventId: z.string().trim().min(3, "eventId is required").max(120),
  eventType: z.enum(["payment.succeeded", "payment.failed"]),
  paymentReference: z.string().trim().min(3, "paymentReference is required").max(120),
  amount: z.coerce.number().nonnegative(),
  currency: z.string().trim().length(3).toUpperCase().optional().default("USD"),
  failureReason: z.string().trim().max(500).optional(),
  timestamp: z.union([z.string(), z.number()]).optional(),
});

export const updateSettingsSchema = z.object({
  general: z
    .object({
      platformName: z.string().trim().min(2).max(80).optional(),
      supportEmail: z.string().trim().email().optional(),
      defaultMonthlyQuota: z.coerce.number().int().min(1).max(1000).optional(),
      requireActiveSubscription: z.boolean().optional(),
      simulateEmailNotifications: z.boolean().optional(),
      simulateNotificationFailure: z.boolean().optional(),
    })
    .optional(),
  allocationRule: z
    .object({
      serviceId: objectIdSchema,
      strategyKey: z.enum(["service_1", "service_2", "service_3", "custom"]).optional(),
      mandatoryProviderIds: z.array(objectIdSchema),
      rotatingProviderIds: z.array(objectIdSchema),
      allowDynamicRotatingPool: z.boolean().optional(),
      isActive: z.boolean().optional(),
    })
    .optional(),
});
