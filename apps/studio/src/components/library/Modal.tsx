"use client";

import { X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A dialog: focus moves in on open (first field, else first button), stays
 * inside while it's open, Escape or the backdrop closes it, and focus goes
 * back to whatever opened it.
 */
export function Modal({ title, onClose, children, footer, width = 520, busy = false }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number; busy?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const el = box.current;
    (el?.querySelector<HTMLElement>("input:not([type=hidden]), select, textarea") ?? el?.querySelector<HTMLElement>("button:not([aria-label=Close])"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
      if (e.key === "Tab" && el) {
        const f = [...el.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea")].filter((x) => x.offsetParent !== null);
        const [a, z] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === a) (e.preventDefault(), z?.focus());
        else if (!e.shiftKey && document.activeElement === z) (e.preventDefault(), a?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <motion.div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        style={{ width: `min(${width}px, 100%)` }}
        className="flex max-h-[90vh] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 id={id} className="min-w-0 truncate text-[15px] font-semibold">
            {title}
          </h2>
          <button type="button" aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose} disabled={busy}>
            <X size={17} />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </motion.div>
    </motion.div>
  );
}
