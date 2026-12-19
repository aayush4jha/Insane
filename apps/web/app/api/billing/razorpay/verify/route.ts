import { NextResponse } from "next/server";
import { z } from "zod";
import { requireActiveOrg } from "@/lib/auth";
import { pool } from "@/lib/db";
import { verifyPaymentSignature } from "@/lib/razorpay";
import { recordAudit } from "@/lib/audit";

const Body = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
  plan_code: z.enum(["starter", "growth", "business"]),
});

/**
 * Called by the browser after Razorpay Checkout.js resolves. Verifies the
 * client's signature, then upgrades the subscription to the paid plan.
 *
 * The webhook is the source of truth for recurring events; this endpoint is
 * the "complete the current browser flow so the UI reflects it immediately"
 * path. A legitimate payment is reconciled both ways.
 */
export async function POST(req: Request) {
  const { user, membership } = await requireActiveOrg();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  if (!verifyPaymentSignature({
    orderId: parsed.data.razorpay_order_id,
    paymentId: parsed.data.razorpay_payment_id,
    signature: parsed.data.razorpay_signature,
  })) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    const plan = await client.query<{ id: string; monthly_price_inr: number }>(
      "select id, monthly_price_inr from plans where code = $1",
      [parsed.data.plan_code],
    );
    if (!plan.rows[0]) {
      await client.query("rollback");
      return NextResponse.json({ error: "plan_not_found" }, { status: 404 });
    }
    await client.query(
      `update subscriptions
          set plan_id = $1, status = 'active',
              current_period_start = now(),
              current_period_end = now() + interval '30 days',
              provider = 'razorpay',
              provider_subscription_id = $2,
              updated_at = now()
        where organization_id = $3`,
      [plan.rows[0].id, parsed.data.razorpay_payment_id, membership.organizationId],
    );
    await client.query(
      `insert into invoices
         (organization_id, amount_inr, status, provider_invoice_id, paid_at)
       values ($1, $2, 'paid', $3, now())`,
      [membership.organizationId, plan.rows[0].monthly_price_inr, parsed.data.razorpay_payment_id],
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    console.error(e);
    return NextResponse.json({ error: "server_error", detail: String(e) }, { status: 500 });
  } finally {
    client.release();
  }

  await recordAudit({
    organizationId: membership.organizationId, userId: user.id,
    action: "billing.payment.verified", entityType: "subscription",
    diff: { plan_code: parsed.data.plan_code, payment_id: parsed.data.razorpay_payment_id },
  });

  return NextResponse.json({ ok: true });
}
