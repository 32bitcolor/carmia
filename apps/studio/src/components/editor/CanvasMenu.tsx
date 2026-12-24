"use client";

/** A button on the canvas with a menu that floats above everything: block and table tools. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { createPortal } from "react-dom";

export interface MenuItem {
  label: string;
  icon: ReactNode;
  run: () => void;
  /** Its keyboard shortcut. */
  hint?: string;
  disabled?: boolean;
  danger?: boolean;
  /** Starts a new group. */
  group?: boolean;
}

export function CanvasMenu({ label, title = label, menuLabel, className, icon, items, width = 260, tabIndex, onOpen, buttonRef }: { label: string; title?: string; menuLabel: string; className: string; icon: ReactNode; items: MenuItem[]; width?: number; tabIndex?: number; onOpen?: (open: boolean) => void; buttonRef?: Ref<HTMLButtonElement> }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const told = useRef(onOpen);
  told.current = onOpen;
  useEffect(() => told.current?.(open), [open]);

  // Floating editor UI renders into document.body (canvas blocks are stacking contexts that would clip it).
  const tall = items.length * 36 + items.filter((x) => x.group).length * 10 + 14;
  const place = useCallback(() => {
    const r = button.current?.getBoundingClientRect();
    if (!r) return null;
    return { top: r.bottom + 6 + tall > window.innerHeight - 8 && r.top - 6 - tall > 8 ? r.top - 6 - tall : r.bottom + 6, left: Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8)) };
  }, [tall, width]);
  useLayoutEffect(() => {
    if (open) setAt(place());
  }, [open, place]);
  // The menu follows its button while open: selecting a block opens the Settings panel a moment later, which
  // narrows and scrolls the canvas, and the canvas can be scrolled with the menu open. It closes only once its
  // button is gone or out of sight.
  useEffect(() => {
    if (!open) return;
    let frame = requestAnimationFrame(function follow() {
      const b = button.current;
      const r = b?.getBoundingClientRect();
      if (!b?.isConnected || !r || r.bottom < 0 || r.top > window.innerHeight || (r.width === 0 && r.height === 0)) {
        setOpen(false);
        setAt(null);
        return;
      }
      const next = place();
      if (next) setAt((cur) => (cur && cur.top === next.top && cur.left === next.left ? cur : next));
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, place]);

  // The menu is in the DOM once it has a position: focus its first item then.
  const shown = open && !!at;
  useEffect(() => {
    if (shown) menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus({ preventScroll: true });
  }, [shown]);

  useEffect(() => {
    if (!open) return;
    const close = (refocus: boolean) => {
      setOpen(false);
      setAt(null);
      if (refocus) button.current?.focus();
    };
    const down = (e: PointerEvent) => !menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node) && close(false);
    const keys = (e: KeyboardEvent) => {
      if (e.key === "Escape") return (e.preventDefault(), e.stopPropagation(), close(true));
      if (e.key === "Tab") return close(false);
      const all = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
      const i = all.indexOf(document.activeElement as HTMLElement);
      const go = (j: number) => (e.preventDefault(), e.stopPropagation(), all[(j + all.length) % all.length]?.focus());
      if (e.key === "ArrowDown") go(i + 1);
      else if (e.key === "ArrowUp") go(i - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(all.length - 1);
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", keys, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", keys, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={(el) => {
          button.current = el;
          if (typeof buttonRef === "function") buttonRef(el);
          else if (buttonRef) buttonRef.current = el;
        }}
        type="button"
        className={className}
        tabIndex={tabIndex}
        aria-label={label}
        title={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (setOpen((o) => !o), setAt(null))}
      >
        {icon}
      </button>
      {open &&
        at &&
        createPortal(
          <div ref={menu} role="menu" aria-label={menuLabel} style={{ top: at.top, left: at.left, width }} className="fixed z-50 rounded-xl border border-line bg-white p-1.5 font-sans text-ink shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]">
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={it.disabled}
                aria-keyshortcuts={it.hint?.replace("⌘", "Meta+").replace("Ctrl+", "Control+")}
                className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 hover:bg-black/[0.04] focus:bg-black/[0.04] focus:outline-none disabled:opacity-40 disabled:hover:bg-transparent ${it.danger ? "hover:text-red-700 focus:text-red-700" : "hover:text-ink focus:text-ink"} ${it.group ? "relative mt-2.5 before:absolute before:inset-x-0 before:-top-[5px] before:border-t before:border-line" : ""}`}
                onClick={() => {
                  setOpen(false);
                  setAt(null);
                  button.current?.focus();
                  it.run();
                }}
              >
                {it.icon}
                <span className="flex-1 whitespace-nowrap">{it.label}</span>
                {it.hint && <kbd className="shrink-0 font-sans text-[11.5px] text-ink-3">{it.hint}</kbd>}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
