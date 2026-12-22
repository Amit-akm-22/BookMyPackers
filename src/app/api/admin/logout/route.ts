import type { NextRequest } from "next/server";
import { clearAdminAuthCookie, getAdminSessionFromRequest } from "@/lib/auth";
import { recordAuditLog } from "@/services/audit.service";
import { connectToDatabase } from "@/lib/mongodb";
import { okResponse } from "@/middleware/error.middleware";

export async function POST(request: NextRequest) {
  const session = await getAdminSessionFromRequest(request);
  if (session) {
    try {
      await connectToDatabase();
      await recordAuditLog({
        actorType: "admin",
        actorId: session.sub,
        actorEmail: session.email,
        action: "admin.logout",
        entityType: "Admin",
        entityId: session.sub,
      });
    } catch {
      // ignore audit failure on logout
    }
  }

  const response = okResponse({ loggedOut: true });
  clearAdminAuthCookie(response);
  return response;
}
