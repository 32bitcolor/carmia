"use client";

import { useId, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { CaptureFrame, type CaptureView } from "./CaptureFrame";

/**
 * Old and new screen of a recapture: Before / after (one over the other with a divider to drag, like the course's
 * Before/after block), or side by side. Then keep the new one (a new version) or discard it.
 */
export function RecaptureCompare({ current, next, captureHref }: { current: CaptureView & { name: string }; next: CaptureView; captureHref: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"slider" | "side">("slider");
  const rangeId = useId();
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
          {(["slider", "side"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)} className={`rounded-md px-3 py-1.5 font-medium ${mode === m ? "bg-accent text-white" : "text-ink-2 hover:bg-canvas"}`}>
              {m === "side" ? "Side by side" : "Before / after"}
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
          {/* The new screen underneath, the current one on top clipped at the divider: drag, click or use the arrow keys. */}
          <div className="relative overflow-hidden rounded-xl border border-line leading-none shadow-sm" style={{ "--ba": `${split}%` } as CSSProperties}>
            <div aria-hidden="true">
              <CaptureFrame capture={next} title={`Recaptured screen: ${current.name}`} src={pendingSrc} thumb />
            </div>
            <div className="absolute inset-0" style={{ clipPath: "inset(0 calc(100% - var(--ba)) 0 0)" }} aria-hidden="true">
              <CaptureFrame capture={current} title={`Current screen: ${current.name}`} thumb />
            </div>
            <span className="pointer-events-none absolute bottom-3.5 left-3.5 rounded-full bg-[rgb(10_12_18/0.72)] px-3 py-1 text-[13px] font-bold leading-tight text-white" aria-hidden="true">
              Before
            </span>
            <span className="pointer-events-none absolute right-3.5 bottom-3.5 rounded-full bg-[rgb(10_12_18/0.72)] px-3 py-1 text-[13px] font-bold leading-tight text-white" aria-hidden="true">
              After
            </span>
            <span className="pointer-events-none absolute inset-y-0 -ml-[1.5px] w-[3px] bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)]" style={{ left: "var(--ba)" }} aria-hidden="true">
              <span className="ba-handle absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-0.5 rounded-full bg-white px-2 py-2 text-[#111] shadow-[0_4px_14px_rgb(0_0_0/0.3)] transition-transform">
                <ChevronLeft size={16} />
                <ChevronRight size={16} />
              </span>
            </span>
            <label className="sr-only" htmlFor={rangeId}>
              Compare the screen before and after recapturing
            </label>
            <input
              id={rangeId}
              type="range"
              min={0}
              max={100}
              step={1}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-valuetext={`${split}% before, ${100 - split}% after`}
              className="peer absolute inset-0 m-0 h-full w-full cursor-ew-resize opacity-0"
            />
            <span className="pointer-events-none absolute inset-0 rounded-xl peer-focus-visible:outline-3 peer-focus-visible:outline-offset-[-3px] peer-focus-visible:outline-accent" aria-hidden="true" />
          </div>
          <p className="text-[12.5px] text-ink-3">
            Before: version {current.version}. After: the recaptured screen, with its edits. Drag the divider (or use the arrow keys); switch to Side by side to scroll or hover in each.
          </p>
        </div>
      )}
    </div>
  );
}
