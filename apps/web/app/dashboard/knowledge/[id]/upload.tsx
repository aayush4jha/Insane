"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Upload } from "lucide-react";

type RowState = { name: string; status: "uploading" | "queued" | "ready" | "failed"; error?: string };

export default function UploadForm({ knowledgeBaseId }: { knowledgeBaseId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<RowState[]>([]);

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    const started: RowState[] = Array.from(files).map((f) => ({ name: f.name, status: "uploading" as const }));
    setRows((prev) => [...started, ...prev]);

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const idx = i;
      try {
        const fd = new FormData();
        fd.append("file", f);
        const res = await fetch(`/api/knowledge-bases/${knowledgeBaseId}/documents`, {
          method: "POST",
          body: fd,
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          setRows((cur) => cur.map((r, j2) => j2 === idx ? { ...r, status: "failed", error: j.error ?? res.statusText } : r));
          continue;
        }
        const body = await res.json();
        setRows((cur) => cur.map((r, j2) => j2 === idx ? { ...r, status: body.ready ? "ready" : "queued" } : r));
      } catch (e) {
        setRows((cur) => cur.map((r, j2) => j2 === idx ? { ...r, status: "failed", error: String(e) } : r));
      }
    }
    router.refresh();
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.html,.htm,.txt,.md,.csv"
        className="hidden"
        onChange={(e) => handleFiles(e.currentTarget.files)}
      />
      <Button type="button" onClick={() => inputRef.current?.click()} className="gap-2">
        <Upload className="h-4 w-4" /> Choose files
      </Button>
      {rows.length > 0 && (
        <ul className="mt-4 text-sm space-y-1">
          {rows.map((r, i) => (
            <li key={i} className="flex items-center justify-between py-1 border-b last:border-0">
              <span className="truncate pr-4">{r.name}</span>
              <span className={
                r.status === "ready" ? "text-emerald-600" :
                r.status === "failed" ? "text-destructive" :
                "text-muted-foreground"
              }>
                {r.status === "uploading" ? "Uploading…"
                : r.status === "queued" ? "Processing…"
                : r.status === "ready" ? "Ready"
                : `Failed: ${r.error ?? ""}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
