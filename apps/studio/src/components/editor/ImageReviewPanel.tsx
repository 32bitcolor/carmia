"use client";

import { Check, Loader2, RotateCcw, Send, ShieldCheck, X } from "lucide-react";
import { useState } from "react";
import { keepImageAction, revertImageAction, signOffImagesAction, type ImageUpdateView } from "@/app/capture-actions";
import { livePackagesAction, publishLivePackageAction } from "@/app/courses/live-actions";

const STATUS: Record<string, string> = { kept: "Kept", reverted: "Reverted" };

/**
 * Image updates (newer versions of Carmia Capture screens, or screenshot refresh runs): before and after for each, keep or revert, then
 * sign off so the course can be published to an LMS again. Course owners and organization
 * owners review; others see the list.
 */
export function ImageReviewPanel({ courseId, updates, canReview, onChanged, onClose }: { courseId: string; updates: ImageUpdateView[]; canReview: boolean; onChanged: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  // After sign-off: the course's live packages, to publish the update to (learners get it at their next launch).
  const [live, setLive] = useState<{ id: string; title: string }[]>([]);
  const pending = updates.filter((u) => u.status === "pending");
  const act = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, msg?: string) => {
    setBusy(key);
    setError("");
    const r = await fn();
    setBusy(null);
    if (!r.ok) return setError(r.error ?? "Something went wrong.");
    if (msg) setDone(msg);
    onChanged();
  };
  return (
    <aside aria-label="Image updates" className="flex min-h-0 flex-col border-l border-line bg-white">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[14px] font-semibold">Image updates</h2>
        <button type="button" className="btn-ghost h-8 px-2" aria-label="Close image updates" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <p className="text-[13px] leading-snug text-ink-2">
          {pending.length
            ? `${pending.length === 1 ? "A newer screenshot was" : `${pending.length} newer screenshots were`} brought into this course. Check each one, then sign off to publish the course to your LMS again.`
            : "Nothing waiting for review. The course can be published."}
        </p>
        <ul className="space-y-4">
          {updates.map((u) => (
            <li key={u.id} className={`space-y-2 rounded-lg border p-3 ${u.status === "pending" ? "border-amber-300 bg-amber-50/50" : "border-line"}`}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[13.5px] font-semibold">{u.recipeName}</h3>
                {u.status !== "pending" && <span className="text-[12px] font-semibold text-ink-3">{STATUS[u.status]}</span>}
              </div>
              <p className="text-[12px] text-ink-3">In {[...new Set(u.places.map((p) => p.lessonTitle ?? "course settings"))].join(", ")}</p>
              <div className="grid grid-cols-2 gap-2">
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u.fromSrc} alt={`${u.recipeName}: before`} className="w-full rounded-md border border-line bg-canvas" />
                  <figcaption className="mt-0.5 text-[11.5px] text-ink-3">Before</figcaption>
                </figure>
                <figure>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={u.toSrc} alt={`${u.recipeName}: after`} className="w-full rounded-md border border-line bg-canvas" />
                  <figcaption className="mt-0.5 text-[11.5px] text-ink-3">After (in the course now)</figcaption>
                </figure>
              </div>
              {u.status === "pending" && canReview && (
                <div className="flex gap-1.5">
                  <button type="button" className="btn-ghost h-8 flex-1 border border-line bg-white px-2 text-[12.5px]" disabled={!!busy} onClick={() => act(`keep-${u.id}`, () => keepImageAction(u.id))}>
                    {busy === `keep-${u.id}` ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />} Keep
                  </button>
                  <button type="button" className="btn-ghost h-8 flex-1 border border-line bg-white px-2 text-[12.5px]" disabled={!!busy} onClick={() => act(`revert-${u.id}`, () => revertImageAction(u.id))}>
                    {busy === `revert-${u.id}` ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />} Revert
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {!canReview && pending.length > 0 && <p className="text-[12.5px] text-ink-3">The course&apos;s owner or an organization owner reviews and signs off.</p>}
        {error && (
          <p role="alert" className="text-[12.5px] text-red-700">
            {error}
          </p>
        )}
        <p role="status" className="text-[12.5px] text-emerald-800">
          {done}
        </p>
        {live.length > 0 && canReview && (
          <div className="space-y-2 rounded-lg border border-line p-3">
            <p className="text-[12.5px] leading-snug text-ink-2">
              This course has {live.length === 1 ? "a live package" : `${live.length} live packages`}. Publish the update so learners get the new {updates.length === 1 ? "image" : "images"} at their next launch, with no new upload.
            </p>
            <button
              type="button"
              className="btn-ghost h-8 w-full border border-line bg-white px-2 text-[12.5px]"
              disabled={!!busy}
              onClick={() =>
                act("live", async () => {
                  for (const p of live) {
                    const r = await publishLivePackageAction(p.id);
                    if (!r.ok) return r;
                  }
                  setLive([]);
                  return { ok: true };
                }, `Published to ${live.length === 1 ? "the live package" : `${live.length} live packages`}.`)
              }
            >
              {busy === "live" ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />} Publish to {live.length === 1 ? "live package" : `${live.length} live packages`}
            </button>
          </div>
        )}
      </div>
      {canReview && pending.length > 0 && (
        <div className="shrink-0 border-t border-line p-4">
          <button
            type="button"
            className="btn-primary h-9 w-full text-[13.5px]"
            disabled={!!busy}
            onClick={() =>
              act("signoff", async () => {
                const r = await signOffImagesAction(courseId);
                if (r.ok) {
                  const lp = await livePackagesAction(courseId);
                  setLive(lp.ok && lp.data ? lp.data.filter((p) => !p.revoked).map((p) => ({ id: p.id, title: p.title })) : []);
                }
                return r;
              }, "Signed off. The course can be published again.")
            }
          >
            {busy === "signoff" ? <Loader2 size={15} className="animate-spin" /> : <ShieldCheck size={15} />} Sign off{pending.length > 1 ? ` (keep the other ${pending.length})` : ""}
          </button>
          <p className="mt-1.5 text-[11.5px] text-ink-3">Signing off keeps every image still waiting, and is recorded in the audit log.</p>
        </div>
      )}
    </aside>
  );
}
