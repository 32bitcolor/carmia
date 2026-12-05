import { useSyncExternalStore } from "react";
import type { StoryRuntime } from "../engine/runtime.ts";

/** Re-render whenever the runtime changes. */
export function useRuntime(rt: StoryRuntime): number {
  return useSyncExternalStore(
    (fn) => rt.subscribe(fn),
    () => rt.getVersion(),
    () => rt.getVersion(),
  );
}
