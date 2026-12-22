export const DEFAULT_MONTHLY_QUOTA = 10;
export const REQUIRED_PROVIDERS_PER_LEAD = 3;
export const DEFAULT_SUBSCRIPTION_PRICE = 99;
export const DEFAULT_SUBSCRIPTION_CURRENCY = "USD";
export const DEFAULT_SUBSCRIPTION_DAYS = 30;

export const ADMIN_COOKIE_NAME = "prowider_admin_token";

export const SOCKET_EVENTS = {
  LEAD_CREATED: "lead:created",
  LEAD_ALLOCATED: "lead:allocated",
  LEAD_PENDING: "lead:pending",
  PROVIDER_QUOTA_UPDATED: "provider:quota-updated",
  NOTIFICATION_CREATED: "notification:created",
  NOTIFICATION_FAILED: "notification:failed",
  NOTIFICATION_SENT: "notification:sent",
  PAYMENT_SUCCESSFUL: "payment:successful",
  PAYMENT_FAILED: "payment:failed",
  SUBSCRIPTION_UPDATED: "subscription:updated",
} as const;

export const SERVICE_STATUS = {
  ACTIVE: "active",
  INACTIVE: "inactive",
  ARCHIVED: "archived",
} as const;

export const SUBSCRIPTION_STATUS = {
  PENDING: "pending",
  ACTIVE: "active",
  EXPIRED: "expired",
  FAILED: "failed",
  CANCELLED: "cancelled",
} as const;

export const LEAD_STATUS = {
  NEW: "New",
  PROCESSING: "Processing",
  ALLOCATED: "Allocated",
  PENDING_ALLOCATION: "Pending Allocation",
  FAILED: "Failed",
  ARCHIVED: "Archived",
} as const;

export const ALLOCATION_STATUS = {
  PENDING: "Pending",
  ALLOCATED: "Allocated",
  PENDING_ALLOCATION: "Pending Allocation",
  FAILED: "Failed",
} as const;

export const STRATEGY_KEYS = {
  SERVICE_1: "service_1",
  SERVICE_2: "service_2",
  SERVICE_3: "service_3",
  CUSTOM: "custom",
} as const;

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE_SIZE = 100;
