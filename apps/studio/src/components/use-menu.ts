"use client";

import { useEffect, useRef } from "react";

/**
 * The keyboard and pointer behavior of a menu button (the ARIA menu pattern). Put the ref on an element holding both
 * the button (aria-haspopup="menu") and the menu (role="menu" with role="menuitem" inside). While `open`: focus
 * starts on the first item, the arrow keys, Home and End move, Escape closes and goes back to the button, and Tab or
 * a press elsewhere closes. `close` may be a new function each time.
 */
export function useMenu<T extends HTMLElement = HTMLDivElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const button = el.querySelector<HTMLElement>('[aria-haspopup="menu"]');
    const items = () => [...el.querySelectorAll<HTMLElement>('[role="menu"] [role="menuitem"]:not([disabled])')].filter((x) => x.getClientRects().length > 0);
    items()[0]?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") return latest.current();
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        latest.current();
        return button?.focus();
      }
      const all = items();
      const i = all.indexOf(document.activeElement as HTMLElement);
      const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
      if (to === undefined || !all.length) return;
      e.preventDefault();
      e.stopPropagation();
      all[(to + all.length) % all.length]!.focus();
    };
    const onDown = (e: PointerEvent) => !el.contains(e.target as Node) && latest.current();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown, true);
      // The chosen item is gone, or on its way out: don't leave the keyboard at the top of the page.
      const at = document.activeElement;
      if (at === document.body || at?.closest('[role="menu"]')) button?.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}
