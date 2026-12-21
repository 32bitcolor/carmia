"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { CaptureFrame, type CaptureView } from "./CaptureFrame";

/**
 * Old and new screen of a recapture: side by side, or one over the other with a slider (drag to reveal the new
 * one). Then keep the new one (a new version) or discard it.
 */
export function RecaptureCompare({ current, next, captureHref }: { current: CaptureView & { name: string }; next: CaptureView; captureHref: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"side" | "slider">("side");
  const [split, setSplit] = useState(50);
  const [busy, setBusy] = useState<"keep" | "discard" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendingSrc = `/api/captures/${current.id}/render?recapture=1`;

  async function act(kind: "keep" | "discard") {
    setBusy(kind);
    setError(null);
    const r = await fetch(`/api/captures/${current.id}/recapture${kind === "keep" ? "/keep" : ""}`, { method: kind === "keep" ? "POST" : "DELETE" }).catch(() => null);
    if (!r?.ok) {
      setBusy(null);
      setError(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "That didn't work. Try again.");
      return;
    }
    router.push(captureHref);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="radiogroup" aria-label="How to compare" className="inline-flex rounded-lg border border-line bg-white p-0.5 text-sm">
          {(["side", "slider"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`rounded-md px-3 py-1.5 font-medium ${mode === m ? "bg-accent text-white" : "text-ink-2 hover:bg-canvas"}`}>
              {m === "side" ? "Side by side" : "Slider"}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-ghost h-9 border border-line" disabled={!!busy} onClick={() => act("discard")}>
            {busy === "discard" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Discard new screen
          </button>
          <button type="button" className="btn-primary h-9" disabled={!!busy} onClick={() => act("keep")}>
            {busy === "keep" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Keep new screen
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      {mode === "side" ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <figure className="space-y-1.5">
            <figcaption className="text-[13px] font-semibold text-ink-2">Now (version {current.version})</figcaption>
            <div className="overflow-hidden rounded-xl border border-line shadow-sm">
              <CaptureFrame capture={current} title={`Current screen: ${current.name}`} />
            </div>
          </figure>
          <figure className="space-y-1.5">
            <figcaption className="text-[13px] font-semibold text-ink-2">Recaptured, with its edits</figcaption>
            <div className="overflow-hidden rounded-xl border border-accent/50 shadow-sm">
              <CaptureFrame capture={next} title={`Recaptured screen: ${current.name}`} src={pendingSrc} />
            </div>
          </figure>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative overflow-hidden rounded-xl border border-line shadow-sm">
            <CaptureFrame capture={current} title={`Current screen: ${current.name}`} />
            <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
              <CaptureFrame capture={next} title={`Recaptured screen: ${current.name}`} src={pendingSrc} />
            </div>
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-accent shadow" style={{ left: `${split}%` }} aria-hidden="true" />
          </div>
          <label className="flex items-center gap-3 text-[13px] text-ink-2">
            <span className="shrink-0">Now</span>
            <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(Number(e.target.value))} className="w-full accent-[var(--color-accent)]" aria-label="Show more of the old or the new screen" />
            <span className="shrink-0">Recaptured</span>
          </label>
        </div>
      )}
    </div>
  );
}
