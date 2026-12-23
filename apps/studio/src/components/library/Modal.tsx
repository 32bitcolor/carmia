"use client";

import { X } from "lucide-react";
import { motion } from "motion/react";
import { useId, type ReactNode } from "react";
import { useDialog } from "../use-dialog";

/**
 * A dialog. Escape or the backdrop closes it (not while busy); useDialog keeps the keyboard inside.
 */
export function Modal({ title, onClose, children, footer, width = 520, busy = false }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number; busy?: boolean }) {
  const id = useId();
  const box = useDialog(onClose, { busy });
  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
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
