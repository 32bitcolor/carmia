"use client";

import { createSnapshotAction, deleteSnapshotAction, listSnapshotsAction, restoreSnapshotAction } from "@/app/courses/snapshot-actions";
import type { SnapshotInfo } from "@/lib/snapshots";
import { History, Trash2, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

/** Rise's snapshots: save the course as a named version, and put an earlier version back. */
export function SnapshotsDialog({ courseId, readOnly, onClose }: { courseId: string; readOnly: boolean; onClose: () => void }) {
  const [list, setList] = useState<SnapshotInfo[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const reload = useCallback(async () => {
    const r = await listSnapshotsAction(courseId);
    if (r.ok) setList(r.data ?? []);
    else setNote({ text: r.error, error: true });
  }, [courseId]);
  useEffect(() => {
    void reload();
    first.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [reload, onClose]);

  const act = async (id: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(id);
    setNote(null);
    const r = await fn();
    setBusy(null);
    setConfirm(null);
    setNote(r.ok ? { text: done } : { text: r.error ?? "Something went wrong.", error: true });
    await reload();
    // The button that was pressed may be gone or was disabled: keep focus in the dialog.
    (first.current ?? dialog.current)?.focus();
  };

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="snap-title"
        ref={dialog}
        tabIndex={-1}
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="flex max-h-[85vh] w-[min(600px,100%)] flex-col rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="snap-title" className="text-[17px] font-bold">
            Snapshots
          </h2>
          <button className="btn-ghost h-8 w-8 p-0" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        {!readOnly && (
          <form
            className="flex items-end gap-2 px-5 pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void act("new", () => createSnapshotAction(courseId, name || `Snapshot ${new Date().toLocaleString()}`), "Snapshot saved.").then(() => setName(""));
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="mb-1 block text-[13px] font-semibold text-ink-2">Name this version</span>
              <input ref={first} className="h-9 w-full rounded-lg border border-line px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-accent" placeholder="e.g. Sent for SME review" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button className="btn-primary h-9" disabled={busy !== null}>
              Save snapshot
            </button>
          </form>
        )}
        <p className="px-5 pt-2 text-[12.5px] text-ink-3">Restoring replaces the course for everyone editing it. The current version is saved first, so you can go back.</p>
        <p className="min-h-5 px-5 pt-2 text-[13px]" role="status">
          <span className={note?.error ? "text-red-700" : "text-ink-2"}>{note?.text}</span>
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          {list === null ? (
            <p className="text-[13px] text-ink-3">Loading…</p>
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-line p-6 text-center text-[13px] text-ink-2">No snapshots yet.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {list.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <History size={15} className="shrink-0 text-ink-3" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-semibold">
                      {s.name}
                      {s.auto && <span className="ml-1.5 rounded bg-black/5 px-1.5 py-0.5 text-[11px] font-medium text-ink-2">automatic</span>}
                    </p>
                    <p className="text-[12px] text-ink-3">
                      {new Date(s.createdAt).toLocaleString()}
                      {s.createdBy ? ` · ${s.createdBy}` : ""} · {s.lessons} lesson{s.lessons === 1 ? "" : "s"}, {s.blocks} block{s.blocks === 1 ? "" : "s"}
                    </p>
                  </div>
                  {!readOnly &&
                    (confirm === s.id ? (
                      <span className="flex items-center gap-1.5">
                        <span className="text-[12.5px] text-ink-2">Replace the course with this version?</span>
                        <button className="btn-primary h-8 px-2.5 text-[12.5px]" disabled={busy !== null} onClick={() => void act(s.id, () => restoreSnapshotAction(s.id), `Restored “${s.name}”.`)}>
                          Restore
                        </button>
                        <button className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => setConfirm(null)}>
                          Cancel
                        </button>
                      </span>
                    ) : (
                      <>
                        <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={() => setConfirm(s.id)} aria-label={`Restore ${s.name}`}>
                          Restore…
                        </button>
                        <button className="btn-ghost h-8 w-8 p-0 text-ink-3" disabled={busy !== null} onClick={() => void act(s.id, () => deleteSnapshotAction(s.id), "Snapshot deleted.")} aria-label={`Delete ${s.name}`}>
                          <Trash2 size={14} />
                        </button>
                      </>
                    ))}
                </li>
              ))}
            </ul>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
