import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";

const Body = z.object({
  welcome_message: z.string().min(1).max(500).optional(),
  accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  allowed_origins: z.array(z.string().url()).max(50).optional(),
  enabled: z.boolean().optional(),
  rate_limit_per_minute: z.number().int().min(1).max(120).optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });

  const updated = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const setClauses: string[] = [];
      const args: unknown[] = [];
      let i = 1;
      for (const [k, v] of Object.entries(parsed.data)) {
        setClauses.push(`${k} = $${i}`);
        args.push(v);
        i++;
      }
      if (setClauses.length === 0) return false;
      args.push(id, membership.organizationId);
      const r = await c.query(
        `update widgets set ${setClauses.join(", ")}
          where employee_id = $${i} and organization_id = $${i + 1}`,
        args,
      );
      return (r.rowCount ?? 0) > 0;
    },
  );
  if (!updated) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
