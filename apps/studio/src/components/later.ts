"use client";

import dynamic from "next/dynamic";
import { useEffect, type ComponentType } from "react";

/** What `later()` components still have to fetch. */
const waiting = new Set<() => Promise<unknown>>();

/**
 * A component whose code isn't needed until it opens (a dialog, a side panel), so the page starts without it. Pages that
 * use these call `useLoadTheRest()`, which fetches them all once the page is idle: the first click finds them ready.
 */
export function later<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  waiting.add(load);
  return dynamic(load, { ssr: false }) as ComponentType<P>;
}

/**
 * Fetch everything `later()` put off, when the browser has nothing better to do. It also means a tab left open while
 * Carmia is upgraded already has its dialogs: the old version's files are gone by then.
 */
export function useLoadTheRest() {
  useEffect(() => {
    const go = () => {
      for (const load of waiting) load().then(() => waiting.delete(load), () => undefined); // opening it asks again
    };
    // Safari has no requestIdleCallback.
    if (!("requestIdleCallback" in window)) {
      const t = setTimeout(go, 1500);
      return () => clearTimeout(t);
    }
    const id = requestIdleCallback(go, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }, []);
}
