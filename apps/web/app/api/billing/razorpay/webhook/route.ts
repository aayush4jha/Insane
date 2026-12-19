import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { verifyWebhookSignature } from "@/lib/razorpay";
import { recordAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Razorpay webhook endpoint. Source of truth for subscription state.
 * Must read the RAW request body for signature verification — any JSON
 * re-serialization changes the bytes and breaks the HMAC.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  const sig = req.headers.get("x-razorpay-signature");
  if (!verifyWebhookSignature(raw, sig)) {
    return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  }

  let evt: {
    event: string;
    payload?: {
      payment?: { entity?: { id: string; status: string; amount: number; order_id: string; notes?: Record<string, string> } };
      order?: { entity?: { id: string; notes?: Record<string, string> } };
    };
  };
  try { evt = JSON.parse(raw); } catch { return NextResponse.json({ error: "bad_json" }, { status: 400 }); }

  const payment = evt.payload?.payment?.entity;
  const notes = payment?.notes ?? evt.payload?.order?.entity?.notes ?? {};
  const organizationId = notes["organization_id"];
  const planCode = notes["plan_code"];

  if (!organizationId) {
    // Still 200 so Razorpay doesn't retry forever — unknown but not an error we can recover from here.
    return NextResponse.json({ ok: true, skipped: "no_org_in_notes" });
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    if (evt.event === "payment.captured" || evt.event === "order.paid") {
      if (planCode) {
        const plan = await client.query<{ id: string; monthly_price_inr: number }>(
          "select id, monthly_price_inr from plans where code = $1", [planCode],
        );
        if (plan.rows[0]) {
          await client.query(
            `update subscriptions
                set plan_id = $1, status = 'active',
                    current_period_start = now(),
                    current_period_end = now() + interval '30 days',
                    provider = 'razorpay',
                    provider_subscription_id = $2,
                    updated_at = now()
              where organization_id = $3`,
            [plan.rows[0].id, payment?.id ?? null, organizationId],
          );
          if (payment?.id) {
            await client.query(
              `insert into invoices
                 (organization_id, amount_inr, status, provider_invoice_id, paid_at)
               values ($1, $2, 'paid', $3, now())
               on conflict do nothing`,
              [organizationId, plan.rows[0].monthly_price_inr, payment.id],
            );
          }
        }
      }
    } else if (evt.event === "payment.failed") {
      await client.query(
        "update subscriptions set status = 'past_due', updated_at = now() where organization_id = $1",
        [organizationId],
      );
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    console.error("razorpay webhook", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  } finally {
    client.release();
  }

  await recordAudit({
    organizationId, userId: null,
    action: `billing.webhook.${evt.event}`,
    entityType: "subscription",
    diff: { event: evt.event, payment_id: payment?.id ?? null, plan_code: planCode ?? null },
  });
  return NextResponse.json({ ok: true });
}
