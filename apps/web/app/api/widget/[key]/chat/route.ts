import { NextResponse } from "next/server";
import { z } from "zod";
import { serviceQuery } from "@/lib/db";
import { rateLimitCheck } from "@/lib/ratelimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant", "system"]),
    content: z.string().max(5_000),
  })).min(1).max(30),
  visitor_id: z.string().min(1).max(64).optional(),
});

interface WidgetRow {
  organization_id: string;
  employee_id: string;
  enabled: boolean;
  allowed_origins: string[];
  rate_limit_per_minute: number;
}

function originMatches(origin: string | null, allow: string[]): boolean {
  if (allow.length === 0) return true;          // any origin
  if (!origin) return false;
  return allow.some((a) => a.toLowerCase() === origin.toLowerCase());
}

function corsHeaders(origin: string | null, allow: string[]): HeadersInit {
  const h: Record<string, string> = {
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "600",
  };
  if (originMatches(origin, allow)) {
    h["access-control-allow-origin"] = origin ?? "*";
    h["vary"] = "Origin";
  }
  return h;
}

export async function OPTIONS(
  req: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const rows = await serviceQuery<Pick<WidgetRow, "allowed_origins">>(
    "select allowed_origins from widgets where public_key = $1 and enabled = true",
    [key],
  );
  return new NextResponse(null, {
    status: 204,
    headers: corsHeaders(req.headers.get("origin"), rows[0]?.allowed_origins ?? []),
  });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ key: string }> },
) {
  const { key } = await params;
  const origin = req.headers.get("origin");

  const rows = await serviceQuery<WidgetRow>(
    `select organization_id, employee_id, enabled, allowed_origins, rate_limit_per_minute
       from widgets where public_key = $1`,
    [key],
  );
  const w = rows[0];
  if (!w || !w.enabled) return NextResponse.json({ error: "unavailable" }, { status: 404 });
  if (!originMatches(origin, w.allowed_origins)) {
    return NextResponse.json({ error: "origin_not_allowed" }, { status: 403 });
  }

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400, headers: corsHeaders(origin, w.allowed_origins) });
  }

  // Per-visitor rate limit per widget.
  const rlKey = `widget:${key}:${parsed.data.visitor_id ?? req.headers.get("x-forwarded-for") ?? "anon"}`;
  const rl = rateLimitCheck(rlKey, w.rate_limit_per_minute, 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "rate_limited", retry_in_ms: rl.resetMs },
      { status: 429, headers: { ...corsHeaders(origin, w.allowed_origins), "retry-after": String(Math.ceil(rl.resetMs / 1000)) } },
    );
  }

  const agentUrl = process.env.AGENT_SERVICE_URL ?? "http://localhost:8001";
  const secret = process.env.AGENT_SERVICE_SHARED_SECRET ?? "";
  if (!secret) {
    return NextResponse.json({ error: "agent_misconfigured" }, { status: 500, headers: corsHeaders(origin, w.allowed_origins) });
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${agentUrl}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-agent-key": secret },
      body: JSON.stringify({
        organization_id: w.organization_id,
        employee_id: w.employee_id,
        channel: "web_chat",
        messages: parsed.data.messages,
      }),
    });
  } catch (e) {
    return NextResponse.json({ error: "agent_unreachable", detail: String(e) }, { status: 502, headers: corsHeaders(origin, w.allowed_origins) });
  }

  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text().catch(() => "");
    return NextResponse.json({ error: "agent_error", status: upstream.status, detail: text }, { status: 502, headers: corsHeaders(origin, w.allowed_origins) });
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
      ...corsHeaders(origin, w.allowed_origins),
    },
  });
}
