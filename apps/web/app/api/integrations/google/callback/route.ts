import { NextResponse } from "next/server";
import { withTenant } from "@/lib/db";
import { encryptToken } from "@/lib/crypto";
import { exchangeCodeForTokens, fetchGoogleUser, verifyState } from "@/lib/google-oauth";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface State { org: string; usr: string; iat: number }

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = verifyState<State>(url.searchParams.get("state"));
  const err = url.searchParams.get("error");

  if (err) return finish({ ok: false, error: err });
  if (!code || !state) return finish({ ok: false, error: "bad_state" });
  // 10-minute freshness window on the state token.
  if (Date.now() - state.iat > 10 * 60_000) return finish({ ok: false, error: "state_expired" });

  const tokens = await exchangeCodeForTokens(code);
  const profile = await fetchGoogleUser(tokens.access_token);

  const expiresAt = new Date(Date.now() + Math.max(0, tokens.expires_in - 30) * 1000);
  const encAccess = encryptToken(tokens.access_token);
  const encRefresh = encryptToken(tokens.refresh_token ?? "");

  await withTenant({ organizationId: state.org, userId: state.usr }, async (c) => {
    const insInt = await c.query<{ id: string }>(
      `insert into integrations (organization_id, provider, display_name, status, external_account_id, metadata)
       values ($1, 'google', $2, 'connected', $3, $4::jsonb)
       on conflict (organization_id, provider, external_account_id)
         do update set status = 'connected', display_name = excluded.display_name, metadata = excluded.metadata
       returning id`,
      [
        state.org,
        profile?.email ?? "Google Workspace",
        profile?.email ?? null,
        JSON.stringify({ name: profile?.name ?? null, scopes: tokens.scope.split(" ") }),
      ],
    );
    const integrationId = insInt.rows[0].id;

    await c.query(
      `insert into integration_credentials
         (integration_id, organization_id, encrypted_access_token, encrypted_refresh_token,
          token_type, scopes, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7)
       on conflict (integration_id) do update set
         encrypted_access_token = excluded.encrypted_access_token,
         encrypted_refresh_token = coalesce(excluded.encrypted_refresh_token, integration_credentials.encrypted_refresh_token),
         token_type = excluded.token_type,
         scopes = excluded.scopes,
         expires_at = excluded.expires_at,
         updated_at = now()`,
      [
        integrationId,
        state.org,
        encAccess,
        encRefresh,
        tokens.token_type,
        tokens.scope.split(" "),
        expiresAt,
      ],
    );
  });

  await recordAudit({
    organizationId: state.org,
    userId: state.usr,
    action: "integration.connect",
    entityType: "integrations",
    diff: { provider: "google", account: profile?.email ?? null },
  });

  return finish({ ok: true, provider: "google", email: profile?.email ?? null });
}

function finish(result: { ok: boolean; provider?: string; email?: string | null; error?: string }) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const u = new URL("/dashboard/integrations", base);
  for (const [k, v] of Object.entries(result)) if (v != null) u.searchParams.set(k, String(v));
  return NextResponse.redirect(u);
}
