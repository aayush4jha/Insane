"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface WhatsAppNumber {
  id: string;
  phone_number_id: string;
  display_phone_number: string | null;
  verify_token: string;
  enabled: boolean;
  has_access_token: boolean;
}

export default function WhatsAppForm({
  employeeId,
  existing,
}: {
  employeeId: string;
  existing: WhatsAppNumber | null;
}) {
  const router = useRouter();
  const [phoneNumberId, setPhoneNumberId] = useState(existing?.phone_number_id ?? "");
  const [displayPhone, setDisplayPhone] = useState(existing?.display_phone_number ?? "");
  const [verifyToken, setVerifyToken] = useState(existing?.verify_token ?? randomToken());
  const [accessToken, setAccessToken] = useState("");
  const [enabled, setEnabled] = useState(existing?.enabled ?? true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await fetch(`/api/employees/${employeeId}/whatsapp`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          phone_number_id: phoneNumberId.trim(),
          display_phone_number: displayPhone.trim() || null,
          verify_token: verifyToken.trim(),
          access_token: accessToken.trim() || null,
          enabled,
        }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError(d?.error ?? `save failed (${r.status})`);
        return;
      }
      setAccessToken("");
      router.refresh();
    });
  }

  function disconnect() {
    if (!confirm("Disconnect this WhatsApp number? Inbound messages will stop routing here.")) return;
    start(async () => {
      const r = await fetch(`/api/employees/${employeeId}/whatsapp`, { method: "DELETE" });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setError(d?.error ?? `delete failed (${r.status})`);
        return;
      }
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">2. Paste your Meta credentials</CardTitle>
        <CardDescription>
          Find these in Meta for Developers under WhatsApp → API Setup. The access token is stored for outbound replies.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="pnid">Phone number ID</Label>
              <Input id="pnid" required value={phoneNumberId} onChange={(e) => setPhoneNumberId(e.target.value)} placeholder="1234567890123456" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="display">Display phone (optional)</Label>
              <Input id="display" value={displayPhone} onChange={(e) => setDisplayPhone(e.target.value)} placeholder="+91 98765 43210" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="verify">Verify token</Label>
            <Input id="verify" required value={verifyToken} onChange={(e) => setVerifyToken(e.target.value)} />
            <p className="text-xs text-muted-foreground">Paste this exact value into Meta's webhook verify-token field.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="access">Access token {existing?.has_access_token && <span className="text-xs text-muted-foreground">(leave blank to keep the stored one)</span>}</Label>
            <Input id="access" type="password" value={accessToken} onChange={(e) => setAccessToken(e.target.value)} placeholder="EAAG…" />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <input id="enabled" type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <Label htmlFor="enabled" className="font-normal">Receive and reply to messages on this number</Label>
          </div>
          {error && <div className="text-sm text-red-600">{error}</div>}
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Saving…" : existing ? "Update" : "Connect"}</Button>
            {existing && (
              <Button type="button" variant="outline" onClick={disconnect} disabled={pending}>Disconnect</Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function randomToken(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined") crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}
