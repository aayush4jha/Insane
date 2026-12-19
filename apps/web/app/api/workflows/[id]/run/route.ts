import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { recordAudit } from "@/lib/audit";
import { runWorkflow } from "@/lib/workflow-executor";

export const runtime = "nodejs";

const Body = z.object({ payload: z.record(z.unknown()).optional() });

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { user, membership } = await requireActiveOrg();
  if (!(membership.role === "owner" || membership.role === "admin" || membership.role === "manager")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  const payload = parsed.success ? parsed.data.payload : undefined;

  try {
    const result = await runWorkflow({
      organizationId: membership.organizationId,
      workflowId: id,
      triggerSource: "manual",
      triggerPayload: payload,
    });
    await recordAudit({
      organizationId: membership.organizationId,
      userId: user.id,
      action: "workflow.run",
      entityType: "workflows",
      entityId: id,
      diff: { executionId: result.executionId, status: result.status },
    });
    return NextResponse.json(result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const status = msg === "workflow_not_found" ? 404 : msg === "workflow_not_active" ? 409 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
