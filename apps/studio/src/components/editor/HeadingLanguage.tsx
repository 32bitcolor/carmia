"use client";

import type { Course } from "@carmia/schema";
import { Languages } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LanguagePicker } from "./phrase-language";

/** Plain text edited in place: headings and labels on the canvas, and the lesson or page title (an input). */
const FIELD = '.cf-editable, input.cf-lesson-header__title';

/** The words selected in one of those, and where to show the button. */
function selectedWords(): { text: string; el: HTMLElement; left: number; top: number } | null {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || !at.matches(FIELD) || !at.closest(".ed-canvas")) return null;
  const sel = getSelection();
  const text = at instanceof HTMLInputElement ? at.value.slice(at.selectionStart ?? 0, at.selectionEnd ?? 0) : (sel?.toString() ?? "");
  if (!text.trim() || text.length > 200) return null;
  const r = at instanceof HTMLInputElement || !sel?.rangeCount ? at.getBoundingClientRect() : sel.getRangeAt(0).getBoundingClientRect();
  return { text: text.trim(), el: at, left: Math.max(8, Math.min(r.left, innerWidth - 316)), top: r.top };
}

/**
 * Select words in a heading or title to say which language they're in. Titles are plain text, so the course keeps a
 * list of its phrases (Glossary and notes) and applies each one wherever it appears.
 */
export function HeadingLanguage({ phrases, onSet }: { phrases: Course["phrases"]; onSet: (text: string, lang: string | null) => void }) {
  const [at, setAt] = useState<ReturnType<typeof selectedWords>>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) return;
    let t: ReturnType<typeof setTimeout>;
    const look = () => {
      // Reaching for the button takes the focus off the field: keep it.
      if (box.current?.contains(document.activeElement)) return;
      clearTimeout(t);
      t = setTimeout(() => setAt(selectedWords()), 200);
    };
    document.addEventListener("selectionchange", look);
    // Browsers differ on selectionchange inside an input.
    document.addEventListener("select", look, true);
    document.addEventListener("focusout", look);
    window.addEventListener("scroll", look, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("selectionchange", look);
      document.removeEventListener("select", look, true);
      document.removeEventListener("focusout", look);
      window.removeEventListener("scroll", look, true);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && (setOpen(false), setAt(null));
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, [open]);
  if (!at) return null;
  const close = () => (setOpen(false), setAt(null), at.el.focus({ preventScroll: true }));
  return createPortal(
    <div ref={box} className="fixed z-50" style={open && at.top < 60 ? { left: at.left, top: 64 } : { left: at.left, top: Math.max(64, at.top - 44) }}>
      {open ? (
        <LanguagePicker
          className="relative"
          text={at.text}
          current={phrases.find((p) => p.text.trim() === at.text)?.lang ?? null}
          onPick={(lang) => (onSet(at.text, lang), close())}
          onBack={close}
          onEscape={close}
          note="Applies wherever these words appear in the course’s titles, headings and labels. See them all under Glossary and notes."
        />
      ) : (
        // Pressing it mustn't drop the selection it's about.
        <button type="button" className="flex h-9 items-center gap-1.5 rounded-xl border border-line bg-white px-2.5 text-[12.5px] font-semibold text-ink-2 shadow-[0_10px_28px_-6px_rgb(16_18_24/0.25)] hover:text-ink" onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen(true)}>
          <Languages size={15} aria-hidden /> Language
        </button>
      )}
    </div>,
    document.body,
  );
}
