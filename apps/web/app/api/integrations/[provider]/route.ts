import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider } = await params;
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const removed = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query(
        "delete from integrations where organization_id = $1 and provider = $2",
        [membership.organizationId, provider],
      );
      return (r.rowCount ?? 0) > 0;
    },
  );
  if (!removed) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await recordAudit({
    organizationId: membership.organizationId,
    userId: user.id,
    action: "integration.disconnect",
    entityType: "integrations",
    diff: { provider },
  });
  return NextResponse.json({ ok: true });
}
