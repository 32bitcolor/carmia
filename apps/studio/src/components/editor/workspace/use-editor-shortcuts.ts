"use client";

/** The editor's keyboard: undo/redo and find everywhere; block shortcuts (and Manage blocks') when not typing. */
import type { Y } from "@carmia/collab";
import type { Lesson } from "@carmia/schema";
import { useEffect } from "react";
import type { CanvasActions } from "../LessonCanvas";
import type { ManageBlockActions } from "../ManageBlocksBar";
import { isTextTarget } from "../use-course-doc";

export function useEditorShortcuts({
  undo,
  actions,
  lesson,
  selectedId,
  readOnly,
  overlayOpen,
  managed,
  manageActions,
  onFind,
  setManaged,
  setPickerAt,
  setSelectedId,
}: {
  undo: Y.UndoManager | null;
  actions: CanvasActions | null;
  lesson: Lesson | undefined;
  selectedId: string | null;
  readOnly: boolean;
  /** Preview, the scenario map or the canvas editor is open: block shortcuts are off. */
  overlayOpen: boolean;
  managed: Set<string> | null;
  manageActions: ManageBlockActions | null;
  onFind: () => void;
  setManaged: (ids: Set<string> | null) => void;
  setPickerAt: (index: number) => void;
  setSelectedId: (id: string | null) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) undo?.redo();
        else undo?.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") return (e.preventDefault(), void undo?.redo());
      // Ctrl/Cmd+H (Ctrl/Cmd+Shift+F too): course-wide find and replace.
      if (mod && (e.key.toLowerCase() === "h" || (e.shiftKey && e.key.toLowerCase() === "f"))) return (e.preventDefault(), onFind());
      // A key somebody already used isn't a block shortcut: Backspace that takes away an empty list item removes the
      // field it was pressed in, and Safari no longer calls that a text field, so the whole block was deleted.
      if (e.defaultPrevented) return;
      if (overlayOpen || readOnly || isTextTarget(e.target) || !actions || !lesson) return;
      if (managed) {
        if (e.key === "Escape") (e.preventDefault(), setManaged(null));
        else if (mod && e.key.toLowerCase() === "a") (e.preventDefault(), setManaged(new Set(lesson.blocks.map((b) => b.id))));
        else if ((e.key === "Delete" || e.key === "Backspace") && managed.size) (e.preventDefault(), manageActions?.remove());
        else if (mod && e.key.toLowerCase() === "d" && managed.size) (e.preventDefault(), manageActions?.duplicate());
        return;
      }
      const i = lesson.blocks.findIndex((b) => b.id === selectedId);
      if (e.key === "/") {
        e.preventDefault();
        setPickerAt(i >= 0 ? i + 1 : lesson.blocks.length);
      } else if (i < 0) return;
      else if (e.key === "Delete" || e.key === "Backspace") (e.preventDefault(), actions.remove(selectedId!));
      else if (mod && e.key.toLowerCase() === "d") (e.preventDefault(), actions.duplicate(selectedId!));
      else if (e.altKey && e.key === "ArrowUp" && i > 0) (e.preventDefault(), actions.move(selectedId!, i - 1));
      else if (e.altKey && e.key === "ArrowDown" && i < lesson.blocks.length - 1) (e.preventDefault(), actions.move(selectedId!, i + 1));
      else if (e.key === "ArrowUp" && i > 0) (e.preventDefault(), setSelectedId(lesson.blocks[i - 1]!.id));
      else if (e.key === "ArrowDown" && i < lesson.blocks.length - 1) (e.preventDefault(), setSelectedId(lesson.blocks[i + 1]!.id));
      else if (e.key === "Escape") setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, actions, lesson, selectedId, readOnly, overlayOpen, managed, manageActions, onFind, setManaged, setPickerAt, setSelectedId]);
}
