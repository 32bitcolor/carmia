"use client";

/** The block toolbar's "More" menu: Copy, Cut and Paste (the block clipboard), with their shortcuts. */
import { ClipboardPaste, Copy, MoreHorizontal, Scissors } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { BlockClipboardActions } from "./workspace/use-block-clipboard";

const MENU_WIDTH = 260;

export function BlockMoreMenu({ blockId, label, clipboard }: { blockId: string; label: string; clipboard: BlockClipboardActions }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const key = (k: string) => (mac ? `⌘${k}` : `Ctrl+${k}`);

  // Floating editor UI renders into document.body (canvas blocks are stacking contexts that would clip it).
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    setAt({ top: r.bottom + 6, left: Math.max(8, Math.min(r.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8)) });
  }, [open]);

  // The menu is in the DOM once it has a position: focus its first item then.
  useEffect(() => {
    if (open && at) menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open, at]);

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
      const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
      const i = items.indexOf(document.activeElement as HTMLElement);
      const go = (j: number) => (e.preventDefault(), e.stopPropagation(), items[(j + items.length) % items.length]?.focus());
      if (e.key === "ArrowDown") go(i + 1);
      else if (e.key === "ArrowUp") go(i - 1);
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(items.length - 1);
    };
    const scroll = () => close(false);
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", keys, true);
    window.addEventListener("resize", scroll);
    document.addEventListener("scroll", scroll, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("resize", scroll);
      document.removeEventListener("scroll", scroll, true);
    };
  }, [open]);

  const items = [
    { label: "Copy", hint: key("C"), icon: <Copy size={14} />, run: () => clipboard.copy([blockId]) },
    { label: "Cut", hint: key("X"), icon: <Scissors size={14} />, run: () => clipboard.cut([blockId]) },
    { label: "Paste after this block", hint: key("V"), icon: <ClipboardPaste size={14} />, run: () => clipboard.paste(blockId) },
  ];
  return (
    <>
      <button ref={button} type="button" className="ed-tool" aria-label="More block actions" title="More block actions" aria-haspopup="menu" aria-expanded={open} onClick={() => (setOpen((o) => !o), setAt(null))}>
        <MoreHorizontal size={15} />
      </button>
      {open &&
        at &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            aria-label={`${label} block`}
            style={{ top: at.top, left: at.left, width: MENU_WIDTH }}
            className="fixed z-50 rounded-xl border border-line bg-white p-1.5 font-sans text-ink shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]"
          >
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-keyshortcuts={it.hint.replace("⌘", "Meta+").replace("Ctrl+", "Control+")}
                className="flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 hover:bg-black/[0.04] hover:text-ink focus:bg-black/[0.04] focus:text-ink focus:outline-none"
                onClick={() => {
                  setOpen(false);
                  setAt(null);
                  button.current?.focus();
                  it.run();
                }}
              >
                {it.icon}
                <span className="flex-1 whitespace-nowrap">{it.label}</span>
                <kbd className="shrink-0 font-sans text-[11.5px] text-ink-3">{it.hint}</kbd>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
