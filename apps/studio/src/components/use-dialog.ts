"use client";

import { useEffect, useRef, useState } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), summary, iframe, audio[controls], video[controls], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';
const shown = (el: HTMLElement) => el.offsetParent !== null || getComputedStyle(el).position === "fixed";

/** Open dialogs, oldest first: only the newest answers the keyboard. */
const open: object[] = [];

/**
 * What makes a panel with aria-modal="true" really modal. Focus moves in when it opens (to the first field, else
 * the first button that isn't Close, unless something inside already took it), Tab stays inside, Escape calls
 * `onClose` (not while `busy`), and focus goes back to whatever opened it. Put the ref on the role="dialog" element.
 *
 * Leave out `onClose` for an editor with its own Escape. `guard` also catches focus that leaves through a frame,
 * where key presses can't be seen; don't use it for a dialog whose menus are drawn outside it. `panel`: a whole-screen
 * editor, where focus starts on the editor itself rather than in some setting.
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose?: () => void, { busy = false, guard = false, panel = false }: { busy?: boolean; guard?: boolean; panel?: boolean } = {}) {
  const box = useRef<T>(null);
  // Read while drawing for the first time: by the time effects run, an autoFocus field has already taken the focus.
  // Opened from a menu item, which goes away with its menu: that menu's button stands in for it.
  const [opener] = useState(() => {
    if (typeof document === "undefined") return null;
    const el = document.activeElement as HTMLElement | null;
    return el?.closest('[role="menu"]')?.parentElement?.querySelector<HTMLElement>('[aria-haspopup="menu"]') ?? el;
  });
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const me = {};
    open.push(me);
    const inside = () => [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(shown);
    if (!el.contains(document.activeElement)) {
      const all = inside();
      const first = panel ? undefined : (all.find((x) => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName)) ?? all.find((x) => x.tagName === "BUTTON" && !/^Close\b/.test(x.getAttribute("aria-label") ?? "")) ?? all[0]);
      if (!first && !el.hasAttribute("tabindex")) el.tabIndex = -1;
      (first ?? el).focus({ preventScroll: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (open.at(-1) !== me || e.defaultPrevented) return;
      if (e.key === "Escape" && !latest.current.busy) return latest.current.onClose?.();
      if (e.key !== "Tab") return;
      const all = inside();
      const at = document.activeElement;
      // A disabled or removed button leaves focus on the page: bring it back in.
      if (at === document.body || at === el) (e.preventDefault(), (e.shiftKey ? all.at(-1) : all[0])?.focus());
      else if (e.shiftKey && at === all[0]) (e.preventDefault(), all.at(-1)?.focus());
      else if (!e.shiftKey && at === all.at(-1)) (e.preventDefault(), all[0]?.focus());
    };
    const onFocus = (e: FocusEvent) => {
      if (open.at(-1) === me && e.target instanceof Node && !el.contains(e.target)) inside()[0]?.focus();
    };
    window.addEventListener("keydown", onKey);
    if (guard) document.addEventListener("focusin", onFocus);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
      open.splice(open.indexOf(me), 1);
      // Only if focus is still ours to give back: closing may have moved it somewhere on purpose.
      const at = document.activeElement;
      if (opener?.isConnected && (at === null || at === document.body || el.contains(at))) opener.focus({ preventScroll: true });
    };
  }, [guard, panel, opener]);
  return box;
}
