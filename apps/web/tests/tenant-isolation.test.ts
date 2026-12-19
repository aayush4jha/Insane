import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";

/**
 * End-to-end check that our RLS policies actually keep tenants apart.
 *
 * We do *not* exercise `app_user` here — that role is a plain user without
 * BYPASSRLS, and in dev `DATABASE_URL` points at a superuser so withTenant()
 * runs with the same session-var trick. The crucial behavior to verify is
 * that when we switch `app.organization_id` on a connection, the policies
 * limit visibility to that org only.
 */

const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const haveDb = Boolean(url);

const dbIt = haveDb ? it : it.skip;

let pool: Pool;
let orgA: string;
let orgB: string;
let empA: string;
let empB: string;
let userA: string;
let userB: string;

beforeAll(async () => {
  if (!haveDb) return;
  pool = new Pool({ connectionString: url });
  // Everything gets created via service-role (bypassrls in prod; owner in dev).
  const setup = await pool.query<{ id: string }>(
    "insert into users (email, full_name) values ($1, 'Tenant A tester') returning id",
    [`tenant-a+${Date.now()}@example.com`],
  );
  userA = setup.rows[0].id;
  const setupB = await pool.query<{ id: string }>(
    "insert into users (email, full_name) values ($1, 'Tenant B tester') returning id",
    [`tenant-b+${Date.now()}@example.com`],
  );
  userB = setupB.rows[0].id;

  const oA = await pool.query<{ id: string }>(
    "insert into organizations (slug, name) values ($1, $2) returning id",
    [`tenant-a-${Date.now()}`, "Tenant A"],
  );
  orgA = oA.rows[0].id;
  const oB = await pool.query<{ id: string }>(
    "insert into organizations (slug, name) values ($1, $2) returning id",
    [`tenant-b-${Date.now()}`, "Tenant B"],
  );
  orgB = oB.rows[0].id;

  await pool.query("insert into organization_members (organization_id, user_id, role) values ($1,$2,'owner')", [orgA, userA]);
  await pool.query("insert into organization_members (organization_id, user_id, role) values ($1,$2,'owner')", [orgB, userB]);

  const eA = await pool.query<{ id: string }>(
    "insert into ai_employees (organization_id, name, role, status) values ($1, 'Alice (A)', 'sales', 'active') returning id",
    [orgA],
  );
  empA = eA.rows[0].id;
  const eB = await pool.query<{ id: string }>(
    "insert into ai_employees (organization_id, name, role, status) values ($1, 'Bob (B)', 'support', 'active') returning id",
    [orgB],
  );
  empB = eB.rows[0].id;
}, 30_000);

afterAll(async () => {
  if (!haveDb) return;
  // Cascades clean employees + members. Users rely on no FK from users → orgs.
  await pool.query("delete from organizations where id = any($1::uuid[])", [[orgA, orgB]]);
  await pool.query("delete from users where id = any($1::uuid[])", [[userA, userB]]);
  await pool.end();
});

describe("tenant isolation (RLS)", () => {
  dbIt("each org only sees its own ai_employees when the session var is set", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      // IMPORTANT: downgrade to the app_user role so RLS actually engages.
      // In dev DATABASE_URL may be a superuser that bypasses RLS; this test
      // is only meaningful under app_user, which withTenant uses at request time.
      await client.query("set local role app_user");
      await client.query("select set_config('app.organization_id', $1, true)", [orgA]);

      const r = await client.query<{ id: string; name: string }>(
        "select id, name from ai_employees",
      );
      const ids = r.rows.map((x) => x.id);
      expect(ids).toContain(empA);
      expect(ids).not.toContain(empB);
      await client.query("rollback");
    } finally { client.release(); }
  });

  dbIt("switching organization_id flips visibility atomically", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local role app_user");

      await client.query("select set_config('app.organization_id', $1, true)", [orgB]);
      const r = await client.query<{ id: string }>("select id from ai_employees");
      expect(r.rows.map((x) => x.id)).toEqual(expect.arrayContaining([empB]));
      expect(r.rows.map((x) => x.id)).not.toContain(empA);
      await client.query("rollback");
    } finally { client.release(); }
  });

  dbIt("cross-tenant update is a no-op under RLS (WITH CHECK)", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local role app_user");
      await client.query("select set_config('app.organization_id', $1, true)", [orgA]);

      // Try to rename B's employee from A's session. RLS should hide it, so
      // affected rows = 0; even forcing by id doesn't match any visible row.
      const u = await client.query(
        "update ai_employees set name = 'HACKED' where id = $1",
        [empB],
      );
      expect(u.rowCount).toBe(0);
      await client.query("rollback");
    } finally { client.release(); }

    // Confirm name is still intact when viewed from B's session.
    const client2 = await pool.connect();
    try {
      await client2.query("begin");
      await client2.query("set local role app_user");
      await client2.query("select set_config('app.organization_id', $1, true)", [orgB]);
      const r = await client2.query<{ name: string }>(
        "select name from ai_employees where id = $1",
        [empB],
      );
      expect(r.rows[0]?.name).toBe("Bob (B)");
      await client2.query("rollback");
    } finally { client2.release(); }
  });

  dbIt("no organization_id in session means no rows visible under app_user", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("set local role app_user");
      // Deliberately do NOT set the session var.
      const r = await client.query<{ n: string }>("select count(*)::text as n from ai_employees");
      expect(r.rows[0].n).toBe("0");
      await client.query("rollback");
    } finally { client.release(); }
  });
});
