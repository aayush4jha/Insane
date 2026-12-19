import { headers } from "next/headers";
import { serviceQuery } from "./db";

export interface AuditEvent {
  organizationId: string | null;
  userId: string | null;
  action: string;             // kebab-case verb.noun e.g. "employee.create"
  entityType?: string;
  entityId?: string;
  diff?: Record<string, unknown>;
}

/**
 * Write one audit_logs row. Service-role query because audit should be
 * append-only across tenants from the app layer's point of view, and the
 * audit table's RLS already restricts reads to owners/admins.
 *
 * Never throws — audit must never break a user-facing action.
 */
export async function recordAudit(event: AuditEvent): Promise<void> {
  try {
    const h = await headers();
    const ip =
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      h.get("x-real-ip") ?? null;
    const ua = h.get("user-agent") ?? null;

    await serviceQuery(
      `insert into audit_logs
         (organization_id, user_id, action, entity_type, entity_id, diff, ip_address, user_agent)
       values ($1, $2, $3, $4, $5, $6, $7::inet, $8)`,
      [
        event.organizationId,
        event.userId,
        event.action,
        event.entityType ?? null,
        event.entityId ?? null,
        event.diff ? JSON.stringify(event.diff) : null,
        ip,
        ua,
      ],
    );
  } catch (err) {
    console.warn("audit write failed", { action: event.action, err: String(err) });
  }
}
