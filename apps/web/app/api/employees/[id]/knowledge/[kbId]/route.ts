import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string; kbId: string }> },
) {
  const { id, kbId } = await params;
  const { user, membership } = await requireActiveOrg();
  await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      // Both sides exist in this org? RLS protects, but the join also catches a bad id.
      const check = await c.query(`
        select
          (select 1 from ai_employees where id = $1 and organization_id = $3) as emp_ok,
          (select 1 from knowledge_bases where id = $2 and organization_id = $3) as kb_ok
      `, [id, kbId, membership.organizationId]);
      const row = check.rows[0] as { emp_ok: number | null; kb_ok: number | null };
      if (!row.emp_ok || !row.kb_ok) throw new Error("not_found");
      await c.query(
        `insert into employee_knowledge (employee_id, knowledge_base_id) values ($1, $2)
         on conflict do nothing`,
        [id, kbId],
      );
    },
  );
  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string; kbId: string }> },
) {
  const { id, kbId } = await params;
  const { user, membership } = await requireActiveOrg();
  await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      await c.query(
        "delete from employee_knowledge where employee_id = $1 and knowledge_base_id = $2",
        [id, kbId],
      );
    },
  );
  return NextResponse.json({ ok: true });
}
