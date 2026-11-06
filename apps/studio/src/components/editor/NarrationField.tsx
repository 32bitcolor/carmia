"use client";

import type { Narration } from "@courseforge/schema";
import { AudioLines, Circle, Loader2, Mic, Sparkles, Square, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { blockScript } from "@/lib/narration-script";
import { uploadFile } from "@/lib/upload";
import type { FormOps } from "./SchemaForm";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Plain text (blank lines between paragraphs) ⇄ the transcript's rich text. */
const toHtml = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
const toText = (html?: string) =>
  (html ?? "")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/p>\s*<p>/g, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const btn = "btn-ghost h-8 flex-1 border border-dashed border-line px-2 text-[12.5px]";

type Mode = null | "choose" | "record" | "ai";

/**
 * Block narration in the inspector (like Rise's block audio): upload a file,
 * record with the microphone, or create it with an AI voice when the server
 * has a text-to-speech service. Then choose where the player sits and write
 * (or keep) the transcript.
 */
export function NarrationField({ courseId, narration, content, ops }: { courseId: string; narration?: Narration; content: unknown; ops: FormOps }) {
  const [mode, setMode] = useState<Mode>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tts, setTts] = useState<{ enabled: boolean; voices: string[] } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(toText(narration?.transcript));
  useEffect(() => setDraft(toText(narration?.transcript)), [narration?.transcript]);
  useEffect(() => {
    fetch(`/api/courses/${courseId}/narration`)
      .then((r) => (r.ok ? r.json() : { enabled: false, voices: [] }))
      .then(setTts)
      .catch(() => setTts({ enabled: false, voices: [] }));
  }, [courseId]);

  const set = (n: Partial<Narration> & { src: string }) => {
    ops.set(["narration"], { position: narration?.position ?? "bottom", ...(narration?.transcript && { transcript: narration.transcript }), ...n });
    setMode(null);
  };
  const upload = async (f?: File | null) => {
    if (!f) return;
    setBusy(true);
    setError("");
    try {
      const r = await uploadFile(f);
      set({ src: r.src, source: "upload" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    }
    setBusy(false);
  };

  return (
    <div className="space-y-2.5">
      <input ref={file} type="file" accept="audio/*,.mp3,.m4a,.ogg,.oga,.wav,.weba" className="hidden" aria-label="Upload narration audio" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ""))} />
      {narration ? (
        <>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- the transcript is edited right below */}
          <audio controls src={narration.src} className="h-9 w-full" aria-label="Narration preview" />
          <div role="radiogroup" aria-label="Narration player position" className="flex rounded-lg bg-black/[0.05] p-0.5">
            {(["top", "bottom"] as const).map((p) => (
              <button key={p} type="button" role="radio" aria-checked={narration.position === p} onClick={() => ops.set(["narration", "position"], p)} className={`h-7 flex-1 rounded-md text-[12px] font-semibold transition ${narration.position === p ? "bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>
                {p === "top" ? "Player above" : "Player below"}
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-[12px] font-semibold text-ink-2">Transcript</span>
            <textarea
              rows={4}
              className="w-full rounded-md border border-line bg-white px-2 py-1.5 text-[13px] leading-snug"
              placeholder="What the narration says. Learners who can't hear it read this."
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => ops.set(["narration", "transcript"], draft.trim() ? toHtml(draft) : undefined)}
            />
            {!draft.trim() && <span className="block text-[12px] text-amber-700">Add a transcript so everyone can follow the narration.</span>}
          </label>
          <div className="flex gap-1.5">
            <button type="button" className={btn} aria-expanded={!!mode} onClick={() => setMode(mode ? null : "choose")} disabled={busy}>
              <AudioLines size={14} /> Replace…
            </button>
            <button type="button" className="btn-ghost h-8 px-2 text-[12.5px] text-red-700 hover:bg-red-50" onClick={() => ops.set(["narration"], undefined)}>
              <Trash2 size={14} /> Remove
            </button>
          </div>
        </>
      ) : null}
      {(!narration || mode) && (
        <div className="flex gap-1.5">
          <button type="button" className={btn} disabled={busy} onClick={() => file.current?.click()}>
            {busy && !mode ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Upload
          </button>
          <button type="button" className={btn} disabled={busy} aria-pressed={mode === "record"} onClick={() => setMode(mode === "record" && narration ? null : "record")}>
            <Mic size={14} /> Record
          </button>
          <button
            type="button"
            className={btn}
            // Disabled only once the server says there's no voice service (no flicker while it answers).
            disabled={busy || tts?.enabled === false}
            aria-pressed={mode === "ai"}
            title={tts?.enabled === false ? "Your administrator can connect a text-to-speech service for AI voices" : "Create it with an AI voice"}
            onClick={() => tts?.enabled && setMode("ai")}
          >
            <Sparkles size={14} /> AI voice
          </button>
        </div>
      )}
      {mode === "record" && <Recorder onDone={(f) => (setMode(null), upload(f).then(() => ops.set(["narration", "source"], "record")))} onCancel={() => setMode(null)} />}
      {mode === "ai" && tts?.enabled && (
        <AiVoice
          courseId={courseId}
          voices={tts.voices}
          script={toText(narration?.transcript) || blockScript(content)}
          onDone={(src, voice, text) => set({ src, source: "ai", voice, transcript: toHtml(text) })}
          onCancel={() => setMode(null)}
        />
      )}
      {error && (
        <p role="alert" className="text-[12px] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/** Record from the microphone: start, stop, listen back, use it. */
function Recorder({ onDone, onCancel }: { onDone: (f: File) => void; onCancel: () => void }) {
  const [state, setState] = useState<"idle" | "recording" | "done">("idle");
  const [error, setError] = useState("");
  const [secs, setSecs] = useState(0);
  const [take, setTake] = useState<{ file: File; url: string } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  useEffect(() => {
    if (state !== "recording") return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);
  useEffect(() => () => {
    rec.current?.stream.getTracks().forEach((t) => t.stop());
    if (take) URL.revokeObjectURL(take.url);
  }, [take]);

  const start = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const type = r.mimeType.split(";")[0] || "audio/webm";
        const ext = type === "audio/mp4" ? "m4a" : type === "audio/ogg" ? "ogg" : "weba";
        const file = new File(chunks, `narration.${ext}`, { type });
        setTake({ file, url: URL.createObjectURL(file) });
        setState("done");
      };
      rec.current = r;
      r.start();
      setSecs(0);
      setState("recording");
    } catch {
      setError("Couldn't use the microphone. Allow microphone access in your browser and try again.");
    }
  };
  return (
    <div className="space-y-2 rounded-lg border border-line p-2.5">
      {state === "recording" ? (
        <button type="button" className="btn h-9 w-full bg-red-600 text-white hover:bg-red-700" onClick={() => rec.current?.stop()}>
          <Square size={13} fill="currentColor" /> Stop · {fmt(secs)}
        </button>
      ) : (
        <button type="button" className="btn-ghost h-9 w-full border border-line" onClick={start}>
          <Circle size={13} className="text-red-600" fill="currentColor" /> {state === "done" ? "Record again" : "Start recording"}
        </button>
      )}
      {state === "recording" && (
        <p className="text-[12px] text-ink-3" role="status">
          Recording…
        </p>
      )}
      {take && state === "done" && (
        <>
          {/* eslint-disable-next-line jsx-a11y/media-has-caption -- a take to listen back to before using it */}
          <audio controls src={take.url} className="h-9 w-full" aria-label="Your recording" />
          <div className="flex justify-end gap-1.5">
            <button type="button" className="btn-ghost h-8 px-2.5 text-[12.5px]" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" className="btn-primary h-8 px-3 text-[12.5px]" onClick={() => onDone(take.file)}>
              Use recording
            </button>
          </div>
        </>
      )}
      {state === "idle" && (
        <button type="button" className="text-[12px] text-ink-3 hover:text-ink" onClick={onCancel}>
          Cancel
        </button>
      )}
      {error && (
        <p role="alert" className="text-[12px] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

/** Create narration with an AI voice: edit the script (it becomes the transcript), pick a voice. */
function AiVoice({ courseId, voices, script, onDone, onCancel }: { courseId: string; voices: string[]; script: string; onDone: (src: string, voice: string, text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(script);
  const [voice, setVoice] = useState(voices[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const create = async () => {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/courses/${courseId}/narration`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, voice }) }).catch(() => null);
    const d = (await r?.json().catch(() => null)) as { src?: string; voice?: string; error?: string } | null;
    setBusy(false);
    if (!r?.ok || !d?.src) return setError(d?.error ?? "Couldn't create the narration.");
    onDone(d.src, d.voice ?? voice, text);
  };
  return (
    <div className="space-y-2 rounded-lg border border-line p-2.5">
      <label className="block space-y-1">
        <span className="text-[12px] font-semibold text-ink-2">Script</span>
        <textarea rows={5} className="w-full rounded-md border border-line bg-white px-2 py-1.5 text-[13px] leading-snug" value={text} onChange={(e) => setText(e.target.value)} />
        <span className="block text-[11.5px] text-ink-3">It becomes the transcript too. {text.length.toLocaleString()} / 4,000 characters.</span>
      </label>
      <label className="block space-y-1">
        <span className="text-[12px] font-semibold text-ink-2">Voice</span>
        <select aria-label="Voice" className="h-8 w-full rounded-md border border-line bg-white px-2 text-[13px] capitalize" value={voice} onChange={(e) => setVoice(e.target.value)}>
          {voices.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <div className="flex justify-end gap-1.5">
        <button type="button" className="btn-ghost h-8 px-2.5 text-[12.5px]" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" className="btn-primary h-8 px-3 text-[12.5px]" onClick={create} disabled={busy || !text.trim() || text.length > 4000}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {busy ? "Creating…" : "Create narration"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[12px] text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
