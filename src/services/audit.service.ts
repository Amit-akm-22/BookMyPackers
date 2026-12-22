import type { ClientSession } from "mongoose";
import { AuditLog } from "@/models/AuditLog";

export interface AuditEntryInput {
  actorType: "admin" | "system" | "customer" | "webhook";
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  input: AuditEntryInput,
  session?: ClientSession | null
): Promise<void> {
  await AuditLog.create(
    [
      {
        actorType: input.actorType,
        actorId: input.actorId ?? null,
        actorEmail: input.actorEmail ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        details: input.details ?? {},
        ipAddress: input.ipAddress ?? null,
      },
    ],
    session ? { session } : undefined
  );
}
