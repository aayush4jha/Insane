import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";

const Body = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
});

export async function POST(req: Request) {
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin" || membership.role === "manager")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });

  const id = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<{ id: string }>(
        `insert into workflows (organization_id, name, description, created_by)
         values ($1, $2, $3, $4) returning id`,
        [membership.organizationId, parsed.data.name, parsed.data.description ?? null, user.id],
      );
      return r.rows[0].id;
    },
  );

  await recordAudit({
    organizationId: membership.organizationId,
    userId: user.id,
    action: "workflow.create",
    entityType: "workflows",
    entityId: id,
    diff: { name: parsed.data.name },
  });
  return NextResponse.json({ id });
}
