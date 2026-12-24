"use client";

/** The lesson list's actions: pick, add (blank, quiz, section, from a template), rename, duplicate, move, delete. */
import { addBlock, addLesson, deleteLesson, duplicateLesson, moveLesson, updateLesson, type Y } from "@carmia/collab";
import type { Block, BlockInput, Course, Lesson } from "@carmia/schema";
import { useMemo, type RefObject } from "react";
import type { OutlineActions } from "../LessonOutline";
import type { Guard } from "./use-edit-guards";
import type { WorkspaceView } from "./use-workspace-nav";

export function useOutlineActions({
  doc,
  enabled,
  liveCourse,
  liveLesson,
  safe,
  step,
  fail,
  saveTemplate,
  setLessonId,
  setSelectedId,
  setView,
  titleNext,
}: {
  doc: Y.Doc;
  /** False until the course and a lesson are loaded. */
  enabled: boolean;
  liveCourse: RefObject<Course | null>;
  liveLesson: RefObject<Lesson | undefined>;
  safe: Guard;
  step: Guard;
  fail: (e: unknown) => void;
  saveTemplate: (blocks: Block[], lessonTitle?: string) => void;
  setLessonId: (id: string) => void;
  setSelectedId: (id: string | null) => void;
  setView: (view: WorkspaceView) => void;
  /** A lesson was just added: put the cursor in its title. */
  titleNext: (id: string) => void;
}) {
  return useMemo((): OutlineActions | null => {
    if (!enabled) return null;
    // The latest course and lesson, read when an action runs (not captured), so these actions stay the
    // same objects while typing and the lesson list doesn't re-render on every keystroke.
    const cur = () => ({ course: liveCourse.current!, lesson: liveLesson.current! });
    /** Where a new lesson goes: right after the open one. */
    const afterCurrent = () => {
      const { course, lesson } = cur();
      return course.lessons.indexOf(lesson) + 1;
    };
    const pick = (id: string) => (setLessonId(id), setSelectedId(null), setView("lesson"));
    /** Open a lesson just added, ready to be named. */
    const name = (id: string) => (pick(id), titleNext(id));
    return {
      select: pick,
      add: step(safe(() => name(addLesson(doc, { title: "Untitled lesson" }, afterCurrent())))),
      addQuiz: step(safe(() => name(addLesson(doc, { title: "Quiz", type: "quiz" }, afterCurrent())))),
      addFromTemplate: (templateId: string) => {
        fetch(`/api/templates/${encodeURIComponent(templateId)}`)
          .then(async (r) => {
            const d = await r.json();
            if (!r.ok) throw new Error(d.error ?? "Couldn't load the template.");
            // The new lesson and all its blocks land as one undo step.
            step(safe(() => {
              let id = "";
              doc.transact(() => {
                id = addLesson(doc, { title: String(d.name || "Untitled lesson").slice(0, 200) }, afterCurrent());
                for (const b of d.blocks as BlockInput[]) addBlock(doc, id, b);
              });
              pick(id);
            }))();
          })
          .catch(fail);
      },
      addSection: step(safe(() => pick(addLesson(doc, { title: "Untitled lesson", section: "New section" }, afterCurrent())))),
      openBanks: () => (setView("banks"), setSelectedId(null)),
      openGlossary: () => (setView("glossary"), setSelectedId(null)),
      saveTemplate: (id: string) => {
        const l = cur().course.lessons.find((x) => x.id === id);
        if (l && l.blocks.length) saveTemplate(l.blocks, l.title);
        else fail(new Error("That lesson has no blocks to save."));
      },
      rename: step(safe((id: string, title: string) => updateLesson(doc, id, { title }))),
      setSection: step(safe((id: string, title: string | null) => updateLesson(doc, id, { section: title }))),
      duplicate: step(safe((id: string) => pick(duplicateLesson(doc, id)))),
      move: step(safe((id: string, to: number) => moveLesson(doc, id, to))),
      remove: step(safe((id: string) => {
        const { course, lesson } = cur();
        const i = course.lessons.findIndex((l) => l.id === id);
        deleteLesson(doc, id);
        if (id === lesson.id) pick(course.lessons[i + 1]?.id ?? course.lessons[i - 1]!.id);
      })),
    };
  }, [doc, enabled, liveCourse, liveLesson, safe, step, fail, saveTemplate, setLessonId, setSelectedId, setView, titleNext]);
}
