"use client";

/** Manage blocks (Rise): the ticked blocks of the open lesson and the bulk actions on them. */
import { copyBlocks, deleteBlocks, duplicateBlocks, moveBlocks, styleBlocks, type Y } from "@carmia/collab";
import type { Block, Course, Lesson } from "@carmia/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ManageState } from "../LessonCanvas";
import type { ManageBlockActions } from "../ManageBlocksBar";
import type { Guard } from "./use-edit-guards";

export function useManageBlocks({
  doc,
  course,
  lesson,
  safe,
  step,
  notify,
  saveTemplate,
}: {
  doc: Y.Doc;
  course: Course | null;
  lesson: Lesson | undefined;
  safe: Guard;
  step: Guard;
  notify: (text: string) => void;
  saveTemplate: (blocks: Block[]) => void;
}) {
  // Null when the mode is off, else the ticked block ids.
  const [managed, setManaged] = useState<Set<string> | null>(null);
  const anchor = useRef<string | null>(null);

  // Leave the mode when the lesson changes.
  useEffect(() => setManaged(null), [lesson?.id]);

  const manageState: ManageState | undefined = useMemo(() => {
    if (!managed || !lesson) return undefined;
    return {
      selected: managed,
      toggle: (id, range) => {
        const ids = lesson.blocks.map((b) => b.id);
        const next = new Set(managed);
        if (range && anchor.current && ids.includes(anchor.current)) {
          const [a, b] = [ids.indexOf(anchor.current), ids.indexOf(id)].sort((x, y) => x - y);
          for (const x of ids.slice(a!, b! + 1)) next.add(x);
        } else if (next.has(id)) next.delete(id);
        else next.add(id);
        anchor.current = id;
        setManaged(next);
      },
    };
  }, [managed, lesson]);

  const manageActions: ManageBlockActions | null = useMemo(() => {
    if (!managed || !lesson) return null;
    const ids = [...managed];
    const n = `${ids.length} block${ids.length === 1 ? "" : "s"}`;
    const title = (id: string) => course?.lessons.find((l) => l.id === id)?.title || "the lesson";
    return {
      duplicate: step(safe(() => {
        setManaged(new Set(duplicateBlocks(doc, ids)));
        notify(`Duplicated ${n}. The copies are selected.`);
      })),
      remove: step(safe(() => {
        deleteBlocks(doc, ids);
        setManaged(new Set());
        notify(`Deleted ${n}. Ctrl+Z brings them back.`);
      })),
      moveTo: step(safe((to: string) => {
        moveBlocks(doc, ids, to);
        setManaged(new Set());
        notify(`Moved ${n} to the end of “${title(to)}”.`);
      })),
      copyTo: step(safe((to: string) => {
        copyBlocks(doc, ids, to);
        notify(`Copied ${n} to the end of “${title(to)}”.`);
      })),
      style: step(safe((style: Record<string, unknown>) => {
        styleBlocks(doc, ids, style);
        notify(`Styled ${n}.`);
      })),
      saveTemplate: () => saveTemplate(lesson.blocks.filter((b) => managed.has(b.id))),
    };
  }, [managed, lesson, course, doc, step, safe, notify, saveTemplate]);

  return { managed, setManaged, manageState, manageActions };
}
