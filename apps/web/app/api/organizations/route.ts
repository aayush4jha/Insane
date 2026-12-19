import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

const Body = z.object({
  name: z.string().min(2).max(80),
  industry: z.string().optional(),
  country: z.string().length(2).optional(),
});

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 48);
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });
  }
  const { name, industry, country } = parsed.data;

  const baseSlug = slugify(name) || "org";
  const client = await pool.connect();
  try {
    await client.query("begin");

    // Ensure the user row exists (idempotent, in case /auth/sync was skipped).
    await client.query(
      `insert into users (id, email) values ($1, $2)
       on conflict (id) do nothing`,
      [user.id, user.email],
    );

    // Pick a unique slug.
    let slug = baseSlug;
    for (let i = 0; i < 50; i++) {
      const r = await client.query("select 1 from organizations where slug = $1", [slug]);
      if (r.rowCount === 0) break;
      slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
    }

    const orgRes = await client.query<{ id: string }>(
      `insert into organizations (slug, name, industry, country)
       values ($1, $2, $3, coalesce($4, 'IN')) returning id`,
      [slug, name, industry ?? null, country ?? null],
    );
    const orgId = orgRes.rows[0].id;

    await client.query(
      `insert into organization_members (organization_id, user_id, role, joined_at)
       values ($1, $2, 'owner', now())`,
      [orgId, user.id],
    );

    // Start the trial. Caller doesn't need to pass a plan — default to starter.
    await client.query(
      `insert into subscriptions (organization_id, plan_id, status, trial_ends_at)
       select $1, p.id, 'trialing', now() + interval '14 days'
         from plans p where p.code = 'starter'`,
      [orgId],
    );

    await client.query("commit");
    await recordAudit({
      organizationId: orgId, userId: user.id,
      action: "organization.create", entityType: "organization", entityId: orgId,
      diff: { name, slug, industry, country },
    });
    return NextResponse.json({ id: orgId, slug }, { status: 201 });
  } catch (e) {
    await client.query("rollback");
    console.error(e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  } finally {
    client.release();
  }
}
