"use client";

import { deleteSourceAction, listSourcesAction, readSourceAction } from "@/app/courses/source-actions";
import { Download, FileText, Loader2, Trash2, Upload, X } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";

type Source = { id: string; name: string; size: number; chars: number; note: string | null; file: boolean; createdAt: Date; preview: string };
const ACCEPT = ".pdf,.docx,.pptx,.xlsx,.txt,.md,.csv,.tsv,.html,.htm,.json,.xml,.rtf,.vtt,.srt,.zip,.mp3,.m4a,.wav,.mp4,.webm,.story";
const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/**
 * Rise's Source content, MCP-first: reference files for the course (a policy, slides, a transcript). Their
 * text is extracted on upload so AI assistants connected over MCP can read it (get_source_content).
 */
export function SourceContentDialog({ courseId, readOnly, onClose }: { courseId: string; readOnly: boolean; onClose: () => void }) {
  const [list, setList] = useState<Source[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; text: string; more: boolean } | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const reload = useCallback(async () => {
    const r = await listSourcesAction(courseId);
    if (r.ok) setList((r.data ?? []) as Source[]);
    else setNote({ text: r.error, error: true });
  }, [courseId]);
  // The workspace re-renders often (live editing): keep onClose in a ref so focus isn't reset each time.
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    void reload();
    (first.current ?? dialog.current)?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [reload]);

  const upload = async (files: FileList) => {
    setNote(null);
    const added: string[] = [];
    for (const f of [...files]) {
      setBusy(`upload:${f.name}`);
      const r = await fetch(`/api/sources?course=${encodeURIComponent(courseId)}&name=${encodeURIComponent(f.name)}`, { method: "POST", body: f }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) {
        setBusy(null);
        setNote({ text: `${f.name}: ${d.error ?? "the upload failed."}`, error: true });
        await reload();
        return;
      }
      added.push(d.note ? `${f.name} (${d.note})` : f.name);
    }
    await reload();
    setBusy(null);
    setNote({ text: `Added ${added.join(", ")}.` });
  };
  const view = async (s: Source) => {
    if (open?.id === s.id) return setOpen(null);
    const r = await readSourceAction(courseId, s.id);
    if (r.ok) setOpen({ id: s.id, text: r.data!.text, more: r.data!.next_offset !== null });
    else setNote({ text: r.error, error: true });
  };

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="src-title"
        ref={dialog}
        tabIndex={-1}
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="flex max-h-[85vh] w-[min(640px,100%)] flex-col rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="src-title" className="text-[17px] font-bold">
            Source content
          </h2>
          <button className="btn-ghost h-8 w-8 p-0" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-2 px-5 pt-4">
          <p className="text-[13px] leading-snug text-ink-2">
            Reference material for this course: policies, slide decks, transcripts, spreadsheets. Everyone who can open the course can read and download it, and AI assistants connected to CourseForge read its text to build from it. Learners never see it.
          </p>
          {!readOnly && (
            <>
              <input ref={input} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => e.target.files?.length && void upload(e.target.files).finally(() => (e.target.value = ""))} />
              <button ref={first} className="btn-primary h-9" disabled={busy !== null} onClick={() => input.current?.click()}>
                {busy?.startsWith("upload:") ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} {busy?.startsWith("upload:") ? `Adding ${busy.slice(7)}…` : "Add files"}
              </button>
              <p className="text-[12px] text-ink-3">PDF, Word, PowerPoint, Excel, text, Markdown, CSV, HTML, captions (.vtt, .srt) and Rise exports have their text read. Audio, video and Storyline files are kept, but have no text to read. Up to 95 MB each.</p>
            </>
          )}
        </div>
        <p className="min-h-5 px-5 pt-2 text-[13px]" role="status">
          <span className={note?.error ? "text-red-700" : "text-ink-2"}>{note?.text}</span>
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          {list === null ? (
            <p className="text-[13px] text-ink-3">Loading…</p>
          ) : list.length === 0 ? (
            <p className="rounded-xl border border-line p-6 text-center text-[13px] text-ink-2">No source content yet.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line" aria-label="Source files">
              {list.map((s) => (
                <li key={s.id} className="px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText size={15} className="shrink-0 text-ink-3" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold">{s.name}</p>
                      <p className="text-[12px] text-ink-3">
                        {size(s.size)} · {s.chars ? `${s.chars.toLocaleString()} characters of text` : "no text"} · {new Date(s.createdAt).toLocaleDateString()}
                      </p>
                      {s.note && <p className="text-[12px] text-amber-800">{s.note}</p>}
                    </div>
                    {s.chars > 0 && (
                      <button className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" aria-expanded={open?.id === s.id} onClick={() => void view(s)}>
                        {open?.id === s.id ? "Hide text" : "Text"}
                      </button>
                    )}
                    {s.file && (
                      <a className="btn-ghost h-8 w-8 p-0" href={`/api/sources/${s.id}`} download aria-label={`Download ${s.name}`} title="Download">
                        <Download size={14} />
                      </a>
                    )}
                    {!readOnly &&
                      (confirm === s.id ? (
                        <span className="flex items-center gap-1.5">
                          <button
                            className="btn-primary h-8 bg-red-700 px-2.5 text-[12.5px]"
                            disabled={busy !== null}
                            onClick={async () => {
                              setBusy(s.id);
                              const r = await deleteSourceAction(courseId, s.id);
                              setBusy(null);
                              setConfirm(null);
                              setNote(r.ok ? { text: `Removed ${s.name}.` } : { text: r.error, error: true });
                              await reload();
                              (first.current ?? dialog.current)?.focus();
                            }}
                          >
                            Remove
                          </button>
                          <button className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => setConfirm(null)}>
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button className="btn-ghost h-8 w-8 p-0 text-ink-3" onClick={() => setConfirm(s.id)} aria-label={`Remove ${s.name}`}>
                          <Trash2 size={14} />
                        </button>
                      ))}
                  </div>
                  {open?.id === s.id && (
                    <pre tabIndex={0} aria-label={`Text of ${s.name}`} className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-canvas p-3 font-sans text-[12.5px] leading-relaxed text-ink-2">
                      {open.text}
                      {open.more && "\n\n… (longer than shown here; AI assistants can read all of it)"}
                    </pre>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
