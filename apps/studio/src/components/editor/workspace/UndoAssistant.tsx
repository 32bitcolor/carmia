"use client";

/** The top bar's Undo AI change: what an assistant did last, and a button that takes it back. There only when there's something to undo. */
import { Loader2, Sparkles, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { timeAgo } from "@/lib/format";
import type { AssistantChanges } from "./use-assistant-changes";

export function UndoAssistant({ assistant }: { assistant: AssistantChanges }) {
  const { changes, total, busy, load, undoChange } = assistant;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = useId();
  const [last, ...earlier] = changes;
  const showing = open && (!!last || busy);

  useEffect(() => {
    if (!showing) return;
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    addEventListener("keydown", onKey, true);
    addEventListener("pointerdown", onDown, true);
    return () => (removeEventListener("keydown", onKey, true), removeEventListener("pointerdown", onDown, true));
  }, [showing]);
  useEffect(() => {
    if (!last && !busy) setOpen(false);
  }, [last, busy]);

  if (!last && !busy) return null;
  const who = (c: { agent: string; by: string | null }) => (c.by ? `${c.agent}, for ${c.by}` : c.agent);
  return (
    <div ref={ref} className="relative">
      <button
        ref={button}
        type="button"
        className="btn-ghost h-8 gap-1 px-2"
        aria-haspopup="dialog"
        aria-expanded={showing}
        aria-label="Undo AI change"
        title="Undo AI change: take back what an assistant did"
        onClick={() => (setOpen(!showing), !showing && void load())}
      >
        <Sparkles size={15} aria-hidden />
        <Undo2 size={13} className="-ml-0.5" aria-hidden />
        <span className="hidden min-[1540px]:inline">Undo AI</span>
      </button>
      {showing && last && (
        <div ref={panel} role="dialog" aria-labelledby={title} tabIndex={-1} className="absolute left-0 top-10 z-40 w-80 rounded-xl border border-line bg-white p-4 text-left shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)] outline-none max-sm:fixed max-sm:inset-x-2 max-sm:top-14 max-sm:w-auto">
          <h2 id={title} className="text-[13px] font-semibold text-ink-2">
            Last change by an AI assistant
          </h2>
          <p className="mt-1.5 text-[14px] font-semibold break-words" aria-live="polite">
            {last.summary}
          </p>
          <p className="mt-0.5 text-[12.5px] break-words text-ink-2">
            {who(last)} · {timeAgo(last.at)}
          </p>
          <button type="button" className="btn-primary mt-3 h-9 w-full justify-center" disabled={busy} onClick={() => void undoChange(last).then(() => panel.current?.focus({ preventScroll: true }))}>
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Undo2 size={15} aria-hidden />} Undo this change
          </button>
          <p className="mt-2 text-[12.5px] text-ink-2">What people have changed since stays as it is.</p>
          {earlier.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <h3 className="text-[12.5px] font-semibold text-ink-2">Before that</h3>
              <ol className="mt-1 space-y-1.5">
                {earlier.map((c) => (
                  <li key={c.id} className="text-[12.5px] break-words text-ink-2">
                    {c.summary} · {timeAgo(c.at)}
                  </li>
                ))}
              </ol>
              {total > changes.length && <p className="mt-1.5 text-[12.5px] text-ink-2">and {total - changes.length} more</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
