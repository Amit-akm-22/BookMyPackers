export type ServiceStatus = "active" | "inactive" | "archived";
export type SubscriptionStatus = "pending" | "active" | "expired" | "failed" | "cancelled";
export type ProviderSubscriptionStatus = "pending" | "active" | "expired";
export type LeadStatus =
  | "New"
  | "Processing"
  | "Allocated"
  | "Pending Allocation"
  | "Failed"
  | "Archived";
export type AllocationStatus =
  | "Pending"
  | "Allocated"
  | "Pending Allocation"
  | "Failed";
export type StrategyKey = "service_1" | "service_2" | "service_3" | "custom";

export interface ApiPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: ApiPaginationMeta;
  message?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface TimelineEntry {
  step: string;
  status: "info" | "success" | "warning" | "error";
  message: string;
  timestamp: string | Date;
  metadata?: Record<string, unknown>;
}

export interface AllocationResult {
  leadId: string;
  leadCode: string;
  status: AllocationStatus;
  assignedProviderIds: string[];
  assignedProviderCodes: string[];
  mandatoryProviderIds: string[];
  rotatingProviderIds: string[];
  pendingReason?: string | null;
  notificationIds: string[];
  transactionMode: "replica_set_transaction" | "standalone_fallback";
}
