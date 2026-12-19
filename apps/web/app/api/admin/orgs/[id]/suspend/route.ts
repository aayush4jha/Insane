import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/platform-admin";
import { serviceQuery } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const admin = await requirePlatformAdmin();
  const { id } = await params;
  const rows = await serviceQuery<{ id: string }>(
    `update organizations set deleted_at = coalesce(deleted_at, now()) where id = $1 returning id`,
    [id],
  );
  if (rows.length === 0) return NextResponse.json({ error: "not_found" }, { status: 404 });
  await recordAudit({
    organizationId: id,
    userId: admin.id,
    action: "platform.org.suspend",
    entityType: "organizations",
    entityId: id,
  });
  return NextResponse.json({ ok: true });
}
