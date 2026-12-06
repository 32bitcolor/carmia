"use client";

import { findInCourse, replaceInCourse, type FindHit, type Y } from "@courseforge/collab";
import { BLOCK_CATALOG, type Course } from "@courseforge/schema";
import { Replace, Search, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Course-wide find and replace (Rise's Find and replace): titles, headings, body text, items and captions.
 * Ids, links and file paths are never touched. Results list every match; Replace all is one undo step.
 */
export function FindReplaceDialog({ doc, course, readOnly, onShow, onClose }: { doc: Y.Doc; course: Course; readOnly: boolean; onShow: (hit: FindHit) => void; onClose: () => void }) {
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [note, setNote] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  const hits = useMemo(() => findInCourse(course, find, { matchCase, wholeWord }), [course, find, matchCase, wholeWord]);
  const total = hits.reduce((n, h) => n + h.count, 0);
  const where = (h: FindHit) => (h.lessonId === null ? "Course title" : h.blockId === null ? "Lesson title" : (BLOCK_CATALOG[h.blockType as keyof typeof BLOCK_CATALOG]?.label ?? "Block"));
  const run = (only?: Set<string>) => {
    const n = replaceInCourse(doc, find, replace, { matchCase, wholeWord }, only);
    setNote(n ? `Replaced ${n} match${n === 1 ? "" : "es"}. Undo with Ctrl+Z.` : "Nothing to replace.");
    // "Replace all" disables itself once nothing matches: keep focus in the dialog.
    input.current?.focus();
  };
  const scope = (h: FindHit) => new Set([h.lessonId === null ? "course" : h.blockId === null ? `lesson:${h.lessonId}` : h.blockId]);
  const field = "h-9 w-full rounded-lg border border-line px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-accent";

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fr-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="flex max-h-[85vh] w-[min(640px,100%)] flex-col rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="fr-title" className="text-[17px] font-bold">
            Find and replace
          </h2>
          <button className="btn-ghost h-8 w-8 p-0" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-3 px-5 py-4">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-ink-2">Find</span>
            <span className="relative block">
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
              <input ref={input} className={`${field} pl-9`} value={find} onChange={(e) => (setFind(e.target.value), setNote(""))} />
            </span>
          </label>
          {!readOnly && (
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold text-ink-2">Replace with</span>
              <input className={field} value={replace} onChange={(e) => setReplace(e.target.value)} />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-4 text-[13px] text-ink-2">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} /> Match case
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} /> Whole words
            </label>
            <span className="ml-auto" role="status" aria-live="polite">
              {find ? `${total} match${total === 1 ? "" : "es"} in ${hits.length} place${hits.length === 1 ? "" : "s"}` : ""}
            </span>
          </div>
        </div>
        {hits.length > 0 && (
          <ul className="mx-5 min-h-0 flex-1 divide-y divide-line overflow-y-auto rounded-xl border border-line" aria-label="Matches">
            {hits.map((h) => (
              <li key={`${h.lessonId}-${h.blockId}`} className="flex items-start gap-2 px-3 py-2.5">
                <button className="min-w-0 flex-1 text-left" onClick={() => onShow(h)}>
                  <span className="block truncate text-[12px] text-ink-3">
                    {h.lessonId === null ? "Course" : h.lessonTitle} · {where(h)} · {h.count}
                  </span>
                  <span className="block truncate text-[13.5px]">{h.snippet}</span>
                </button>
                {!readOnly && (
                  <button className="btn-ghost h-8 shrink-0 border border-line px-2 text-[12.5px]" onClick={() => run(scope(h))} aria-label={`Replace in ${where(h)}${h.lessonId ? `, ${h.lessonTitle}` : ""}`}>
                    Replace
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between gap-3 px-5 py-4">
          <p className="text-[13px] text-ink-2" role="status">
            {note}
          </p>
          {!readOnly && (
            <button className="btn-primary" disabled={!find || !total} onClick={() => run()}>
              <Replace size={15} /> Replace all
            </button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
