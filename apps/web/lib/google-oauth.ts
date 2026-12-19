import { createHmac, randomBytes } from "node:crypto";

/**
 * Google OAuth 2.0 (Authorization Code flow with offline access).
 *
 * Scopes requested are the union of Gmail + Calendar so one connect covers
 * both tools. We force prompt=consent + access_type=offline so Google always
 * returns a refresh token on the first authorization.
 */

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export function googleOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function redirectUri(): string {
  const explicit = process.env.GOOGLE_OAUTH_REDIRECT;
  if (explicit) return explicit;
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base}/api/integrations/google/callback`;
}

/**
 * Build a signed state token so we can validate the OAuth callback belongs to
 * this org without round-tripping through the session. Body is url-safe base64.
 */
export function signState(payload: Record<string, unknown>): string {
  const secret = requireStateSecret();
  const body = Buffer.from(JSON.stringify({ ...payload, nonce: randomBytes(8).toString("hex") }))
    .toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verifyState<T = Record<string, unknown>>(token: string | null): T | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = createHmac("sha256", requireStateSecret()).update(body).digest("base64url");
  if (expected.length !== mac.length) return null;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ mac.charCodeAt(i);
  if (diff !== 0) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T; }
  catch { return null; }
}

function requireStateSecret(): string {
  const s = process.env.OAUTH_STATE_SECRET ?? process.env.APP_ENCRYPTION_KEY;
  if (!s) throw new Error("OAUTH_STATE_SECRET or APP_ENCRYPTION_KEY missing");
  return s;
}

export function buildAuthorizeUrl(state: string): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id", requireEnv("GOOGLE_CLIENT_ID"));
  u.searchParams.set("redirect_uri", redirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GOOGLE_SCOPES.join(" "));
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  return u.toString();
}

export interface GoogleTokenSet {
  access_token: string;
  refresh_token?: string;
  expires_in: number;      // seconds
  scope: string;
  id_token?: string;
  token_type: string;
}

export async function exchangeCodeForTokens(code: string): Promise<GoogleTokenSet> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: requireEnv("GOOGLE_CLIENT_ID"),
      client_secret: requireEnv("GOOGLE_CLIENT_SECRET"),
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }).toString(),
  });
  if (!r.ok) throw new Error(`google token exchange ${r.status}: ${(await r.text()).slice(0, 400)}`);
  return r.json() as Promise<GoogleTokenSet>;
}

export async function refreshAccessToken(refreshToken: string): Promise<GoogleTokenSet> {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: requireEnv("GOOGLE_CLIENT_ID"),
      client_secret: requireEnv("GOOGLE_CLIENT_SECRET"),
      grant_type: "refresh_token",
    }).toString(),
  });
  if (!r.ok) throw new Error(`google refresh ${r.status}: ${(await r.text()).slice(0, 400)}`);
  return r.json() as Promise<GoogleTokenSet>;
}

/** Pull basic profile (email + name) from the id_token-adjacent userinfo endpoint. */
export async function fetchGoogleUser(accessToken: string): Promise<{ email: string; name?: string } | null> {
  const r = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!r.ok) return null;
  const j = await r.json() as { email?: string; name?: string };
  if (!j.email) return null;
  return { email: j.email, name: j.name };
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} missing`);
  return v;
}
