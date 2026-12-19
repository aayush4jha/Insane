import { redirect } from "next/navigation";
import { getSessionUser, type SessionUser } from "./auth";

/**
 * Platform admins (us, not customers) manage every org on the platform. We
 * identify them via PLATFORM_ADMIN_EMAILS: a comma-separated allow-list in
 * env. Rotate the list to add/remove platform operators.
 */

function allowedEmails(): Set<string> {
  const raw = process.env.PLATFORM_ADMIN_EMAILS ?? "";
  return new Set(
    raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  );
}

export function isPlatformAdmin(user: SessionUser | null): boolean {
  if (!user?.email) return false;
  return allowedEmails().has(user.email.toLowerCase());
}

export async function requirePlatformAdmin(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!isPlatformAdmin(user)) redirect("/dashboard");
  return user!;
}
