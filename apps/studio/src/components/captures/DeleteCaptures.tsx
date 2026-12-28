"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteCapturesAction, purgeCapturesAction, restoreCapturesAction } from "@/app/captures/actions";
import { Modal } from "../library/Modal";

type Kind = "collection" | "screen";
type Result = { ok: true; href?: string } | { ok: false; error: string };

/** Runs one of the actions, keeping a failure on screen. */
function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<Result>, done?: () => void) => {
    setBusy(true);
    setError("");
    const r = await fn().catch((): Result => ({ ok: false, error: "That didn't go through. Check your connection and try again." }));
    setBusy(false);
    if (!r.ok) return setError(r.error);
    done?.();
    if (r.href) router.push(r.href);
    router.refresh();
  };
  return { busy, error, setError, run };
}
const Problem = ({ text }: { text: string }) =>
  text ? (
    <p className="mt-3 text-[13px] text-red-700" role="alert">
      {text}
    </p>
  ) : null;

/** Delete a collection or a screen: says what goes, what stays and how long it can be restored, and asks. */
export function DeleteCaptures({ kind, id, name, screens = 1, courses, others }: { kind: Kind; id: string; name: string; screens?: number; /** Courses showing pictures taken from it. */ courses: { id: string; title: string }[]; /** How many more, that this person can't open. */ others: number }) {
  const uses = courses.length + others;
  const [open, setOpen] = useState(false);
  const { busy, error, setError, run } = useRun();
  const close = () => (setOpen(false), setError(""));
  const what = kind === "collection" ? "collection" : "screen";
  return (
    <>
      <button type="button" className="btn-ghost h-9 border border-line text-red-700 hover:bg-red-50" onClick={() => setOpen(true)}>
        {kind === "collection" ? "Delete collection" : "Delete"}
      </button>
      <AnimatePresence>
        {open && (
          <Modal
            title={`Delete “${name}”?`}
            onClose={close}
            width={480}
            busy={busy}
            footer={
              <>
                <button type="button" className="btn-ghost h-9" onClick={close} disabled={busy}>
                  Cancel
                </button>
                <button type="button" className="btn h-9 bg-danger text-white hover:bg-danger-hover" disabled={busy} onClick={() => run(() => deleteCapturesAction(kind, id))}>
                  <Trash2 size={15} aria-hidden /> Delete {what}
                </button>
              </>
            }
          >
            <div className="space-y-3 text-[13.5px] text-ink-2">
              <p>
                {kind === "collection" && screens > 0 ? (
                  <>
                    The collection and <strong>{screens === 1 ? "its screen" : `all ${screens} of its screens`}</strong> move to <strong>Deleted</strong>, with every version and edit.
                  </>
                ) : (
                  <>
                    The {what} moves to <strong>Deleted</strong>{kind === "screen" && ", with every version and edit"}.
                  </>
                )}{" "}
                You can restore it for 30 days. After that it&apos;s gone for good.
              </p>
              {uses > 0 && (
                <div>
                  <p>
                    {uses === 1 ? "One course shows" : `${uses} courses show`} pictures taken from {kind === "collection" ? "these screens" : "this screen"}. The pictures stay in {uses === 1 ? "the course" : "the courses"}, but can&apos;t be updated from here while it&apos;s deleted:
                  </p>
                  <ul className="mt-1.5 max-h-32 list-disc overflow-y-auto pl-5 text-ink">
                    {courses.map((c) => (
                      <li key={c.id}>{c.title}</li>
                    ))}
                    {others > 0 && <li>{courses.length ? `${others} more you can't open` : others === 1 ? "A course you can't open" : `${others} courses you can't open`}</li>}
                  </ul>
                </div>
              )}
              <Problem text={error} />
            </div>
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}

/** Restore, or delete for good, from the list of deleted captures. */
export function DeletedCaptureActions({ kind, id, name, restoreOnly = false }: { kind: Kind; id: string; name: string; restoreOnly?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const { busy, error, setError, run } = useRun();
  const close = () => (setConfirm(false), setError(""));
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      <button type="button" className="btn-ghost h-8 border border-line bg-panel px-2.5 text-[13px]" disabled={busy} onClick={() => run(() => restoreCapturesAction(kind, id))} aria-label={`Restore ${name}`}>
        <RotateCcw size={14} aria-hidden /> Restore
      </button>
      {!restoreOnly && (
        <button type="button" className="btn-ghost h-8 px-2.5 text-[13px] text-red-700 hover:bg-red-50" disabled={busy} onClick={() => setConfirm(true)} aria-label={`Delete forever: ${name}`}>
          <Trash2 size={14} aria-hidden /> Delete forever
        </button>
      )}
      {!confirm && error && (
        <span className="text-[12.5px] text-red-700" role="alert">
          {error}
        </span>
      )}
      <AnimatePresence>
        {confirm && (
          <Modal
            title={`Delete “${name}” forever?`}
            onClose={close}
            width={440}
            busy={busy}
            footer={
              <>
                <button type="button" className="btn-ghost h-9" onClick={close} disabled={busy}>
                  Cancel
                </button>
                <button type="button" className="btn h-9 bg-danger text-white hover:bg-danger-hover" disabled={busy} onClick={() => run(() => purgeCapturesAction(kind, id), close)}>
                  <Trash2 size={15} aria-hidden /> Delete forever
                </button>
              </>
            }
          >
            <p className="text-[13.5px] text-ink-2">{kind === "collection" ? "The collection, its screens and all their versions are" : "The screen and all its versions are"} removed for good. This can&apos;t be undone.</p>
            <Problem text={error} />
          </Modal>
        )}
      </AnimatePresence>
    </span>
  );
}
