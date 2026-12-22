"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { CaptureFrame, type CaptureView } from "./CaptureFrame";

export interface WaitingRecapture {
  current: CaptureView & { name: string; position: number };
  next: CaptureView;
  carried: number;
  total: number;
  lost: number;
  stale: boolean;
}

/** Every recapture waiting in a collection: old and new side by side, kept or discarded one at a time or all at once. */
export function RecaptureList({ collectionId, items }: { collectionId: string; items: WaitingRecapture[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<Record<string, "kept" | "discarded">>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function act(id: string, kind: "keep" | "discard") {
    const r = await fetch(`/api/captures/${id}/recapture${kind === "keep" ? "/keep" : ""}`, { method: kind === "keep" ? "POST" : "DELETE" }).catch(() => null);
    if (r?.ok) {
      setDone((d) => ({ ...d, [id]: kind === "keep" ? "kept" : "discarded" }));
      setErrors(({ [id]: _, ...rest }) => rest);
    } else setErrors((e) => ({ ...e, [id]: "That didn't work. Open Compare to see why." }));
  }
  async function one(id: string, kind: "keep" | "discard") {
    setBusy(id);
    await act(id, kind);
    setBusy(null);
    router.refresh();
  }
  async function keepAll() {
    setBusy("all");
    for (const it of items) if (!done[it.current.id] && !it.stale) await act(it.current.id, "keep");
    setBusy(null);
    router.refresh();
  }

  const left = items.filter((it) => !done[it.current.id]);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          {left.length ? `${left.length} waiting. Each kept screen becomes a new version; you can restore the old one from the editor's Versions.` : "All done."}
        </p>
        {left.length > 1 && (
          <button type="button" className="btn-primary h-9" disabled={!!busy} onClick={keepAll}>
            {busy === "all" && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Keep all {left.length}
          </button>
        )}
      </div>
      <ol className="space-y-6">
        {items.map((it) => {
          const state = done[it.current.id];
          return (
            <li key={it.current.id} className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-label={`Screen ${it.current.position}: ${it.current.name}`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-[15px] font-semibold">
                    Screen {it.current.position}: {it.current.name}
                  </h2>
                  <p className="text-[13px] text-ink-2">
                    {it.total ? `${it.carried} of ${it.total} edits carried over` : "No edits to carry over"}
                    {it.lost ? <span className="font-semibold text-red-700"> · {it.lost} not carried over</span> : null}
                    {it.stale ? <span className="font-semibold text-red-700"> · the screen changed since; recapture it again</span> : null}
                  </p>
                </div>
                {state ? (
                  <p role="status" className="text-sm font-semibold text-accent">
                    {state === "kept" ? "Kept" : "Discarded"}
                  </p>
                ) : (
                  <div className="flex items-center gap-2">
                    <Link href={`/captures/${collectionId}/${it.current.id}/recapture`} className="btn-ghost h-9 border border-line">
                      Compare
                    </Link>
                    <button type="button" className="btn-ghost h-9 border border-line" disabled={!!busy} onClick={() => one(it.current.id, "discard")}>
                      Discard
                    </button>
                    <button type="button" className="btn-primary h-9" disabled={!!busy || it.stale} onClick={() => one(it.current.id, "keep")}>
                      {busy === it.current.id && <Loader2 className="size-4 animate-spin" aria-hidden="true" />} Keep
                    </button>
                  </div>
                )}
              </div>
              {errors[it.current.id] && (
                <p role="alert" className="mb-2 text-sm text-red-700">
                  {errors[it.current.id]}
                </p>
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <figure>
                  <figcaption className="mb-1 text-[12px] font-semibold text-ink-3">Now</figcaption>
                  <div className="overflow-hidden rounded-lg border border-line">
                    <CaptureFrame capture={it.current} title={`Current screen ${it.current.position}`} thumb />
                  </div>
                </figure>
                <figure>
                  <figcaption className="mb-1 text-[12px] font-semibold text-ink-3">Recaptured</figcaption>
                  <div className="overflow-hidden rounded-lg border border-accent/50">
                    <CaptureFrame capture={it.next} title={`Recaptured screen ${it.current.position}`} src={`/api/captures/${it.current.id}/render?recapture=1`} thumb />
                  </div>
                </figure>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
