"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export default function NewWorkflowButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        disabled={pending}
        onClick={() => {
          const name = window.prompt("Workflow name");
          if (!name) return;
          start(async () => {
            setErr(null);
            const r = await fetch("/api/workflows", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ name }),
            });
            if (!r.ok) { setErr(`create failed (${r.status})`); return; }
            const { id } = await r.json() as { id: string };
            router.push(`/dashboard/workflows/${id}`);
          });
        }}
      >
        {pending ? "Creating…" : "New workflow"}
      </Button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}
