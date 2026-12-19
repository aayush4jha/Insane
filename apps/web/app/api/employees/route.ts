import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

const Body = z.object({
  name: z.string().min(2).max(80),
  role: z.string().min(2).max(120),
  department: z.string().max(80).optional().nullable(),
  instructions: z.string().min(10).max(20_000),
  model: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
  max_tokens: z.number().int().min(64).max(16_384).optional(),
});

export async function POST(req: Request) {
  const { user, membership } = await requireActiveOrg();
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });
  }
  const b = parsed.data;

  try {
    const id = await withTenant(
      { organizationId: membership.organizationId, userId: user.id },
      async (c) => {
        const planRow = await c.query<{ max_employees: number | null; count: number }>(`
          select coalesce((p.limits->>'max_employees')::int, null) as max_employees,
                 (select count(*)::int from ai_employees e
                    where e.organization_id = $1 and e.status != 'archived') as count
            from subscriptions s join plans p on p.id = s.plan_id
           where s.organization_id = $1
        `, [membership.organizationId]);
        const limit = planRow.rows[0]?.max_employees;
        const count = planRow.rows[0]?.count ?? 0;
        if (limit != null && count >= limit) throw new Error("plan_limit_reached");

        const empRes = await c.query<{ id: string }>(`
          insert into ai_employees (organization_id, name, role, department, description, status, created_by)
          values ($1, $2, $3, $4, $5, 'draft', $6)
          returning id
        `, [membership.organizationId, b.name, b.role, b.department ?? null, b.role, user.id]);
        const empId = empRes.rows[0].id;

        const verRes = await c.query<{ id: string }>(`
          insert into employee_versions (employee_id, version_number, instructions, model, temperature, max_tokens, created_by)
          values ($1, 1, $2, $3, $4, $5, $6)
          returning id
        `, [
          empId, b.instructions,
          b.model ?? process.env.DEFAULT_CHAT_MODEL ?? "anthropic/claude-sonnet-5-5",
          b.temperature ?? 0.3, b.max_tokens ?? 2048, user.id,
        ]);
        await c.query("update ai_employees set current_version_id = $1 where id = $2", [verRes.rows[0].id, empId]);
        return empId;
      },
    );
    await recordAudit({
      organizationId: membership.organizationId, userId: user.id,
      action: "employee.create", entityType: "ai_employee", entityId: id,
      diff: { name: b.name, role: b.role },
    });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) {
    if ((e as Error).message === "plan_limit_reached") {
      return NextResponse.json({ error: "plan_limit_reached" }, { status: 402 });
    }
    console.error(e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
