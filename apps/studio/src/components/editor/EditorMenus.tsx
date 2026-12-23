"use client";

import { BlockRenderer } from "@carmia/blocks";
import { type Course } from "@carmia/schema";
import { Download, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { useMenu } from "../use-menu";

export function ExportMenu({ courseId, onLms, onShareLink, onLti, onTranslate }: { courseId: string; onLms: () => void; onShareLink: () => void; onLti: () => void; onTranslate: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useMenu(open, () => setOpen(false));
  const item = "flex w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left hover:bg-black/[0.05] focus:bg-black/[0.05] focus:outline-none";
  return (
    <div ref={ref} className="relative">
      <button className="btn-ghost shrink-0 max-xl:px-2" aria-haspopup="menu" aria-expanded={open} aria-label="Export" title="Export" onClick={() => setOpen((o) => !o)}>
        <Download size={15} /> <span className="max-xl:hidden">Export</span>
      </button>
      {open && (
        <div role="menu" aria-label="Export" className="absolute right-0 top-10 z-40 w-72 rounded-xl border border-line bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]">
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onShareLink())}>
            <span>
              <span className="block text-sm font-semibold">Share link…</span>
              <span className="block text-xs text-ink-2">A public web link, with an optional guestbook and results</span>
            </span>
          </button>
          <a role="menuitem" className={item} href={`/api/courses/${courseId}/export?format=web`} onClick={() => setOpen(false)}>
            <span>
              <span className="block text-sm font-semibold">Website (.zip)</span>
              <span className="block text-xs text-ink-2">Self-contained; opens offline or on any web host</span>
            </span>
          </a>
          <a role="menuitem" className={item} href={`/api/courses/${courseId}/export?format=pdf`} onClick={() => setOpen(false)}>
            <span>
              <span className="block text-sm font-semibold">PDF</span>
              <span className="block text-xs text-ink-2">Printable handout with every interaction expanded</span>
            </span>
          </a>
          <a role="menuitem" className={item} href={`/api/courses/${courseId}/export?format=json`} onClick={() => setOpen(false)}>
            <span>
              <span className="block text-sm font-semibold">Course file (.json)</span>
              <span className="block text-xs text-ink-2">For backups, version control and AI tools</span>
            </span>
          </a>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onLti())}>
            <span>
              <span className="block text-sm font-semibold">LMS link (LTI)…</span>
              <span className="block text-xs text-ink-2">Add it from Moodle, Canvas and others without a package; grades go back</span>
            </span>
          </button>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onLms())}>
            <span>
              <span className="block text-sm font-semibold">LMS package…</span>
              <span className="block text-xs text-ink-2">SCORM 1.2, SCORM 2004, cmi5 or xAPI, with tracking options</span>
            </span>
          </button>
          <button role="menuitem" className={item} onClick={() => (setOpen(false), onTranslate())}>
            <span>
              <span className="block text-sm font-semibold">Language and translations…</span>
              <span className="block text-xs text-ink-2">Course language, XLIFF for translators, translated copies</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

export function LessonCanvasReadOnly({ blocks }: { blocks: Course["lessons"][number]["blocks"] }) {
  return (
    <>
      {blocks.map((b) => (b.type === "continue" ? null : <BlockRenderer key={b.id} block={b} />))}
    </>
  );
}

/** The editor bar's "More" menu on narrow windows (actions that don't fit). */
export function MoreMenu({ items, className = "" }: { items: { label: string; icon: React.ReactNode; onSelect?: () => void; href?: string; disabled?: boolean; className?: string }[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useMenu(open, () => setOpen(false));
  const item = "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 hover:bg-black/[0.04] hover:text-ink focus:bg-black/[0.04] focus:outline-none";
  return (
    <div ref={ref} className={`relative shrink-0 ${className}`}>
      <button className="btn-ghost px-2" aria-haspopup="menu" aria-expanded={open} aria-label="More" title="More" onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div role="menu" aria-label="More" className="absolute right-0 top-10 z-40 w-56 rounded-xl border border-line bg-white p-1.5 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]">
          {items.map((it) =>
            it.href ? (
              <a key={it.label} role="menuitem" href={it.href} target="_blank" rel="noopener" className={item} onClick={() => setOpen(false)}>
                {it.icon} {it.label}
              </a>
            ) : (
              <button key={it.label} role="menuitem" type="button" disabled={it.disabled} className={`${item} disabled:opacity-50 ${it.className ?? ""}`} onClick={() => (setOpen(false), it.onSelect?.())}>
                {it.icon} {it.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

