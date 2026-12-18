import { NextResponse } from "next/server";
import { pool, serviceQuery } from "@/lib/db";

/**
 * DEV ONLY. Gated by DEV_AUTO_LOGIN=1.
 *
 * Creates a fixed demo user + organization if they don't exist, then sets a
 * dev_user_id cookie that `getSessionUser()` trusts. This bypasses Supabase
 * entirely so you can click around the dashboard before wiring real auth.
 *
 * Refuses when the flag is off, so this cannot be hit in a real deployment.
 */
export async function GET(req: Request) {
  if (process.env.DEV_AUTO_LOGIN !== "1") {
    return NextResponse.json({ error: "disabled" }, { status: 404 });
  }

  const DEV_USER_ID = "00000000-0000-0000-0000-00000000de01";
  const DEV_EMAIL = "dev@workforce.local";
  const DEV_ORG_SLUG = "demo";

  // Upsert user.
  await serviceQuery(
    `insert into users (id, email, full_name) values ($1, $2, 'Demo Owner')
     on conflict (id) do nothing`,
    [DEV_USER_ID, DEV_EMAIL],
  );

  // Ensure org + membership + trial subscription.
  const client = await pool.connect();
  try {
    await client.query("begin");
    const existing = await client.query<{ id: string }>(
      "select id from organizations where slug = $1",
      [DEV_ORG_SLUG],
    );
    let orgId: string;
    if (existing.rowCount && existing.rows[0]) {
      orgId = existing.rows[0].id;
    } else {
      const r = await client.query<{ id: string }>(
        `insert into organizations (slug, name, industry, country)
         values ($1, 'Demo Workspace', 'SaaS / Software', 'IN') returning id`,
        [DEV_ORG_SLUG],
      );
      orgId = r.rows[0].id;
      await client.query(
        `insert into subscriptions (organization_id, plan_id, status, trial_ends_at)
         select $1, p.id, 'trialing', now() + interval '14 days'
           from plans p where p.code = 'starter'`,
        [orgId],
      );
    }
    await client.query(
      `insert into organization_members (organization_id, user_id, role, joined_at)
       values ($1, $2, 'owner', now())
       on conflict do nothing`,
      [orgId, DEV_USER_ID],
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    console.error(e);
    return NextResponse.json({ error: "server_error", detail: String(e) }, { status: 500 });
  } finally {
    client.release();
  }

  const res = NextResponse.redirect(new URL("/dashboard", req.url));
  res.cookies.set("dev_user_id", DEV_USER_ID, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
