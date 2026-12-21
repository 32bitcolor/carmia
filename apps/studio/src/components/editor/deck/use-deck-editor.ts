"use client";

/**
 * The Training Deck slide editor's state and actions: which view (one slide at a time, or the stacked lesson), the
 * current slide, the notes panel's height, slide operations (add, duplicate, delete, move) and block edits that keep
 * a slide together. Every edit is a collab operation from @carmia/collab, so co-editors and MCP see the same thing.
 */
import { addBlockToSlide, addSlide, deleteBlockInSlide, deleteSlide, duplicateBlockInSlide, duplicateSlide, lessonSlides, moveBlockInSlide, moveSlide, setSlideNotes, slideNotesOf, type SlideRange, type Y } from "@carmia/collab";
import { starterBlock, type BlockType, type Course, type Lesson } from "@carmia/schema";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CanvasActions } from "../LessonCanvas";
import { isTextTarget } from "../use-course-doc";
import type { Guard } from "../workspace/use-edit-guards";

export type DeckView = "slides" | "stacked";

export const NOTES_MIN = 72;
export const NOTES_DEFAULT = 168;

/** Remembered per person and browser. */
const viewKey = (userId: string) => `carmia:deck-view:${userId}`;
const notesKey = (userId: string) => `carmia:deck-notes-height:${userId}`;

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: not remembered */
  }
}

/** How many slides each lesson shows (a quiz or an empty lesson is one), and the deck's total, title slide included. */
export function deckNumbers(course: Course) {
  const first = new Map<string, number>();
  let n = course.cover.enabled !== false ? 1 : 0;
  for (const l of course.lessons) {
    first.set(l.id, n + 1);
    n += l.type === "quiz" ? 1 : Math.max(1, lessonSlides(l.blocks).length);
  }
  return { first, total: n };
}

/** Keys that belong to whatever has focus inside a slide (tabs, sliders, menus…), as in the player. */
const OWN_KEYS = 'input, textarea, select, video, audio, [contenteditable=""], [contenteditable="true"], [role=slider], [role=tab], [role=tablist], [role=radio], [role=radiogroup], [role=listbox], [role=option], [role=menu], [role=menuitem], [role=grid], [role=dialog], [role=application], [data-block-library]';

export function useDeckEditor({
  doc,
  course,
  lesson,
  userId,
  active,
  readOnly,
  overlayOpen,
  selectedId,
  setSelectedId,
  setLessonId,
  setPickerAt,
  base,
  safe,
  step,
  notify,
}: {
  doc: Y.Doc;
  course: Course | null;
  lesson: Lesson | undefined;
  userId: string;
  /** A Training Deck's (non-quiz) lesson is open. */
  active: boolean;
  readOnly: boolean;
  /** Preview, the scenario map or the canvas editor is open: slide keys are off. */
  overlayOpen: boolean;
  selectedId: string | null;
  setSelectedId: (id: string | null) => void;
  setLessonId: (id: string) => void;
  setPickerAt: (i: number | null) => void;
  /** The lesson canvas's own actions (uploads, templates, links), for the parts that don't change for slides. */
  base: CanvasActions | null;
  safe: Guard;
  step: Guard;
  notify: (text: string, ms?: number) => void;
}) {
  // ---------------------------------------------------------------- remembered preferences
  const [view, setViewState] = useState<DeckView>("slides");
  const [notesHeight, setNotesHeightState] = useState(NOTES_DEFAULT);
  useEffect(() => {
    if (readStored(viewKey(userId)) === "stacked") setViewState("stacked");
    const h = Number(readStored(notesKey(userId)));
    if (h >= NOTES_MIN) setNotesHeightState(h);
  }, [userId]);
  const setView = useCallback((v: DeckView) => (setViewState(v), store(viewKey(userId), v)), [userId]);
  /** `commit`: remember it (at the end of a drag, or a key press). */
  const setNotesHeight = useCallback((h: number, commit = true) => {
    const v = Math.max(NOTES_MIN, Math.round(h));
    setNotesHeightState(v);
    if (commit) store(notesKey(userId), String(v));
  }, [userId]);

  // ---------------------------------------------------------------- slides and the current one
  const blocks = lesson?.blocks;
  const slides = useMemo(() => (blocks ? lessonSlides(blocks) : []), [blocks]);
  const [slideKey, setSlideKey] = useState<string | null>(null);
  const lastIndex = useRef(0);
  let index = slideKey ? slides.findIndex((s) => s.id === slideKey || s.ids.includes(slideKey)) : -1;
  // Its slide went (deleted, or its first block moved): stay at the same place.
  if (index < 0) index = Math.min(lastIndex.current, slides.length - 1);
  lastIndex.current = Math.max(0, index);
  const slide: SlideRange | null = slides[index] ?? null;

  // Another lesson: start at its first slide, or its last when arriving backwards.
  const enterAt = useRef<"first" | "last">("first");
  const lessonKey = lesson?.id;
  useEffect(() => {
    const all = blocks ? lessonSlides(blocks) : [];
    const target = enterAt.current === "last" ? all.at(-1) : all[0];
    lastIndex.current = enterAt.current === "last" ? Math.max(0, all.length - 1) : 0;
    enterAt.current = "first";
    setSlideKey(target?.id ?? null);
  }, [lessonKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const slideView = active && view === "slides";

  // Selecting a block (by click, arrow keys, a Check issue, a comment or a search hit) shows its slide; so does
  // switching to the slide view with a block selected.
  useEffect(() => {
    if (!selectedId) return;
    const s = slides.find((x) => x.ids.includes(selectedId));
    if (s && s.id !== slide?.id) setSlideKey(s.id);
  }, [selectedId, slideView]); // eslint-disable-line react-hooks/exhaustive-deps
  const numbers = useMemo(() => (course ? deckNumbers(course) : { first: new Map<string, number>(), total: 0 }), [course]);
  const firstNumber = (lesson && numbers.first.get(lesson.id)) ?? 1;

  // The latest values for actions built once.
  const live = useRef({ lesson, slides, slide, index, course });
  live.current = { lesson, slides, slide, index, course };

  /** Go to slide `to` of this lesson; past either end, into the previous or next lesson. */
  const go = useCallback(
    (to: number) => {
      const { lesson: l, slides: all, course: c } = live.current;
      if (!l || !c) return;
      if (to < 0 || to >= Math.max(1, all.length)) {
        const i = c.lessons.findIndex((x) => x.id === l.id);
        const next = c.lessons[to < 0 ? i - 1 : i + 1];
        if (!next) return;
        enterAt.current = to < 0 ? "last" : "first";
        setSelectedId(null);
        setLessonId(next.id);
        return;
      }
      setSelectedId(null);
      setSlideKey(all[to]!.id);
    },
    [setLessonId, setSelectedId],
  );

  // ---------------------------------------------------------------- slide operations
  const slideOps = useMemo(() => {
    const cur = () => live.current;
    return {
      /** A new slide after the current one (or the first in an empty section), starting with one block. */
      add: step(safe((type: BlockType) => {
        const { lesson: l, index: i, slides: all } = cur();
        if (!l) return;
        const [id] = addSlide(doc, l.id, [starterBlock(type)], all.length ? i + 1 : 0, "replace");
        setSlideKey(id!);
        setSelectedId(id!);
      })),
      duplicate: step(safe(() => {
        const s = cur().slide;
        if (!s) return;
        const id = duplicateSlide(doc, s.id);
        setSlideKey(id);
        setSelectedId(null);
      })),
      remove: step(safe(() => {
        const s = cur().slide;
        if (!s) return;
        deleteSlide(doc, s.id);
        setSelectedId(null);
        notify("Slide deleted. Press Ctrl+Z to undo.", 3000);
      })),
      /** Move the current slide `by` places within the lesson. */
      shift: step(safe((by: number) => {
        const { slide: s, index: i, slides: all } = cur();
        if (!s) return;
        const to = i + by;
        if (to < 0 || to >= all.length) return;
        moveSlide(doc, s.id, to);
        setSlideKey(s.id);
      })),
      /** Move a slide to position `to` (from the slide strip). */
      moveTo: step(safe((slideId: string, to: number) => {
        moveSlide(doc, slideId, to);
        setSlideKey(slideId);
      })),
      /** The slide's speaker notes; typing merges into one undo step. */
      setNotes: safe((text: string) => {
        const s = cur().slide;
        if (s) setSlideNotes(doc, s.id, text);
      }),
    };
  }, [doc, safe, step, notify, setSelectedId]);

  // ---------------------------------------------------------------- the slide canvas's actions (indexes within the slide)
  const canvasActions: CanvasActions | null = useMemo(() => {
    if (!base) return null;
    const cur = () => live.current.slide;
    const offset = () => cur()?.start ?? 0;
    return {
      ...base,
      // A block added on the slide joins it, wherever it goes.
      insert: step(safe((type: BlockType, i: number) => {
        const s = cur();
        if (!s) return;
        setSelectedId(addBlockToSlide(doc, s.id, starterBlock(type), s.start + i, "replace"));
      })),
      move: step(safe((id: string, i: number) => moveBlockInSlide(doc, id, offset() + i))),
      duplicate: step(safe((id: string) => setSelectedId(duplicateBlockInSlide(doc, id)))),
      remove: step(safe((id: string) => {
        const s = cur();
        const rest = s?.ids.filter((x) => x !== id) ?? [];
        const at = s?.ids.indexOf(id) ?? -1;
        deleteBlockInSlide(doc, id);
        setSelectedId(rest[at] ?? rest[at - 1] ?? null);
      })),
      // Files dropped and templates inserted become slides of their own, after this one.
      dropFiles: (files: File[]) => base.dropFiles(files, (cur()?.end ?? -1) + 1),
      insertTemplate: (templateId: string) => base.insertTemplate(templateId, (cur()?.end ?? -1) + 1),
    };
  }, [base, doc, safe, step, setSelectedId]);

  // ---------------------------------------------------------------- keyboard
  useEffect(() => {
    if (!slideView || overlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null;
      // Only on the slide editor (or with nothing focused): the lesson list, top bar and panels keep their keys.
      if (t && t !== document.body && !t.closest("[data-deck-editor]")) return;
      if (isTextTarget(t) || t?.closest(OWN_KEYS) || t?.closest('[role="separator"]')) return;
      // Any dialog open over the editor owns the keyboard.
      if (document.querySelector('[aria-modal="true"]')) return;
      const mod = e.metaKey || e.ctrlKey;
      const { index: i, slides: all, slide: s } = live.current;
      const inStrip = !!t?.closest("[data-slide-strip]");
      const stop = () => (e.preventDefault(), e.stopPropagation());
      const blockIdx = selectedId && s ? s.ids.indexOf(selectedId) : -1;
      // On a slide in the strip: move, duplicate and delete whole slides.
      if (inStrip && !readOnly) {
        if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowUp")) return (stop(), slideOps.shift(-1));
        if (e.altKey && (e.key === "ArrowRight" || e.key === "ArrowDown")) return (stop(), slideOps.shift(1));
        if (mod && e.key.toLowerCase() === "d") return (stop(), slideOps.duplicate());
        if (e.key === "Delete" || e.key === "Backspace") return (stop(), slideOps.remove());
      }
      // A block on the slide is selected: its shortcuts keep the slide together.
      if (!inStrip && !readOnly && blockIdx >= 0 && canvasActions && s) {
        const id = selectedId!;
        const lessonBlocks = live.current.lesson?.blocks ?? [];
        const at = lessonBlocks.findIndex((b) => b.id === id) - s.start;
        if (e.altKey && e.key === "ArrowUp") return (stop(), at > 0 && canvasActions.move(id, at - 1));
        if (e.altKey && e.key === "ArrowDown") return (stop(), at < s.end - s.start && canvasActions.move(id, at + 1));
        if (mod && e.key.toLowerCase() === "d") return (stop(), canvasActions.duplicate(id));
        if (e.key === "Delete" || e.key === "Backspace") return (stop(), canvasActions.remove(id));
      }
      if (!readOnly && e.key === "/" && !mod && s) {
        const lessonBlocks = live.current.lesson?.blocks ?? [];
        const at = selectedId ? lessonBlocks.findIndex((b) => b.id === selectedId) - s.start : -1;
        return (stop(), setPickerAt(at >= 0 ? at + 1 : s.end - s.start + 1));
      }
      if (e.altKey || mod || e.shiftKey) return;
      const to = e.key === "ArrowLeft" || e.key === "PageUp" ? i - 1 : e.key === "ArrowRight" || e.key === "PageDown" ? i + 1 : e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : null;
      if (to === null) return;
      // Home and End stay in this section; the arrows and Page keys go on into the next or previous one.
      stop();
      go(to);
      if (inStrip) requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-slide-strip] [aria-current='true']")?.focus());
    };
    // Capture: these win over the stacked lesson's block shortcuts (which don't know about slides).
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [slideView, overlayOpen, readOnly, selectedId, slideOps, canvasActions, go, setPickerAt]);

  const notes = lesson && slide ? slideNotesOf(lesson.blocks, slide) : "";

  return {
    view,
    setView,
    slideView,
    slides,
    slide,
    index,
    firstNumber,
    total: numbers.total,
    go,
    notes,
    notesHeight,
    setNotesHeight,
    slideOps,
    canvasActions,
  };
}

export type DeckEditorState = ReturnType<typeof useDeckEditor>;
