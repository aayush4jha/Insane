import { Pool, type PoolClient } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __pgPool: Pool | undefined;
}

export const pool =
  globalThis.__pgPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
  });

if (process.env.NODE_ENV !== "production") globalThis.__pgPool = pool;

export type TenantContext = { organizationId: string; userId: string };

/**
 * Run a callback inside a transaction with per-request `app.organization_id`
 * and `app.user_id` session variables set so RLS policies apply.
 *
 * Every tenant-scoped query from app routes must go through this.
 */
export async function withTenant<T>(
  ctx: TenantContext,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.organization_id', $1, true)", [ctx.organizationId]);
    await client.query("select set_config('app.user_id', $1, true)", [ctx.userId]);
    const result = await fn(client);
    await client.query("commit");
    return result;
  } catch (err) {
    await client.query("rollback").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Service-role query — bypasses RLS. Use ONLY for:
 *  - the background agent worker that already authorizes requests itself
 *  - migrations and admin scripts
 *  - looking up a user's org memberships before a tenant context exists
 *
 * Never expose service-role results directly to a browser client.
 */
export async function serviceQuery<T = unknown>(sql: string, params: unknown[] = []) {
  const res = await pool.query<T extends Record<string, unknown> ? T : Record<string, unknown>>(sql, params);
  return res.rows as unknown as T[];
}
