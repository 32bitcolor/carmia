"use client";
import { useEffect, useRef } from "react";

/**
 * Put inside a horizontally scrolling tab strip: on narrow screens it scrolls the current tab
 * (aria-current="page" or aria-selected="true") into view, so "Single sign-on" isn't cut off.
 */
export function ShowActiveTab() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const strip = ref.current?.parentElement;
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"], [aria-selected="true"]');
    if (!strip || !active || strip.scrollWidth <= strip.clientWidth) return;
    const s = strip.getBoundingClientRect(), a = active.getBoundingClientRect();
    if (a.left >= s.left && a.right <= s.right) return;
    strip.scrollLeft += a.left - s.left - (s.width - a.width) / 2;
  });
  return <span ref={ref} hidden />;
}
