"use client";

/**
 * How forms and inline editors write to the course: the selected block's, the open lesson's (quiz),
 * the course's (glossary, footnotes) and a question bank's form ops, the inline-edit bridge, and rich-text refs.
 * Typing in a text field merges into one undo step; every other change is its own step.
 */
import type { EditBridge } from "@carmia/blocks";
import { addTextFonts, editBankArray, editBlockArray, editCourseArray, editLessonArray, setBankField, setBlockField, setCourseField, setLessonField, type Y } from "@carmia/collab";
import { withKind, type Block, type Course, type Lesson } from "@carmia/schema";
import { useCallback, useMemo } from "react";
import { itemKeys } from "../item-keys";
import type { OutlineLesson } from "../LessonOutline";
import { MediaStarter } from "../MediaStarter";
import { RichField } from "../RichField";
import { TableTools } from "../TableTools";
import type { RichRefs } from "../rich-refs";
import type { FormOps } from "../SchemaForm";
import type { Guard } from "./use-edit-guards";
import { uid } from "@/lib/uid";

export function useFormOps({ doc, selected, lesson, safe, step }: { doc: Y.Doc; selected: Block | null; lesson: Lesson | undefined; safe: Guard; step: Guard }) {
  const bridge: EditBridge = useMemo(
    () => ({
      setField: (blockId, path, value) => safe(setBlockField)(doc, blockId, path, value),
      RichEditor: RichField,
      Starter: MediaStarter,
      TableTools,
      itemKeys: (blockId, field, above) => itemKeys(doc, blockId, field, above, (change) => step(safe(() => doc.transact(change)))()),
    }),
    [doc, safe, step],
  );

  const ops: FormOps | null = useMemo(
    () =>
      selected
        ? {
            // Layout/style picks are discrete steps; typing in content fields merges.
            set: (path, value) => {
              // Switching question kind fills the new kind's fields in the same step.
              if (selected.type === "knowledge-check" && path.length === 2 && path[0] === "content" && path[1] === "kind")
                return step(safe(setBlockField))(doc, selected.id, ["content"], withKind(selected.content, value as never));
              (path[0] === "content" && typeof value === "string" ? safe(setBlockField) : step(safe(setBlockField)))(doc, selected.id, path, value);
            },
            array: (path, op) => step(safe(editBlockArray))(doc, selected.id, path, op),
          }
        : null,
    [doc, selected, safe, step],
  );

  // Quiz settings/questions and question banks: typing merges, everything else is a discrete step.
  const lessonOps: FormOps | null = useMemo(
    () =>
      lesson
        ? {
            set: (path, value) => (typeof value === "string" ? safe(setLessonField) : step(safe(setLessonField)))(doc, lesson.id, path, value),
            array: (path, op) => step(safe(editLessonArray))(doc, lesson.id, path, op),
          }
        : null,
    [doc, lesson, safe, step],
  );

  // Glossary and footnotes (course-level lists).
  const courseOps: FormOps = useMemo(
    () => ({
      set: (path, value) => (typeof value === "string" ? safe(setCourseField) : step(safe(setCourseField)))(doc, path, value),
      array: (path, op) => step(safe(editCourseArray))(doc, path, op),
    }),
    [doc, safe, step],
  );

  const bankOps = useCallback(
    (bankId: string): FormOps => ({
      set: (path, value) => (typeof value === "string" ? safe(setBankField) : step(safe(setBankField)))(doc, bankId, path, value),
      array: (path, op) => step(safe(editBankArray))(doc, bankId, path, op),
    }),
    [doc, safe, step],
  );

  return { bridge, ops, lessonOps, courseOps, bankOps };
}

/** Set (or, with null, remove) the language of words used in titles and headings. */
export function usePhrases({ doc, liveCourse, safe, step }: { doc: Y.Doc; liveCourse: { readonly current: Course | null }; safe: Guard; step: Guard }) {
  return useCallback(
    (text: string, lang: string | null) => {
      const at = liveCourse.current?.phrases.findIndex((p) => p.text.trim() === text) ?? -1;
      if (at >= 0 && lang) return step(safe(setCourseField))(doc, ["phrases", at, "lang"], lang);
      if (at >= 0) return step(safe(editCourseArray))(doc, ["phrases"], { remove: at });
      if (lang) step(safe(editCourseArray))(doc, ["phrases"], { insert: { id: uid(), text, lang } });
    },
    [doc, liveCourse, safe, step],
  );
}

/** Glossary terms, lessons and quick-add actions for every rich-text field's link and term menus (null when read-only). */
export function useRichRefsValue({ doc, fontsLocked, glossary, outlineLessons, readOnly, safe, step }: { doc: Y.Doc; fontsLocked: boolean; glossary: Course["glossary"] | undefined; outlineLessons: OutlineLesson[]; readOnly: boolean; safe: Guard; step: Guard }) {
  return useMemo(
    (): RichRefs | null =>
      glossary && !readOnly
        ? {
            glossary: glossary.map((g) => ({ id: g.id, term: g.term })),
            lessons: outlineLessons.map((l) => ({ id: l.id, title: l.title })),
            addTerm: (term, definition) => {
              const id = uid();
              let ok = false;
              step(safe(() => (editCourseArray(doc, ["glossary"], { insert: { id, term, definition } }), (ok = true))))();
              return ok ? id : undefined;
            },
            addFootnote: (text) => {
              const id = uid();
              let ok = false;
              step(safe(() => (editCourseArray(doc, ["footnotes"], { insert: { id, text } }), (ok = true))))();
              return ok ? id : undefined;
            },
            addFonts: fontsLocked ? null : (faces) => step(safe(() => addTextFonts(doc, faces)))(),
          }
        : null,
    // Not the whole course: this is context for every rich-text field, and it must not change on every keystroke.
    [glossary, outlineLessons, doc, fontsLocked, safe, step, readOnly],
  );
}
