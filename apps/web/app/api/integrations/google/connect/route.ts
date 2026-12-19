import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { buildAuthorizeUrl, googleOAuthConfigured, signState } from "@/lib/google-oauth";

export const runtime = "nodejs";

export async function GET() {
  if (!googleOAuthConfigured()) {
    return NextResponse.json({ error: "google_oauth_not_configured" }, { status: 503 });
  }
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const state = signState({ org: membership.organizationId, usr: user.id, iat: Date.now() });
  return NextResponse.redirect(buildAuthorizeUrl(state));
}
