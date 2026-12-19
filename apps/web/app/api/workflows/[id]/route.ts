import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";

const StepSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(["log", "http.request", "agent.ask", "sleep"]),
  config: z.record(z.unknown()).default({}),
});

const Body = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(["draft", "active", "paused"]).optional(),
  graph: z.object({ steps: z.array(StepSchema).max(50) }).optional(),
});

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin" || membership.role === "manager")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });
  const b = parsed.data;

  const ok = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const wf = await c.query<{ id: string }>(
        "select id from workflows where id = $1 and organization_id = $2",
        [id, membership.organizationId],
      );
      if (!wf.rows[0]) return false;

      if (b.name !== undefined || b.description !== undefined || b.status !== undefined) {
        const sets: string[] = [];
        const argv: unknown[] = [];
        let i = 1;
        if (b.name !== undefined) { sets.push(`name = $${i++}`); argv.push(b.name); }
        if (b.description !== undefined) { sets.push(`description = $${i++}`); argv.push(b.description); }
        if (b.status !== undefined) { sets.push(`status = $${i++}`); argv.push(b.status); }
        argv.push(id);
        await c.query(`update workflows set ${sets.join(", ")} where id = $${i}`, argv);
      }

      if (b.graph) {
        const cur = await c.query<{ n: number | null }>(
          "select max(version_number) as n from workflow_versions where workflow_id = $1",
          [id],
        );
        const next = (cur.rows[0]?.n ?? 0) + 1;
        const v = await c.query<{ id: string }>(
          `insert into workflow_versions (workflow_id, version_number, graph, created_by)
           values ($1, $2, $3::jsonb, $4) returning id`,
          [id, next, JSON.stringify(b.graph), user.id],
        );
        await c.query(
          "update workflows set current_version_id = $1 where id = $2",
          [v.rows[0].id, id],
        );
      }
      return true;
    },
  );
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await recordAudit({
    organizationId: membership.organizationId,
    userId: user.id,
    action: "workflow.update",
    entityType: "workflows",
    entityId: id,
    diff: { fields: Object.keys(b) },
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const removed = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query("delete from workflows where id = $1 and organization_id = $2", [id, membership.organizationId]);
      return (r.rowCount ?? 0) > 0;
    },
  );
  if (!removed) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await recordAudit({
    organizationId: membership.organizationId,
    userId: user.id,
    action: "workflow.delete",
    entityType: "workflows",
    entityId: id,
  });
  return NextResponse.json({ ok: true });
}
