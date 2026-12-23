import { useCallback, useEffect, useRef, useState } from "react";
import type { CaptureOp } from "@carmia/capture";
import * as api from "./api";

export type SaveState = "idle" | "dirty" | "saving" | "saved" | "error";
const WAIT_MS = 700;

/**
 * Keeps the server's draft up to date with the edits: a moment after the last change, one save at a time, and once more
 * when the tab closes. `ops` and `base` are read at the moment of saving. `onStale` hears the capture's version when
 * someone else has published or recaptured it; the edits then wait, unsaved, for a decision.
 */
export function useAutosave({ id, ops, base, onStale, say }: { id: string; ops: () => CaptureOp[]; base: () => number; onStale: (current: number) => void; say: (msg: string) => void }) {
  const [save, setSave] = useState<SaveState>("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dirty = useRef(false);
  const inflight = useRef<Promise<void> | null>(null);
  const live = useRef({ ops, base, onStale });
  live.current = { ops, base, onStale };

  /** Save now if anything changed. False when it couldn't be saved. */
  const flush = useCallback(
    async (keepalive = false): Promise<boolean> => {
      clearTimeout(timer.current);
      if (inflight.current) await inflight.current;
      if (!dirty.current) return true;
      dirty.current = false;
      setSave("saving");
      const list = live.current.ops();
      let ok = true;
      inflight.current = (list.length ? api.saveDraft(id, live.current.base(), list, { keepalive }).then(() => undefined) : api.deleteDraft(id))
        .then(() => {
          if (!dirty.current) setSave(list.length ? "saved" : "idle");
        })
        .catch((e: unknown) => {
          ok = false;
          dirty.current = true;
          if (e instanceof api.StaleDraftError) {
            setSave("dirty");
            live.current.onStale(Number.isFinite(e.current) ? e.current : live.current.base() + 1);
          } else {
            setSave("error");
            if (!(e instanceof api.ApiError && e.status === 404)) say(e instanceof Error ? e.message : "Couldn't save your draft.");
          }
        })
        .finally(() => {
          inflight.current = null;
        });
      await inflight.current;
      return ok;
    },
    [id, say],
  );

  const scheduleSave = useCallback(() => {
    dirty.current = true;
    setSave("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), WAIT_MS);
  }, [flush]);

  /** The server's draft is what's on screen. */
  const markSaved = useCallback(() => setSave("saved"), []);

  /** There are no edits to save (published, or let go of). */
  const markClean = useCallback(() => {
    dirty.current = false;
    setSave("idle");
  }, []);

  /** Delete the server's draft, after any save under way (which would bring it back). */
  const dropDraft = useCallback(async () => {
    clearTimeout(timer.current);
    if (inflight.current) await inflight.current;
    await api.deleteDraft(id);
    markClean();
  }, [id, markClean]);

  useEffect(() => {
    const before = (e: BeforeUnloadEvent) => {
      if (!dirty.current && !inflight.current) return;
      void flush(true);
      e.preventDefault();
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [flush]);

  return { save, flush, scheduleSave, markSaved, markClean, dropDraft };
}
