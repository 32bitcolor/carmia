"use client";

import { AnimatePresence } from "motion/react";
import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Modal } from "./library/Modal";

function Buttons({ confirm, onCancel }: { confirm: string; onCancel: () => void }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button type="button" className="btn-ghost h-9" onClick={onCancel} disabled={pending}>
        Cancel
      </button>
      <button className="btn h-9 bg-danger text-white hover:bg-danger-hover" disabled={pending}>
        {pending ? "One moment…" : confirm}
      </button>
    </>
  );
}

/**
 * A button for something that stops things working or can't be taken back: it asks first. `children` says what will
 * happen; `action` is the server action, given `fields` as its form.
 */
export function ConfirmButton({ label, ariaLabel, className, title, confirm, action, fields = {}, children }: { label: ReactNode; ariaLabel?: string; className: string; title: string; /** The button that does it, naming what it does. */ confirm: string; action: (form: FormData) => void | Promise<void>; fields?: Record<string, string>; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} aria-label={ariaLabel} onClick={() => setOpen(true)}>
        {label}
      </button>
      <AnimatePresence>
        {open && (
          <Modal
            title={title}
            onClose={() => setOpen(false)}
            width={480}
            footer={
              // Closes itself: what it was about has usually left the page.
              <form action={async (form) => (await action(form), setOpen(false))} className="contents">
                {Object.entries(fields).map(([k, v]) => (
                  <input key={k} type="hidden" name={k} value={v} />
                ))}
                <Buttons confirm={confirm} onCancel={() => setOpen(false)} />
              </form>
            }
          >
            <div className="space-y-3 text-left text-[13.5px] leading-relaxed whitespace-normal text-ink-2">{children}</div>
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}
