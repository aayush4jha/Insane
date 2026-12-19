import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg, requireRole } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

const Body = z.object({ decision: z.enum(["approved", "rejected"]) });

/**
 * Decide on a pending approval. Owner/admin/manager only — analysts and
 * ordinary employees must not green-light an irreversible tool call for an
 * agent they don't own.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  if (!requireRole(membership.role, "manager")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const ok = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query(
        `update approval_requests
            set status = $1, decided_at = now(), decided_by = $2
          where id = $3 and organization_id = $4 and status = 'pending'`,
        [parsed.data.decision, user.id, id, membership.organizationId],
      );
      return (r.rowCount ?? 0) > 0;
    },
  );
  if (!ok) return NextResponse.json({ error: "not_found_or_already_decided" }, { status: 404 });
  await recordAudit({
    organizationId: membership.organizationId, userId: user.id,
    action: `approval.${parsed.data.decision}`, entityType: "approval_request", entityId: id,
  });
  return NextResponse.json({ ok: true });
}
