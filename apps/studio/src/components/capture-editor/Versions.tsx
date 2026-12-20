"use client";

import { History, RotateCcw } from "lucide-react";
import type { VersionInfo } from "./api";
import { Panel } from "./ui";

const SOURCE: Record<string, string> = { capture: "Initial capture", edit: "Edited", restore: "Restored", recapture: "Recaptured" };

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** "View changes": every version of the capture, newest first, plus the unpublished draft. Choosing one shows it. */
export function VersionsPanel({ versions, current, draftEdits, preview, busy, onPreview, onRestore, onClose }: { versions: VersionInfo[]; current: number; draftEdits: number; preview: number | null; busy: boolean; onPreview: (n: number | null) => void; onRestore: (n: number) => void; onClose: () => void }) {
  const list = [...versions].sort((a, b) => b.n - a.n);
  const chosen = preview ?? "draft";
  return (
    <Panel title="Versions" icon={<History size={16} />} onClose={onClose}>
      <p className="text-[12.5px] text-ink-3">Choose a version to look at it. Restoring makes a new version from it, so nothing is lost.</p>
      <fieldset>
        <legend className="sr-only">Version to show</legend>
        <ul className="space-y-2">
          <li>
            <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${chosen === "draft" ? "border-accent bg-accent/[0.04] ring-1 ring-accent/30" : "border-line hover:border-ink-3"}`}>
              <input type="radio" name="cf-version" data-autofocus={chosen === "draft" || undefined} className="mt-1 accent-[var(--color-accent)]" checked={chosen === "draft"} onChange={() => onPreview(null)} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-[13.5px] font-semibold">
                  {draftEdits ? "Draft" : `Version ${current}`}
                  <span className="rounded-full bg-emerald-100 px-1.5 py-px text-[11px] font-semibold text-emerald-900">Editing</span>
                </span>
                <span className="block text-[12.5px] text-ink-3">{draftEdits ? `${draftEdits} unpublished change${draftEdits === 1 ? "" : "s"} on version ${current}` : "No unpublished changes"}</span>
              </span>
            </label>
          </li>
          {list.map((v) => {
            const sel = chosen === v.n;
            return (
              <li key={v.n} className={`rounded-xl border ${sel ? "border-accent bg-accent/[0.04] ring-1 ring-accent/30" : "border-line hover:border-ink-3"}`}>
                <label className="flex cursor-pointer gap-3 p-3">
                  <input type="radio" name="cf-version" className="mt-1 accent-[var(--color-accent)]" checked={sel} onChange={() => onPreview(v.n)} data-autofocus={sel || undefined} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-[13.5px] font-semibold">
                      Version {v.n}
                      {v.n === current && <span className="rounded-full bg-canvas px-1.5 py-px text-[11px] font-semibold text-ink-2 ring-1 ring-line">Current</span>}
                    </span>
                    <span className="block text-[12.5px] text-ink-2">{SOURCE[v.source] ?? v.source}</span>
                    <span className="block truncate text-[12px] text-ink-3">
                      {when(v.createdAt)}
                      {v.createdBy ? ` · ${v.createdBy.name || v.createdBy.email}` : ""}
                    </span>
                  </span>
                </label>
                {sel && v.n !== current && (
                  <div className="px-3 pb-3 pl-9">
                    <button type="button" className="btn-primary h-8" disabled={busy} onClick={() => onRestore(v.n)}>
                      <RotateCcw size={14} aria-hidden="true" /> Restore version {v.n}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
    </Panel>
  );
}
