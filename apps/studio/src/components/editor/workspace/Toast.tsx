"use client";

/** The editor's toast: one short message at a time (errors and confirmations), cleared after a delay. */
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useRef, useState } from "react";

export function useToast() {
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Show `text` for `ms` milliseconds (replacing whatever is showing). */
  const show = useCallback((text: string, ms = 3500) => {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), ms);
  }, []);
  /** Report an error (an edit the schema refused reads "Can't do that: …"). */
  const fail = useCallback((e: unknown) => show(e instanceof Error ? e.message.replace(/^Invalid block update: /, "Can't do that: ") : String(e)), [show]);
  return { toast, show, fail };
}

export function Toast({ text }: { text: string | null }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          role="alert"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          // Only words: presses and dropped files go to what it covers.
          className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#16181d] px-4 py-2.5 text-sm text-white shadow-lg"
        >
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
