"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface KBRow { id: string; name: string; assigned: boolean }

export default function KBPicker({ employeeId, kbs }: { employeeId: string; kbs: KBRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(kbs);
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(kb: KBRow) {
    setBusy(kb.id);
    const res = await fetch(`/api/employees/${employeeId}/knowledge/${kb.id}`, {
      method: kb.assigned ? "DELETE" : "POST",
    });
    setBusy(null);
    if (res.ok) {
      setRows((r) => r.map((x) => x.id === kb.id ? { ...x, assigned: !kb.assigned } : x));
      router.refresh();
    }
  }

  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No knowledge collections yet. Create one from <a href="/dashboard/knowledge" className="underline">Knowledge Base</a>.
      </p>
    );
  }

  return (
    <ul className="space-y-2">
      {rows.map((kb) => (
        <li key={kb.id} className="flex items-center justify-between p-3 border rounded-md">
          <span>{kb.name}</span>
          <button
            onClick={() => toggle(kb)}
            disabled={busy === kb.id}
            className={
              kb.assigned
                ? "text-sm text-destructive hover:underline"
                : "text-sm text-foreground font-medium hover:underline"
            }
          >
            {busy === kb.id ? "…" : kb.assigned ? "Remove" : "Assign"}
          </button>
        </li>
      ))}
    </ul>
  );
}
