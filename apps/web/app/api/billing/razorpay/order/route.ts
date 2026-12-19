import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg, requireRole } from "@/lib/auth";
import { pool } from "@/lib/db";
import { createRazorpayOrder, isRazorpayConfigured } from "@/lib/razorpay";
import { recordAudit } from "@/lib/audit";

const Body = z.object({ plan_code: z.enum(["starter", "growth", "business"]) });

export async function POST(req: Request) {
  const { user, membership } = await requireActiveOrg();
  if (!requireRole(membership.role, "admin")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!isRazorpayConfigured()) {
    return NextResponse.json(
      { error: "razorpay_not_configured",
        detail: "Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in env to enable checkout." },
      { status: 503 },
    );
  }

  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const client = await pool.connect();
  try {
    const planRes = await client.query<{ id: string; monthly_price_inr: number }>(
      "select id, monthly_price_inr from plans where code = $1 and active = true",
      [parsed.data.plan_code],
    );
    const plan = planRes.rows[0];
    if (!plan) return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
    if (plan.monthly_price_inr <= 0) return NextResponse.json({ error: "contact_sales" }, { status: 400 });

    const order = await createRazorpayOrder({
      amountPaise: plan.monthly_price_inr * 100,
      receipt: `wf-${membership.organizationId.slice(0, 8)}-${Date.now()}`,
      notes: {
        organization_id: membership.organizationId,
        plan_code: parsed.data.plan_code,
        user_id: user.id,
      },
    });

    await recordAudit({
      organizationId: membership.organizationId, userId: user.id,
      action: "billing.order.create", entityType: "razorpay_order", entityId: order.id,
      diff: { plan_code: parsed.data.plan_code, amount_inr: plan.monthly_price_inr },
    });

    return NextResponse.json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: process.env.RAZORPAY_KEY_ID,
      plan_code: parsed.data.plan_code,
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "server_error", detail: String(e) }, { status: 500 });
  } finally {
    client.release();
  }
}
