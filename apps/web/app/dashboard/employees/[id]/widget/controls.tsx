"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface Widget {
  welcome_message: string;
  accent_color: string;
  allowed_origins: string[];
  enabled: boolean;
  rate_limit_per_minute: number;
}

export default function WidgetControls({
  employeeId,
  widget,
}: { employeeId: string; widget: Widget }) {
  const router = useRouter();
  const [state, setState] = useState(widget);
  const [originsRaw, setOriginsRaw] = useState(widget.allowed_origins.join(", "));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    setBusy(true); setMsg(null);
    const origins = originsRaw
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await fetch(`/api/employees/${employeeId}/widget`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...state, allowed_origins: origins }),
    });
    setBusy(false);
    if (res.ok) {
      setMsg("Saved.");
      router.refresh();
    } else {
      const j = await res.json().catch(() => ({}));
      setMsg(`Error: ${j.error ?? res.statusText}`);
    }
  }

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Settings</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div>
          <label className="text-sm font-medium">Welcome message</label>
          <Input
            value={state.welcome_message}
            onChange={(e) => setState({ ...state, welcome_message: e.target.value })}
          />
        </div>
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium">Accent color</label>
          <input
            type="color"
            value={state.accent_color}
            onChange={(e) => setState({ ...state, accent_color: e.target.value })}
            className="h-9 w-16 border rounded cursor-pointer"
          />
          <code className="text-xs text-muted-foreground">{state.accent_color}</code>
        </div>
        <div>
          <label className="text-sm font-medium">Allowed origins</label>
          <Input
            value={originsRaw}
            onChange={(e) => setOriginsRaw(e.target.value)}
            placeholder="https://acmerealty.in, https://staging.acmerealty.in"
          />
          <p className="text-xs text-muted-foreground mt-1">
            Comma-separated. Blank = allow any origin (don't ship this to prod).
          </p>
        </div>
        <div>
          <label className="text-sm font-medium">Rate limit (per minute per visitor)</label>
          <Input
            type="number"
            value={state.rate_limit_per_minute}
            onChange={(e) => setState({ ...state, rate_limit_per_minute: Number(e.target.value) || 1 })}
            min={1}
            max={120}
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id="enabled"
            checked={state.enabled}
            onChange={(e) => setState({ ...state, enabled: e.target.checked })}
          />
          <label htmlFor="enabled" className="text-sm">Widget enabled</label>
        </div>

        <div className="flex items-center gap-2 pt-2">
          <Button onClick={save} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          {msg && <span className="text-xs text-muted-foreground">{msg}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
