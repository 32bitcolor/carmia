"use client";

/** What AI assistants changed in this course, and undoing it: the newest first, as the person's own edit. */
import { type Y, revertChange } from "@carmia/collab";
import { useCallback, useEffect, useRef, useState } from "react";
import { assistantChangesAction, claimAssistantChangeAction, releaseAssistantChangeAction } from "@/app/assistant-change-actions";
import type { AssistantChangeInfo } from "@/lib/assistant-changes";
import type { Peer } from "../use-course-doc";
import type { Guard } from "./use-edit-guards";

/** How assistants sign their presence (lib/live-docs.ts). */
const isAssistant = (p: Peer) => p.name.endsWith(" (AI)");

export function useAssistantChanges({ courseId, doc, provider, peers, enabled, step, notify, fail }: { courseId: string; doc: Y.Doc; provider: object | null; peers: Peer[]; enabled: boolean; step: Guard; notify: (text: string, ms?: number) => void; fail: (e: unknown) => void }) {
  const [list, setList] = useState<{ changes: AssistantChangeInfo[]; total: number }>({ changes: [], total: 0 });
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const load = useCallback(async () => {
    const n = ++asked.current;
    const r = await assistantChangesAction(courseId).catch(() => null);
    if (r?.ok && r.data && n === asked.current) setList(r.data); // a later answer wins
  }, [courseId]);

  // An assistant's edit arrives through the live course; what it did is listed a moment later.
  const working = enabled && peers.some(isAssistant);
  useEffect(() => {
    if (!enabled) return;
    void load();
    const onFocus = () => void load();
    addEventListener("focus", onFocus);
    return () => removeEventListener("focus", onFocus);
  }, [enabled, working, load]);
  useEffect(() => {
    if (!working) return;
    let timer: ReturnType<typeof setTimeout>;
    const onUpdate = (_: Uint8Array, origin: unknown) => {
      if (origin !== provider) return;
      clearTimeout(timer);
      timer = setTimeout(load, 1200);
    };
    doc.on("update", onUpdate);
    return () => (clearTimeout(timer), doc.off("update", onUpdate));
  }, [working, doc, provider, load]);

  /** Undo one change. Returns whether it's done with (undone, or someone else just did). */
  const undoChange = useCallback(
    async (c: AssistantChangeInfo): Promise<boolean> => {
      setBusy(true);
      try {
        const r = await claimAssistantChangeAction(courseId, c.id);
        if (!r.ok) throw new Error(r.error);
        if (!r.data) return notify("Someone else has just undone that."), true;
        try {
          const { change } = r.data;
          let done = { changed: false, kept: 0 };
          step(() => (done = revertChange(doc, change)))();
          const left = done.kept ? `${done.kept === 1 ? "One place" : `${done.kept} places`} changed since then ${done.kept === 1 ? "was" : "were"} left as ${done.kept === 1 ? "it is" : "they are"}.` : "";
          notify(done.changed ? `Undone. ${left || "Undo brings it back."}` : left ? `Nothing undone. ${left}` : "Nothing to undo: that had already been changed back.", left ? 7000 : 4000);
          return true;
        } catch (e) {
          await releaseAssistantChangeAction(courseId, c.id).catch(() => {});
          throw e;
        }
      } catch (e) {
        fail(e);
        return false;
      } finally {
        await load();
        setBusy(false);
      }
    },
    [courseId, doc, step, notify, fail, load],
  );
  return { ...list, busy, load, undoChange };
}
export type AssistantChanges = ReturnType<typeof useAssistantChanges>;
