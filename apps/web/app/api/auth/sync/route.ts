import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { serviceQuery } from "@/lib/db";

/**
 * Called from the browser right after sign-up / sign-in.
 * Idempotent: upserts the Supabase user into our `users` table so FKs
 * (created_by, invited_by, owner_user_id…) resolve.
 */
export async function POST() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  await serviceQuery(
    `insert into users (id, email, full_name)
     values ($1, $2, $3)
     on conflict (id) do update set email = excluded.email, updated_at = now()`,
    [user.id, user.email ?? "", (user.user_metadata?.full_name as string | undefined) ?? null],
  );

  return NextResponse.json({ ok: true });
}
