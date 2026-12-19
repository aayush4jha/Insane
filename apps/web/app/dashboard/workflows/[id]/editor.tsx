"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface Props {
  id: string;
  status: "draft" | "active" | "paused";
  initialGraph: unknown;
}

export default function WorkflowEditor({ id, status, initialGraph }: Props) {
  const router = useRouter();
  const [text, setText] = useState(() => JSON.stringify(initialGraph, null, 2));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [currentStatus, setCurrentStatus] = useState(status);

  async function save() {
    let parsed: unknown;
    try { parsed = JSON.parse(text); }
    catch (e) { setMsg({ ok: false, text: `invalid JSON: ${(e as Error).message}` }); return; }
    start(async () => {
      const r = await fetch(`/api/workflows/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ graph: parsed }),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setMsg({ ok: false, text: `save failed: ${JSON.stringify(d).slice(0, 300)}` });
        return;
      }
      setMsg({ ok: true, text: "Saved — new version published." });
      router.refresh();
    });
  }

  function setStatus(next: "draft" | "active" | "paused") {
    start(async () => {
      const r = await fetch(`/api/workflows/${id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (r.ok) { setCurrentStatus(next); router.refresh(); }
    });
  }

  function runNow() {
    const payloadStr = window.prompt('Trigger payload JSON (optional)', '{}') ?? '{}';
    let payload: unknown = {};
    try { payload = JSON.parse(payloadStr); }
    catch { setMsg({ ok: false, text: "invalid trigger payload JSON" }); return; }
    start(async () => {
      const r = await fetch(`/api/workflows/${id}/run`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payload }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setMsg({ ok: false, text: `run failed: ${d.error ?? r.status}` }); return; }
      setMsg({
        ok: d.status === "succeeded",
        text: `run ${d.status}${d.error ? ` — ${d.error}` : ""} (${String(d.executionId).slice(0, 8)})`,
      });
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Graph</CardTitle>
        <CardDescription>
          Linear list of <code>{`{id, type, config}`}</code> steps. Supported types:
          <code> log</code>, <code>http.request</code>, <code>agent.ask</code>, <code>sleep</code>.
          Use <code>{"{{path.to.value}}"}</code> to reference prior output or <code>trigger.*</code>.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <textarea
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={16}
          className="w-full font-mono text-xs bg-muted/30 border rounded p-3"
        />
        {msg && (
          <div className={`text-sm ${msg.ok ? "text-emerald-600" : "text-red-600"}`}>{msg.text}</div>
        )}
        <div className="flex items-center gap-2 flex-wrap">
          <Button onClick={save} disabled={pending}>Save version</Button>
          <Button onClick={runNow} variant="outline" disabled={pending || currentStatus !== "active"}>
            Run now
          </Button>
          {currentStatus === "draft" || currentStatus === "paused" ? (
            <Button onClick={() => setStatus("active")} variant="outline" disabled={pending}>Activate</Button>
          ) : (
            <Button onClick={() => setStatus("paused")} variant="outline" disabled={pending}>Pause</Button>
          )}
          <span className="text-xs text-muted-foreground ml-auto">
            Save a version before activating. &quot;Run now&quot; requires an active workflow with a current version.
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
