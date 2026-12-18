"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Volume2, VolumeX, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createRecognition, speak, stopSpeaking, supportsBrowserSTT, supportsBrowserTTS } from "@/lib/voice";

interface Msg { role: "user" | "assistant" | "tool"; content: string }

type MicState = "idle" | "listening" | "recording" | "transcribing" | "unsupported";

export default function ChatPanel({ employeeId }: { employeeId: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [mic, setMic] = useState<MicState>("idle");
  const [micError, setMicError] = useState<string | null>(null);
  const [lang, setLang] = useState("en-US");
  const [ttsOn, setTtsOn] = useState(false);

  const scrollerRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<ReturnType<typeof createRecognition>>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const baseTextRef = useRef<string>("");       // text in the input before mic started
  const browserSttRef = useRef<boolean | null>(null);

  // Decide on mount which input path we'll use.
  useEffect(() => {
    browserSttRef.current = supportsBrowserSTT();
    if (!browserSttRef.current && !("MediaRecorder" in window)) {
      setMic("unsupported");
    }
  }, []);

  // Clean up any open mic / recognition when leaving the page.
  useEffect(() => () => {
    recRef.current?.abort();
    mediaRecRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    stopSpeaking();
  }, []);

  async function send(e?: React.FormEvent, overrideText?: string) {
    e?.preventDefault();
    const text = (overrideText ?? input).trim();
    if (!text || streaming) return;
    setInput("");
    baseTextRef.current = "";
    const next = [...messages, { role: "user" as const, content: text }, { role: "assistant" as const, content: "" }];
    setMessages(next);
    setStreaming(true);

    try {
      const res = await fetch(`/api/employees/${employeeId}/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages: next
            .filter((m) => m.role !== "assistant" || m.content)
            .map(({ role, content }) => ({ role, content })),
        }),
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
      if (ttsOn && acc) speak(acc, lang);
    } finally {
      setStreaming(false);
    }
  }

  // ---- Voice input: browser-native path (SpeechRecognition) ----

  function startBrowserSTT() {
    setMicError(null);
    const rec = createRecognition(lang);
    if (!rec) {
      setMicError("Speech recognition unavailable in this browser.");
      return;
    }
    baseTextRef.current = input;
    let finalThisSession = "";
    rec.onresult = (evt) => {
      let interim = "";
      for (let i = 0; i < evt.results.length; i++) {
        const r = evt.results[i];
        const t = r[0].transcript;
        if (r.isFinal) finalThisSession += t;
        else interim += t;
      }
      const joined = [baseTextRef.current, finalThisSession, interim].filter(Boolean).join(" ").trim();
      setInput(joined);
    };
    rec.onerror = (e) => {
      setMicError(`Mic error: ${e.error}`);
      setMic("idle");
    };
    rec.onend = () => {
      recRef.current = null;
      setMic("idle");
    };
    recRef.current = rec;
    rec.start();
    setMic("listening");
  }

  function stopBrowserSTT() {
    recRef.current?.stop();
  }

  // ---- Voice input: MediaRecorder → /api/.../transcribe fallback ----

  async function startRecording() {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const rec = new MediaRecorder(stream, { mimeType: pickMime() });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => { if (ev.data.size) chunksRef.current.push(ev.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (!chunksRef.current.length) { setMic("idle"); return; }
        const blob = new Blob(chunksRef.current, { type: rec.mimeType });
        await transcribeAndInsert(blob);
      };
      mediaRecRef.current = rec;
      rec.start();
      setMic("recording");
    } catch (e) {
      setMicError(`Mic denied or unavailable: ${(e as Error).message}`);
    }
  }

  function stopRecording() {
    mediaRecRef.current?.stop();
    mediaRecRef.current = null;
  }

  async function transcribeAndInsert(blob: Blob) {
    setMic("transcribing");
    const fd = new FormData();
    const ext = blob.type.includes("webm") ? "webm" : blob.type.includes("ogg") ? "ogg" : "mp4";
    fd.append("file", blob, `clip.${ext}`);
    fd.append("language", lang.split("-")[0]);
    try {
      const res = await fetch(`/api/employees/${employeeId}/transcribe`, { method: "POST", body: fd });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setMicError(err.error === "transcription_disabled"
          ? "Server-side transcription needs OPENAI_API_KEY set on the agent host."
          : `Transcription failed: ${err.error ?? res.statusText}`);
        return;
      }
      const { text } = await res.json() as { text: string };
      const combined = [baseTextRef.current, text].filter(Boolean).join(" ").trim();
      baseTextRef.current = "";
      setInput(combined);
    } finally {
      setMic("idle");
    }
  }

  function toggleMic() {
    if (streaming) return;
    if (mic === "listening") return stopBrowserSTT();
    if (mic === "recording") return stopRecording();
    if (mic === "transcribing") return;
    if (browserSttRef.current) startBrowserSTT();
    else startRecording();
  }

  const micDisabled = mic === "unsupported" || streaming;
  const micLabel =
    mic === "listening" ? "Listening…"
    : mic === "recording" ? "Recording…"
    : mic === "transcribing" ? "Transcribing…"
    : mic === "unsupported" ? "Mic unsupported"
    : "Hold to talk";

  return (
    <div>
      <div
        ref={scrollerRef}
        className="h-80 overflow-y-auto border rounded-md p-4 space-y-3 bg-muted/20 text-sm"
      >
        {messages.length === 0 && (
          <div className="text-muted-foreground text-center py-12">
            Say hi to test this employee. Type or use the mic.
          </div>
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

      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            className="h-7 rounded-md border bg-background px-2 text-xs"
            disabled={mic === "listening" || mic === "recording"}
            aria-label="Language"
          >
            <option value="en-US">English (US)</option>
            <option value="en-IN">English (India)</option>
            <option value="hi-IN">हिन्दी (India)</option>
          </select>
          {supportsBrowserTTS() && (
            <button
              type="button"
              onClick={() => { if (ttsOn) stopSpeaking(); setTtsOn((v) => !v); }}
              className={cn(
                "inline-flex items-center gap-1 h-7 px-2 rounded-md border bg-background hover:bg-accent",
                ttsOn && "bg-accent text-accent-foreground"
              )}
              title="Speak replies aloud"
            >
              {ttsOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
              Read aloud
            </button>
          )}
          {!browserSttRef.current && mic !== "unsupported" && (
            <span className="inline-flex items-center gap-1" title="Browser STT unavailable; audio will upload for Whisper transcription.">
              <Upload className="h-3 w-3" /> Server STT
            </span>
          )}
        </div>
        {micError && <span className="text-destructive">{micError}</span>}
      </div>

      <form onSubmit={send} className="mt-2 flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={mic === "listening" || mic === "recording" ? micLabel : "Type a message… or tap the mic"}
          className="flex-1 h-10 rounded-md border bg-background px-3 text-sm"
          disabled={streaming}
        />
        <Button
          type="button"
          variant={mic === "listening" || mic === "recording" ? "destructive" : "outline"}
          size="icon"
          onClick={toggleMic}
          disabled={micDisabled}
          aria-label={micLabel}
          title={micLabel}
          className={cn((mic === "listening" || mic === "recording") && "animate-pulse")}
        >
          {mic === "unsupported" ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
        <Button disabled={streaming || !input.trim()}>
          {streaming ? "Thinking…" : "Send"}
        </Button>
      </form>
    </div>
  );
}

function pickMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const c of candidates) {
    if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(c)) return c;
  }
  return "";
}
