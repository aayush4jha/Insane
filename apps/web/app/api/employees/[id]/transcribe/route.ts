import { NextResponse } from "next/server";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 25 * 1024 * 1024; // OpenAI Whisper audio limit

/**
 * Transcribe an uploaded audio clip in the caller's own browser language.
 * Sends the clip to the agent service, which forwards it to its configured
 * STT provider (currently OpenAI Whisper).
 *
 * The agent service answers 503 `{error:"transcription_disabled"}` when no
 * provider key is configured — the browser surfaces that directly.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: employeeId } = await params;
  const { user, membership } = await requireActiveOrg();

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

  const form = await req.formData();
  const file = form.get("file");
  const language = (form.get("language") as string | null) ?? "en";
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "no_audio_file" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "audio_too_large", limit_bytes: MAX_BYTES }, { status: 413 });
  }

  const agentUrl = process.env.AGENT_SERVICE_URL ?? "http://localhost:8001";
  const secret = process.env.AGENT_SERVICE_SHARED_SECRET ?? "";
  if (!secret) {
    return NextResponse.json(
      { error: "agent_service_misconfigured" },
      { status: 500 },
    );
  }

  const fd = new FormData();
  fd.append("file", file, file.name || "clip.webm");
  fd.append("language", language);
  fd.append("organization_id", membership.organizationId);
  fd.append("employee_id", employeeId);
  fd.append("user_id", user.id);

  let upstream: Response;
  try {
    upstream = await fetch(`${agentUrl}/v1/transcribe`, {
      method: "POST",
      headers: { "x-agent-key": secret },
      body: fd,
    });
  } catch (e) {
    return NextResponse.json({ error: "agent_service_unreachable", detail: String(e) }, { status: 502 });
  }

  const body = await upstream.json().catch(() => ({}));
  if (!upstream.ok) {
    return NextResponse.json(
      body?.error ? body : { error: "transcription_failed", detail: body },
      { status: upstream.status },
    );
  }
  return NextResponse.json(body);
}
