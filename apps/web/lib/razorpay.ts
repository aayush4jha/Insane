import { createHmac } from "node:crypto";

/**
 * Razorpay helpers — REST only, no SDK.
 *
 * Razorpay webhook signature = HMAC_SHA256(secret, body) hex, sent as
 *   X-Razorpay-Signature. Verify with a timing-safe comparison.
 *
 * Checkout flow:
 *   1. /api/billing/razorpay/order creates a server-side order.
 *   2. Browser opens Razorpay Checkout.js with the order id.
 *   3. On payment, Razorpay fires a webhook with the subscription state;
 *      /api/billing/razorpay/webhook verifies signature and upgrades the plan.
 *   4. Browser is redirected back to /dashboard/billing?paid=1 for UX.
 */

export function isRazorpayConfigured(): boolean {
  return !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export async function createRazorpayOrder(args: {
  amountPaise: number;
  currency?: "INR";
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; status: string; amount: number; currency: string }> {
  const keyId = process.env.RAZORPAY_KEY_ID!;
  const secret = process.env.RAZORPAY_KEY_SECRET!;
  const auth = Buffer.from(`${keyId}:${secret}`).toString("base64");

  const r = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      authorization: `Basic ${auth}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      amount: args.amountPaise,
      currency: args.currency ?? "INR",
      receipt: args.receipt,
      notes: args.notes ?? {},
    }),
  });
  if (!r.ok) throw new Error(`razorpay order create ${r.status}: ${await r.text()}`);
  return r.json();
}

/**
 * Verify webhook signature. `body` must be the raw request body (no JSON parse).
 */
export function verifyWebhookSignature(body: string, signatureHeader: string | null): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signatureHeader) return false;
  const expected = createHmac("sha256", secret).update(body).digest("hex");
  if (expected.length !== signatureHeader.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signatureHeader.charCodeAt(i);
  return diff === 0;
}

/**
 * Verify a payment_id was really issued for an order_id. Client sends back
 * (razorpay_order_id, razorpay_payment_id, razorpay_signature) after
 * Checkout.js resolves. The signature is HMAC_SHA256(secret, order_id+"|"+payment_id).
 */
export function verifyPaymentSignature(args: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  const expected = createHmac("sha256", secret)
    .update(`${args.orderId}|${args.paymentId}`)
    .digest("hex");
  if (expected.length !== args.signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ args.signature.charCodeAt(i);
  return diff === 0;
}
