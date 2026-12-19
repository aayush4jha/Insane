import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      await c.query(
        "update ai_employees set status = 'active', updated_at = now() where id = $1 and organization_id = $2",
        [id, membership.organizationId],
      );
    },
  );
  await recordAudit({
    organizationId: membership.organizationId, userId: user.id,
    action: "employee.activate", entityType: "ai_employee", entityId: id,
  });
  return NextResponse.redirect(new URL(`/dashboard/employees/${id}`, req.url), 303);
}
