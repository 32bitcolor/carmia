"use client";
import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** False while rendering on the server and hydrating, true after: for output that depends on the browser (time zone, locale). */
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);

/**
 * A date in the reader's own time zone and locale once hydrated; before that, the same date in UTC and US English,
 * which is what the server renders, so hydration never sees two different dates (React error #418).
 */
export const shortDate = (iso: string | Date, hydrated: boolean) =>
  hydrated ? new Date(iso).toLocaleDateString() : new Date(iso).toLocaleDateString("en-US", { timeZone: "UTC" });
