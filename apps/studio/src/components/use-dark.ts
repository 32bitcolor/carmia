"use client";

import { useSyncExternalStore } from "react";
import { APPEARANCE_COOKIE, asAppearance, type Appearance } from "@/lib/appearance";

const device = () => window.matchMedia("(prefers-color-scheme: dark)");
const chosen = () => asAppearance(document.documentElement.dataset.appearance);
const isDark = () => (chosen() ?? (device().matches ? "dark" : "light")) === "dark";
const saved = () => asAppearance(document.cookie.match(new RegExp(`(?:^|; )${APPEARANCE_COOKIE}=([^;]*)`))?.[1]);

const listeners = new Set<() => void>();
function subscribe(changed: () => void) {
  listeners.add(changed);
  const media = device();
  // Changed in another tab: this one follows when it's looked at again.
  const catchUp = () => {
    const to = saved();
    if (document.visibilityState === "visible" && to && to !== chosen()) show(to);
  };
  media.addEventListener("change", changed);
  document.addEventListener("visibilitychange", catchUp);
  return () => {
    listeners.delete(changed);
    media.removeEventListener("change", changed);
    document.removeEventListener("visibilitychange", catchUp);
  };
}

function show(to: Appearance) {
  document.documentElement.dataset.appearance = to;
  listeners.forEach((l) => l());
}

export function setAppearance(to: Appearance) {
  document.cookie = `${APPEARANCE_COOKIE}=${to}; path=/; max-age=31536000; samesite=lax`;
  show(to);
}

/** Whether the studio is dark now. False while the page is being drawn on the server, which can't see the device. */
export const useDark = () => useSyncExternalStore(subscribe, isDark, () => false);
