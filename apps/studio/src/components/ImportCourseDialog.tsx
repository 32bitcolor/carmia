"use client";

import { CheckCircle2, FileUp, Loader2, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Result = {
  courseId: string;
  title: string;
  lessons: number;
  blocks: number;
  images: number;
  report: { format: string; skipped: { kind: string; count: number; reason: string }[]; notes: string[] };
};

const FORMAT: Record<string, string> = { markdown: "Markdown", html: "HTML", docx: "Word", pptx: "PowerPoint", pdf: "PDF", rise: "Rise 360" };
const ACCEPT = ".md,.markdown,.txt,.html,.htm,.docx,.pptx,.pdf,.zip";

/** "Import…" on the course list: turn a document or a Rise export into a new course. */
export function ImportCourseDialog() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={() => setOpen(true)}>
        <Upload size={15} aria-hidden /> Import
      </button>
      <AnimatePresence>{open && <Dialog onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function Dialog({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [notes, setNotes] = useState(false);
  const [deck, setDeck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const isPptx = !!file && /\.pptx$/i.test(file.name);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const choose = (f: File | null | undefined) => {
    setError("");
    setFile(f ?? null);
  };

  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/import?name=${encodeURIComponent(file.name)}${isPptx && deck ? "&deck=1" : isPptx && notes ? "&notes=1" : ""}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: file });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error ?? "Import failed.");
      setResult(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-6 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-title"
        initial={{ y: 16, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 8, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 420, damping: 34 }}
        className="max-h-[90vh] w-[min(560px,100%)] overflow-y-auto rounded-2xl bg-white shadow-[0_40px_100px_-20px_rgb(0_0_0/0.45)]"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 id="import-title" className="text-[15px] font-semibold">
            Import a course
          </h2>
          <button aria-label="Close" className="btn-ghost h-8 px-2" onClick={onClose} disabled={busy}>
            <X size={17} />
          </button>
        </div>

        {result ? (
          <div className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
              <div role="status">
                <p className="font-semibold">Imported “{result.title}”</p>
                <p className="text-[13px] text-ink-2">
                  From {FORMAT[result.report.format] ?? result.report.format}: {plural(result.lessons, "lesson")}, {plural(result.blocks, "block")}
                  {result.images ? `, ${plural(result.images, "picture")}` : ""}.
                </p>
              </div>
            </div>
            {result.report.skipped.length > 0 && (
              <section aria-labelledby="imp-skipped">
                <h3 id="imp-skipped" className="mb-1.5 text-[13px] font-semibold text-ink-2">
                  Not imported
                </h3>
                <ul className="space-y-1 rounded-xl border border-line p-3 text-[13px] text-ink-2">
                  {result.report.skipped.map((s) => (
                    <li key={s.kind}>
                      <span className="font-semibold text-ink">
                        {s.kind}
                        {s.count > 1 ? ` (${s.count})` : ""}
                      </span>
                      : {s.reason}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {result.report.notes.length > 0 && (
              <section aria-labelledby="imp-notes">
                <h3 id="imp-notes" className="mb-1.5 text-[13px] font-semibold text-ink-2">
                  Worth checking
                </h3>
                <ul className="list-disc space-y-1 ps-5 text-[13px] text-ink-2">
                  {result.report.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </section>
            )}
            <div className="flex justify-end gap-2">
              <button className="btn-ghost h-10 px-3" onClick={() => (setResult(null), setFile(null))}>
                Import another
              </button>
              <Link className="btn-primary h-10" href={`/courses/${result.courseId}`}>
                Open the course
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4 p-5">
            <p className="text-[13px] text-ink-2">
              Word, PowerPoint, PDF, Markdown or HTML become a new course: headings become lessons and sections, and pictures, tables and lists come along. A Rise 360 export (the .zip from Export → Web, SCORM or xAPI) keeps its blocks.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => input.current?.click()}
              onDragOver={(e) => (e.preventDefault(), setDrag(true))}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                choose(e.dataTransfer.files[0]);
              }}
              className={`grid w-full place-items-center gap-1 rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${drag ? "border-accent bg-accent/5" : "border-line hover:border-ink-3/40"}`}
            >
              <FileUp size={22} className="text-ink-3" aria-hidden />
              <span className="text-sm font-semibold">{file ? file.name : "Drop a file here, or click to choose"}</span>
              <span className="text-[12px] text-ink-3">.docx · .pptx · .pdf · .md · .html · Rise .zip (up to 100 MB)</span>
            </button>
            <input ref={input} id="import-file" aria-label="File to import" type="file" hidden accept={ACCEPT} onChange={(e) => choose(e.target.files?.[0])} />
            {isPptx && (
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={deck} onChange={(e) => setDeck(e.target.checked)} disabled={busy} /> Import as a Training Deck
                </label>
                <p className="pl-6 text-[12px] text-ink-3">{deck ? "One slide per slide, with the speaker notes kept for presenter view." : "Otherwise it becomes a course: each slide a heading with its content."}</p>
                {!deck && (
                  <label className="flex items-center gap-2 text-[13px]">
                    <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} disabled={busy} /> Include speaker notes as text
                  </label>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <p className="text-[13px] text-ink-3" aria-live="polite">
                {busy && (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 size={14} className="animate-spin" aria-hidden /> Converting and storing pictures…
                  </span>
                )}
              </p>
              <button className="btn-primary h-10" disabled={!file || busy} onClick={submit}>
                {busy ? "Importing…" : "Import"}
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}
