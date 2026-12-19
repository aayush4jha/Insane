import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";

const Body = z.object({
  phone_number_id: z.string().min(4).max(64),
  display_phone_number: z.string().max(32).nullable().optional(),
  verify_token: z.string().min(8).max(128),
  access_token: z.string().min(10).max(512).nullable().optional(),
  enabled: z.boolean().optional(),
});

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });
  }
  const b = parsed.data;

  const result = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const er = await c.query<{ id: string }>(
        "select id from ai_employees where id = $1 and organization_id = $2",
        [id, membership.organizationId],
      );
      if (!er.rows[0]) return { ok: false as const, status: 404, error: "employee_not_found" };

      // bytea plaintext for MVP. Production: wrap with KMS/envelope encryption.
      const tokenBytes = b.access_token ? Buffer.from(b.access_token, "utf8") : null;

      const existing = await c.query<{ id: string }>(
        "select id from whatsapp_numbers where employee_id = $1",
        [id],
      );
      if (existing.rows[0]) {
        await c.query(
          `update whatsapp_numbers
              set phone_number_id = $1,
                  display_phone_number = $2,
                  verify_token = $3,
                  enabled = coalesce($4, enabled),
                  access_token_encrypted = coalesce($5::bytea, access_token_encrypted),
                  updated_at = now()
            where employee_id = $6`,
          [
            b.phone_number_id,
            b.display_phone_number ?? null,
            b.verify_token,
            b.enabled ?? null,
            tokenBytes,
            id,
          ],
        );
      } else {
        if (!tokenBytes) return { ok: false as const, status: 400, error: "access_token_required_on_first_connect" };
        await c.query(
          `insert into whatsapp_numbers
             (organization_id, employee_id, phone_number_id, display_phone_number,
              verify_token, access_token_encrypted, enabled)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [
            membership.organizationId,
            id,
            b.phone_number_id,
            b.display_phone_number ?? null,
            b.verify_token,
            tokenBytes,
            b.enabled ?? true,
          ],
        );
      }
      return { ok: true as const };
    },
  );

  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  await recordAudit({
    organizationId: membership.organizationId,
    userId: user.id,
    action: "whatsapp.connect",
    entityType: "ai_employees",
    entityId: id,
    diff: { phone_number_id: b.phone_number_id, enabled: b.enabled ?? true },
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
      const r = await c.query("delete from whatsapp_numbers where employee_id = $1", [id]);
      return (r.rowCount ?? 0) > 0;
    },
  );
  if (!removed) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await recordAudit({
    organizationId: membership.organizationId,
    userId: user.id,
    action: "whatsapp.disconnect",
    entityType: "ai_employees",
    entityId: id,
  });

  return NextResponse.json({ ok: true });
}
