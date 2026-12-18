import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  messages: z.array(z.object({
    role: z.enum(["user", "assistant", "system"]),
    content: z.string().max(10_000),
  })).min(1).max(50),
  conversation_id: z.string().uuid().optional(),
});

/**
 * Streams a chat response from the Python agent service.
 * This route verifies the caller's org membership, forwards the request with
 * a signed shared secret, and pipes the agent's SSE/text stream back to the
 * browser.  LLM keys never leave the agent service.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: employeeId } = await params;
  const { user, membership } = await requireActiveOrg();

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body", issues: parsed.error.issues }, { status: 400 });
  }

  // Verify the caller can see this employee.
  const ok = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      const r = await c.query(
        "select 1 from ai_employees where id = $1 and organization_id = $2",
        [employeeId, membership.organizationId],
      );
      return r.rowCount === 1;
    },
  );
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const agentUrl = process.env.AGENT_SERVICE_URL ?? "http://localhost:8001";
  const secret = process.env.AGENT_SERVICE_SHARED_SECRET ?? "";
  if (!secret) {
    return NextResponse.json(
      { error: "agent_service_misconfigured", detail: "AGENT_SERVICE_SHARED_SECRET not set" },
      { status: 500 },
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${agentUrl}/v1/chat`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-agent-key": secret,
      },
      body: JSON.stringify({
        organization_id: membership.organizationId,
        user_id: user.id,
        employee_id: employeeId,
        conversation_id: parsed.data.conversation_id,
        channel: "internal",
        messages: parsed.data.messages,
      }),
    });
  } catch (e) {
    return NextResponse.json(
      { error: "agent_service_unreachable", detail: String(e) },
      { status: 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => "");
    return NextResponse.json(
      { error: "agent_service_error", status: upstream.status, detail },
      { status: 502 },
    );
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-cache",
      "x-accel-buffering": "no",
    },
  });
}
