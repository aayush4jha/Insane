import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { MARKETPLACE_TEMPLATES } from "@/app/dashboard/marketplace/page";

export async function POST(req: Request) {
  const { user, membership } = await requireActiveOrg();
  const form = await req.formData();
  const code = String(form.get("template_code") ?? "");
  const tmpl = MARKETPLACE_TEMPLATES.find((t) => t.code === code);
  if (!tmpl) return NextResponse.json({ error: "unknown_template" }, { status: 400 });

  const employeeId = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      // Enforce plan limit: max_employees.
      const planLimit = await c.query<{ max_employees: number | null; count: number }>(`
        select coalesce((p.limits->>'max_employees')::int, null) as max_employees,
               (select count(*)::int from ai_employees e
                  where e.organization_id = $1 and e.status != 'archived') as count
          from subscriptions s join plans p on p.id = s.plan_id
         where s.organization_id = $1
      `, [membership.organizationId]);

      const limit = planLimit.rows[0]?.max_employees;
      const count = planLimit.rows[0]?.count ?? 0;
      if (limit != null && count >= limit) {
        throw new Error("plan_limit_reached");
      }

      const empRes = await c.query<{ id: string }>(`
        insert into ai_employees (organization_id, name, role, department, description, template_code, status, created_by)
        values ($1, $2, $3, $4, $5, $6, 'draft', $7)
        returning id
      `, [
        membership.organizationId, tmpl.name, tmpl.role, tmpl.department,
        tmpl.role, tmpl.code, user.id,
      ]);
      const empId = empRes.rows[0].id;

      const verRes = await c.query<{ id: string }>(`
        insert into employee_versions (employee_id, version_number, instructions, model, temperature, max_tokens, created_by)
        values ($1, 1, $2, $3, 0.3, 2048, $4)
        returning id
      `, [
        empId,
        tmpl.instructions,
        process.env.DEFAULT_CHAT_MODEL ?? "anthropic/claude-sonnet-5-5",
        user.id,
      ]);

      await c.query(
        "update ai_employees set current_version_id = $1 where id = $2",
        [verRes.rows[0].id, empId],
      );

      return empId;
    },
  ).catch((e) => {
    if ((e as Error).message === "plan_limit_reached") return null;
    throw e;
  });

  if (!employeeId) {
    return NextResponse.redirect(new URL("/dashboard/billing?reason=plan_limit", req.url), 303);
  }
  await recordAudit({
    organizationId: membership.organizationId, userId: user.id,
    action: "employee.from_template", entityType: "ai_employee", entityId: employeeId,
    diff: { template_code: tmpl.code },
  });
  return NextResponse.redirect(new URL(`/dashboard/employees/${employeeId}`, req.url), 303);
}
