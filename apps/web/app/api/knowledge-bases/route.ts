import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";

export async function POST(req: Request) {
  const { user, membership } = await requireActiveOrg();
  const id = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query<{ id: string }>(`
        insert into knowledge_bases (organization_id, name, created_by)
        values ($1, 'Untitled collection', $2)
        returning id
      `, [membership.organizationId, user.id]);
      return r.rows[0].id;
    },
  );
  return NextResponse.redirect(new URL(`/dashboard/knowledge/${id}`, req.url), 303);
}
