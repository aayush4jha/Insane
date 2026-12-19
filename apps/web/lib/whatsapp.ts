import { createHmac } from "node:crypto";

/**
 * WhatsApp Cloud API (Meta) helpers.
 *
 * Webhook signature header: X-Hub-Signature-256 = "sha256=<hex>" where hex is
 * HMAC_SHA256(app_secret, raw_body). We verify with a constant-time compare.
 */

export function verifyMetaSignature(rawBody: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !header) return false;
  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  if (expected.length !== header.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return diff === 0;
}

/** Send a plain-text WhatsApp message via the Cloud API. */
export async function sendWhatsAppText(args: {
  phoneNumberId: string;
  accessToken: string;
  to: string;         // E.164 without "+" preferred by Meta
  body: string;
}): Promise<{ ok: true; messageId: string } | { ok: false; error: string }> {
  const r = await fetch(`https://graph.facebook.com/v22.0/${args.phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${args.accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: args.to,
      type: "text",
      text: { body: args.body.slice(0, 4096) },
    }),
  });
  if (!r.ok) return { ok: false, error: `whatsapp ${r.status}: ${(await r.text()).slice(0, 400)}` };
  const data = await r.json() as { messages?: Array<{ id: string }> };
  return { ok: true, messageId: data.messages?.[0]?.id ?? "unknown" };
}
