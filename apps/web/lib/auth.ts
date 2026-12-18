import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase/server";
import { serviceQuery } from "./db";

export type OrgRole = "owner" | "admin" | "manager" | "employee" | "analyst";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string | null;
}

export interface Membership {
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  role: OrgRole;
}

/**
 * Resolve the authenticated user from the Supabase auth cookie.
 * Returns null if not signed in.
 *
 * Dev shortcut: when DEV_AUTO_LOGIN=1 and a `dev_user_id` cookie is set, trust
 * that id instead of Supabase. The /api/dev/login route provisions the cookie
 * and seeds the user+org. Never enable this in production.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  if (process.env.DEV_AUTO_LOGIN === "1") {
    const { cookies } = await import("next/headers");
    const jar = await cookies();
    const devId = jar.get("dev_user_id")?.value;
    if (devId) {
      const rows = await serviceQuery<{ id: string; email: string; full_name: string | null }>(
        "select id, email, full_name from users where id = $1",
        [devId],
      );
      if (rows[0]) {
        return { id: rows[0].id, email: rows[0].email, fullName: rows[0].full_name };
      }
    }
  }

  const sb = await supabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;

  // The Supabase user id doubles as our users.id (insert-on-first-sign-in handled in /api/auth/sync).
  return {
    id: user.id,
    email: user.email ?? "",
    fullName: (user.user_metadata?.full_name as string | undefined) ?? null,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  return u;
}

export async function getMemberships(userId: string): Promise<Membership[]> {
  const rows = await serviceQuery<{
    organization_id: string;
    slug: string;
    name: string;
    role: OrgRole;
  }>(
    `select o.id as organization_id, o.slug, o.name, m.role
       from organization_members m
       join organizations o on o.id = m.organization_id
      where m.user_id = $1 and o.deleted_at is null
      order by m.joined_at`,
    [userId],
  );
  return rows.map((r) => ({
    organizationId: r.organization_id,
    organizationSlug: r.slug,
    organizationName: r.name,
    role: r.role,
  }));
}

/**
 * Resolve the active organization for the current request:
 *  - falls back to the first membership
 *  - 403s if the user isn't a member
 *
 * Call this in every tenant-scoped page/route before touching data.
 */
export async function requireActiveOrg(orgSlug?: string): Promise<{ user: SessionUser; membership: Membership }> {
  const user = await requireUser();
  const memberships = await getMemberships(user.id);
  if (memberships.length === 0) redirect("/onboarding");

  const active = orgSlug
    ? memberships.find((m) => m.organizationSlug === orgSlug)
    : memberships[0];
  if (!active) redirect("/onboarding");

  return { user, membership: active };
}

const ROLE_RANK: Record<OrgRole, number> = {
  analyst: 1,
  employee: 2,
  manager: 3,
  admin: 4,
  owner: 5,
};

export function requireRole(role: OrgRole, minimum: OrgRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}
