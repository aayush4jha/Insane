import { NextResponse } from "next/server";
import { pool, serviceQuery } from "@/lib/db";
import { sendWhatsAppText, verifyMetaSignature } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * WhatsApp Cloud API webhook. Single endpoint handles both verification
 * (GET hub.challenge) and incoming events (POST). Each configured number
 * carries its own verify_token so multiple orgs can safely share one
 * host-level webhook URL.
 */

export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge") ?? "";

  if (mode !== "subscribe" || !token) {
    return new Response("bad verify request", { status: 400 });
  }

  // Match the token against any configured number.
  const rows = await serviceQuery<{ id: string }>(
    "select id from whatsapp_numbers where verify_token = $1 and enabled = true limit 1",
    [token],
  );
  if (rows.length === 0) return new Response("unknown verify_token", { status: 403 });
  return new Response(challenge, { status: 200, headers: { "content-type": "text/plain" } });
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "bad_signature" }, { status: 401 });
  }

  let payload: {
    entry?: Array<{
      changes?: Array<{
        value?: {
          metadata?: { phone_number_id?: string };
          messages?: Array<{
            id: string; from: string; type: string;
            text?: { body?: string };
            interactive?: { button_reply?: { title: string }; list_reply?: { title: string } };
          }>;
          contacts?: Array<{ wa_id: string; profile?: { name?: string } }>;
        };
      }>;
    }>;
  };
  try { payload = JSON.parse(raw); } catch { return NextResponse.json({ ok: true, ignored: "bad_json" }); }

  // Fire-and-forget each inbound message; don't block Meta's webhook retry timer.
  (async () => {
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const v = change.value;
        if (!v?.messages?.length) continue;
        const phoneNumberId = v.metadata?.phone_number_id;
        if (!phoneNumberId) continue;

        const num = (await serviceQuery<{
          organization_id: string; employee_id: string;
          access_token_encrypted: Buffer | null;
        }>(
          `select organization_id, employee_id, access_token_encrypted
             from whatsapp_numbers where phone_number_id = $1 and enabled = true`,
          [phoneNumberId],
        ))[0];
        if (!num) continue;

        for (const msg of v.messages) {
          const text = msg.text?.body
            ?? msg.interactive?.button_reply?.title
            ?? msg.interactive?.list_reply?.title
            ?? "";
          if (!text) continue;

          const contactName = v.contacts?.find((c) => c.wa_id === msg.from)?.profile?.name;
          try { await handleInbound({
            organizationId: num.organization_id,
            employeeId: num.employee_id,
            phoneNumberId,
            accessTokenEncrypted: num.access_token_encrypted,
            from: msg.from,
            contactName,
            text,
            externalMessageId: msg.id,
          }); } catch (e) { console.error("inbound handler", e); }
        }
      }
    }
  })();

  return NextResponse.json({ ok: true });
}

async function handleInbound(args: {
  organizationId: string;
  employeeId: string;
  phoneNumberId: string;
  accessTokenEncrypted: Buffer | null;
  from: string;
  contactName?: string;
  text: string;
  externalMessageId: string;
}) {
  const client = await pool.connect();
  let conversationId: string;
  try {
    await client.query("begin");
    await client.query("select set_config('app.organization_id', $1, true)", [args.organizationId]);
    // Find or create a conversation keyed on (employee, external_id=from).
    const existing = await client.query<{ id: string }>(
      `select id from conversations
        where organization_id = $1 and employee_id = $2
          and channel = 'whatsapp' and external_id = $3
          and status = 'open'
        order by last_message_at desc limit 1`,
      [args.organizationId, args.employeeId, args.from],
    );
    if (existing.rows[0]) {
      conversationId = existing.rows[0].id;
    } else {
      const inserted = await client.query<{ id: string }>(
        `insert into conversations
           (organization_id, employee_id, channel, external_id, contact_name, contact_identifier)
         values ($1, $2, 'whatsapp', $3, $4, $3) returning id`,
        [args.organizationId, args.employeeId, args.from, args.contactName ?? null],
      );
      conversationId = inserted.rows[0].id;
    }

    // Gather history (up to last 20) so the agent has context.
    const hist = await client.query<{ role: string; content: string | null }>(
      `select role, content from messages
        where conversation_id = $1 order by created_at desc limit 20`,
      [conversationId],
    );
    await client.query("commit");

    const history = hist.rows.reverse()
      .filter((r) => r.role === "user" || r.role === "assistant")
      .map((r) => ({ role: r.role as "user" | "assistant", content: r.content ?? "" }))
      .filter((m) => m.content);

    // Forward to the agent service.
    const agentUrl = process.env.AGENT_SERVICE_URL ?? "http://localhost:8001";
    const secret = process.env.AGENT_SERVICE_SHARED_SECRET ?? "";
    if (!secret) return;
    const r = await fetch(`${agentUrl}/v1/chat`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-agent-key": secret },
      body: JSON.stringify({
        organization_id: args.organizationId,
        employee_id: args.employeeId,
        conversation_id: conversationId,
        channel: "whatsapp",
        messages: [...history, { role: "user", content: args.text }],
      }),
    });
    if (!r.ok || !r.body) {
      console.error("whatsapp → agent", r.status, await r.text().catch(() => ""));
      return;
    }
    const reply = await r.text();
    if (!reply.trim()) return;

    // Send the reply back via WhatsApp. For MVP we store plaintext tokens in
    // access_token_encrypted bytea; switch to KMS-decrypt in prod.
    const accessToken = args.accessTokenEncrypted?.toString("utf8") ?? process.env.WHATSAPP_ACCESS_TOKEN ?? "";
    if (!accessToken) return;
    await sendWhatsAppText({
      phoneNumberId: args.phoneNumberId,
      accessToken,
      to: args.from,
      body: reply,
    });
  } catch (e) {
    try { await client.query("rollback"); } catch { /* no-op */ }
    console.error(e);
  } finally {
    client.release();
  }
}
