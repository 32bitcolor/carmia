"use client";

/** Wrappers every editor edit goes through: `safe` turns a thrown error into a toast, `step` makes it its own undo step. */
import type { Y } from "@carmia/collab";
import { useCallback, useRef } from "react";

export type Guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => void;

export function useEditGuards(undo: Y.UndoManager | null, fail: (e: unknown) => void) {
  const safe: Guard = useCallback(<A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    try {
      fn(...a);
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  // Discrete actions are always their own undo step; only continuous typing merges.
  const step: Guard = useCallback(<A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
    undo?.stopCapturing();
    fn(...a);
    undo?.stopCapturing();
  }, [undo]);

  return { safe, step };
}

/** A ref that always holds the latest render's value: actions built once read it when they run. */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}
