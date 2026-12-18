import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { requireActiveOrg } from "@/lib/auth";
import { withTenant } from "@/lib/db";
import { putOrgFile } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 25 * 1024 * 1024;

const EXT_TO_MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  html: "text/html",
  htm: "text/html",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
};

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: knowledgeBaseId } = await params;
  const { user, membership } = await requireActiveOrg();

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "no_file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "too_large", limit_bytes: MAX_BYTES }, { status: 413 });

  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  const mime = file.type || EXT_TO_MIME[ext] || "application/octet-stream";
  if (!(ext in EXT_TO_MIME)) return NextResponse.json({ error: "unsupported_type", ext }, { status: 400 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const checksum = createHash("sha256").update(bytes).digest("hex");

  const stored = await putOrgFile(membership.organizationId, file.name, bytes);

  const documentId = await withTenant(
    { organizationId: membership.organizationId, userId: user.id },
    async (c) => {
      // Verify KB belongs to this org (RLS already guarantees, but also catches bad id).
      const kb = await c.query(
        "select 1 from knowledge_bases where id = $1 and organization_id = $2",
        [knowledgeBaseId, membership.organizationId],
      );
      if (kb.rowCount === 0) throw new Error("kb_not_found");

      const r = await c.query<{ id: string }>(
        `insert into documents
           (organization_id, knowledge_base_id, source, title, storage_key, mime_type,
            size_bytes, status, checksum, created_by, local_path)
         values ($1, $2, 'upload', $3, $4, $5, $6, 'pending', $7, $8, $9)
         returning id`,
        [
          membership.organizationId, knowledgeBaseId, file.name,
          stored.storageKey, mime, stored.size, checksum, user.id,
          stored.absolutePath,
        ],
      );
      return r.rows[0].id;
    },
  );

  // Kick off ingest on the agent service. Awaited so the user sees "Ready" on return;
  // for larger files move this to a background job.
  const agentUrl = process.env.AGENT_SERVICE_URL ?? "http://localhost:8001";
  const secret = process.env.AGENT_SERVICE_SHARED_SECRET ?? "";
  let ready = false;
  try {
    const r = await fetch(`${agentUrl}/v1/ingest`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-agent-key": secret },
      body: JSON.stringify({
        organization_id: membership.organizationId,
        document_id: documentId,
        file_path: stored.absolutePath,
        mime_type: mime,
        user_id: user.id,
      }),
    });
    if (r.ok) {
      const j = await r.json();
      ready = !!j.ok && (j.chunks ?? 0) > 0;
    }
  } catch {
    // Non-fatal: ingest can be retried.
  }

  return NextResponse.json({ id: documentId, ready });
}
