"use client";

/** Where the editor is: the open lesson, the selected block and the page (lesson, banks, glossary), plus jumps to them. */
import type { FindHit } from "@carmia/collab";
import type { Course } from "@carmia/schema";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useRef, useState } from "react";
import type { ThreadComment } from "../../review/Thread";

export type WorkspaceView = "lesson" | "banks" | "glossary";

export function useWorkspaceNav(course: Course | null, provider: HocuspocusProvider | null, startAt: { lessonId: string; blockId?: string } | undefined) {
  const [lessonId, setLessonId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<WorkspaceView>("lesson");

  // Share which block I'm on, so co-editors see it.
  useEffect(() => {
    provider?.setAwarenessField("blockId", selectedId ?? undefined);
  }, [provider, selectedId]);

  // Opened from a link to one block (?lesson=…&block=…, e.g. from Question results): go there once.
  const startedAt = useRef(false);
  useEffect(() => {
    if (startedAt.current || !course || !startAt) return;
    startedAt.current = true;
    if (!course.lessons.some((l) => l.id === startAt.lessonId)) return;
    setLessonId(startAt.lessonId);
    setView("lesson");
    if (startAt.blockId) {
      setSelectedId(startAt.blockId);
      setTimeout(() => document.querySelector(`[data-block-id="${startAt.blockId}"]`)?.scrollIntoView({ block: "center" }), 300);
    }
  }, [course, startAt]);

  // Keep the selected block in view when it changes (keyboard, or just added). One too tall to fit shows its start,
  // unless part of it is on screen already: pressing in the middle of a long block must not move the page.
  useEffect(() => {
    if (!selectedId) return;
    // A new block grows in steps, and each one can move the page (Safari goes to its end) and cancel a smooth scroll on
    // its way: so its start is put back every time, at once, until the person does something themselves.
    const grown = new ResizeObserver(([entry]) => {
      const el = entry!.target;
      if (el.getBoundingClientRect().height > innerHeight - 160) el.scrollIntoView({ block: "start", behavior: "instant" });
    });
    const theirs = new AbortController();
    const stop = () => (grown.disconnect(), theirs.abort());
    for (const what of ["wheel", "touchstart", "pointerdown", "keydown"]) addEventListener(what, stop, { capture: true, passive: true, signal: theirs.signal });
    let frame = 0;
    const show = (tries: number) => {
      const el = document.querySelector(`[data-block-id="${selectedId}"]`);
      // A block just added is selected a moment before it's on the page, then grows as its code and pictures arrive.
      if (!el) return void (tries && (frame = requestAnimationFrame(() => show(tries - 1))));
      const isNew = tries < 60;
      const { top, bottom, height } = el.getBoundingClientRect();
      const tall = height > innerHeight - 160;
      if (tall && !isNew && top < innerHeight * 0.6 && bottom > innerHeight * 0.4) return;
      el.scrollIntoView({ block: tall ? "start" : "nearest", behavior: "smooth" });
      if (isNew && !theirs.signal.aborted) grown.observe(el);
    };
    show(60);
    const settled = setTimeout(stop, 10_000);
    return () => (cancelAnimationFrame(frame), clearTimeout(settled), stop());
  }, [selectedId]);

  /** From the Check panel: open the issue's lesson (if it still exists) and select its block, or nothing. */
  const showIssue = (lid?: string, bid?: string) => {
    if (lid && course?.lessons.some((l) => l.id === lid)) setLessonId(lid);
    setView("lesson");
    setSelectedId(bid ?? null);
    if (bid) setTimeout(() => document.querySelector(`[data-block-id="${bid}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
  };
  /** From a comment: open its lesson (if it still exists) and select its block (if it has one). */
  const showComment = (c: ThreadComment) => {
    if (c.lessonId && course?.lessons.some((l) => l.id === c.lessonId)) setLessonId(c.lessonId);
    setView("lesson");
    if (c.blockId) setSelectedId(c.blockId);
  };
  /** From a find result: open its lesson and select its block. */
  const showHit = (h: FindHit) => {
    if (h.lessonId) setLessonId(h.lessonId);
    setView("lesson");
    setSelectedId(h.blockId);
  };

  return { lessonId, setLessonId, selectedId, setSelectedId, view, setView, showIssue, showComment, showHit };
}
