"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

interface Msg { role: "user" | "assistant" | "tool"; content: string }

export default function ChatPanel({ employeeId }: { employeeId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const scrollerRef = useRef<HTMLDivElement>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || streaming) return;
    setInput("");
    const next = [...messages, { role: "user" as const, content: text }, { role: "assistant" as const, content: "" }];
    setMessages(next);
    setStreaming(true);

    try {
      const res = await fetch(`/api/employees/${employeeId}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.filter((m) => m.role !== "assistant" || m.content).map(({ role, content }) => ({ role, content })) }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({}));
        setMessages((m) => {
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: `Error: ${err.error ?? res.statusText}` };
          return copy;
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setMessages((m) => {
          const copy = [...m];
          copy[copy.length - 1] = { role: "assistant", content: acc };
          return copy;
        });
        scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight });
      }
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div>
      <div
        ref={scrollerRef}
        className="h-80 overflow-y-auto border rounded-md p-4 space-y-3 bg-muted/20 text-sm"
      >
        {messages.length === 0 && (
          <div className="text-muted-foreground text-center py-12">Say hi to test this employee.</div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex"}>
            <div
              className={
                m.role === "user"
                  ? "bg-primary text-primary-foreground rounded-lg px-3 py-2 max-w-[80%]"
                  : "bg-background border rounded-lg px-3 py-2 max-w-[80%] whitespace-pre-wrap"
              }
            >
              {m.content || (streaming && m.role === "assistant" ? "…" : "")}
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="mt-3 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Type a message…"
          className="flex-1 h-10 rounded-md border bg-background px-3 text-sm"
          disabled={streaming}
        />
        <Button disabled={streaming || !input.trim()}>{streaming ? "Thinking…" : "Send"}</Button>
      </form>
    </div>
  );
}
