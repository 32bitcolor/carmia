"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Minus, Plus, X } from "lucide-react";

/** Keyboard behavior for a popup menu: focus the first item, arrows move, Esc closes, a click outside closes. */
export function useMenu(open: boolean, onClose: () => void, ref: React.RefObject<HTMLElement | null>, opener?: React.RefObject<HTMLElement | null>) {
  // The latest close, without re-running the effect (which would move focus back to the first item).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const close = () => closeRef.current();
    if (!open) return;
    const items = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled]),[role="menuitemcheckbox"]:not([disabled])') ?? [])];
    items()[0]?.focus();
    const down = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node) || opener?.current?.contains(e.target as Node)) return;
      close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        opener?.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Home" || e.key === "End") {
        e.preventDefault();
        e.stopPropagation();
        const els = items();
        const i = els.indexOf(document.activeElement as HTMLElement);
        const next = e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length;
        els[next]?.focus();
      } else if (e.key === "Tab") close();
    };
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key, true);
    return () => (window.removeEventListener("mousedown", down), window.removeEventListener("keydown", key, true));
  }, [open, ref, opener]);
}

export const menuBox = "z-50 min-w-56 rounded-xl border border-line bg-white p-1.5 text-left shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)]";
export const menuItem =
  "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13.5px] text-ink-2 hover:bg-black/[0.04] hover:text-ink focus:bg-black/[0.04] focus:text-ink focus:outline-none disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent";
export const menuHeading = "px-2.5 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3";

export function MenuItem({ icon, label, hint, onSelect, disabled, danger, title }: { icon?: ReactNode; label: string; hint?: string; onSelect?: () => void; disabled?: boolean; danger?: boolean; title?: string }) {
  return (
    <button type="button" role="menuitem" disabled={disabled} title={title} className={`${menuItem} ${danger ? "text-red-700 hover:text-red-800 focus:text-red-800" : ""}`} onClick={onSelect}>
      {icon && <span className="grid size-4 shrink-0 place-items-center" aria-hidden="true">{icon}</span>}
      <span className="flex-1">{label}</span>
      {hint && <span className="text-[11.5px] text-ink-3">{hint}</span>}
    </button>
  );
}

/** A side panel: heading, optional minimize, close; body scrolls; optional footer. */
export function Panel({ title, icon, onClose, children, footer, minimized, onMinimize, describedBy }: { title: string; icon?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; minimized?: boolean; onMinimize?: () => void; describedBy?: string }) {
  const id = useId();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // Opening a panel moves focus into it (its first field, else its heading).
    const el = ref.current?.querySelector<HTMLElement>("[data-autofocus]") ?? ref.current?.querySelector<HTMLElement>("h2");
    el?.focus({ preventScroll: true });
  }, []);
  return (
    <section
      ref={ref}
      aria-labelledby={id}
      aria-describedby={describedBy}
      data-editor-panel=""
      className="flex min-h-0 flex-1 flex-col border-l border-line bg-white max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-[340px] max-lg:shadow-[-12px_0_32px_-16px_rgb(0_0_0/0.3)]"
      style={minimized ? { height: "auto" } : undefined}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.defaultPrevented) {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-3">
        {icon && <span className="text-ink-3" aria-hidden="true">{icon}</span>}
        <h2 id={id} tabIndex={-1} className="flex-1 truncate text-[14px] font-semibold outline-none">
          {title}
        </h2>
        {onMinimize && (
          <button type="button" className="btn-ghost h-8 px-2" aria-label={minimized ? `Expand ${title}` : `Minimize ${title}`} aria-expanded={!minimized} onClick={onMinimize}>
            {minimized ? <Plus size={15} /> : <Minus size={15} />}
          </button>
        )}
        <button type="button" className="btn-ghost h-8 px-2" aria-label={`Close ${title}`} onClick={onClose}>
          <X size={16} />
        </button>
      </header>
      {!minimized && (
        <>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-[13.5px]">{children}</div>
          {footer && <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-4 py-3">{footer}</footer>}
        </>
      )}
    </section>
  );
}

export function Toggle({ checked, onChange, label, id, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; id?: string; disabled?: boolean }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition disabled:opacity-50 ${checked ? "bg-accent" : "bg-black/15"}`}
    >
      <span className={`inline-block size-4 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${checked ? "translate-x-[18px]" : "translate-x-0.5"}`} />
    </button>
  );
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <p className={`rounded-lg border px-3 py-2 text-[12.5px] leading-relaxed ${tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-950" : "border-line bg-canvas text-ink-2"}`}>{children}</p>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line border-b-2 bg-white px-1.5 py-px font-sans text-[11px] font-semibold text-ink-2">{children}</kbd>;
}

/** A modal dialog (native <dialog>: focus trapping and Esc come with it). */
export function Dialog({ title, children, onClose, footer, open = true }: { title: string; children: ReactNode; onClose: () => void; footer?: ReactNode; open?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => (e.preventDefault(), onClose())}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-2xl border border-line bg-white p-0 text-ink shadow-[0_24px_64px_-16px_rgb(0_0_0/0.35)] backdrop:bg-black/30"
    >
      <div className="space-y-3 p-5">
        <h2 id={id} className="text-[16px] font-semibold">
          {title}
        </h2>
        <div className="space-y-3 text-[13.5px] leading-relaxed text-ink-2">{children}</div>
      </div>
      {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
    </dialog>
  );
}
