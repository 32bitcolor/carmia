"use client";

import { CheckCircle2, FileUp, FolderUp, Loader2, Upload, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ACCEPT, BULK_LIMITS, fileProblem, isFinished } from "@/lib/import-jobs";
import { dismissBatch, setOwned, stageText, startImport, useImports } from "@/lib/import-client";
import { fromDrop, fromInput, prepare, type Picked } from "@/lib/import-files";
import { Modal } from "./library/Modal";
import { resultLine, WarningList } from "./import/ImportReport";

interface ImportTarget {
  id: string;
  name: string;
}

/** "Import" on the course list: turn documents and Rise exports (one, many, a zip of them, or a folder) into courses. */
export function ImportCourseDialog({ folder, folders = [], kits = [] }: { folder?: ImportTarget; folders?: ImportTarget[]; kits?: (ImportTarget & { isDefault?: boolean })[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={() => setOpen(true)}>
        <Upload size={15} aria-hidden /> Import
      </button>
      <AnimatePresence>{open && <Dialog folder={folder} folders={folders} kits={kits} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  );
}

const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function Dialog({ folder, folders, kits, onClose }: { folder?: ImportTarget; folders: ImportTarget[]; kits: (ImportTarget & { isDefault?: boolean })[]; onClose: () => void }) {
  const [picked, setPicked] = useState<Picked[]>([]);
  const [target, setTarget] = useState(folder?.id ?? "");
  const [kit, setKit] = useState("");
  const [notes, setNotes] = useState(false);
  const [deck, setDeck] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [drag, setDrag] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const store = useImports();
  const batch = batchId ? store.batches.find((b) => b.id === batchId) : undefined;
  const job = batch?.jobs[0];

  // The folder picker attribute isn't in React's types.
  useEffect(() => {
    folderInput.current?.setAttribute("webkitdirectory", "");
  }, []);

  const loose = picked.filter((p) => !p.path.includes("/"));
  const fromFolders = picked.filter((p) => p.path.includes("/"));
  const folderNames = [...new Set(fromFolders.map((p) => p.path.split("/")[0]!))];
  const hasPptx = picked.some((p) => /\.pptx$/i.test(p.path));
  const single = picked.length === 1 && loose.length === 1;
  const total = picked.reduce((n, p) => n + p.file.size, 0);
  const finished = !!job && isFinished(job.status);

  // The modal keeps the first close handler it's given (Escape), so read the latest state from a ref.
  const latest = useRef({ batchId, finished });
  latest.current = { batchId, finished };
  // However the dialog goes away (closed, or "Open the course" navigates): a single import shown here is
  // dismissed once seen; one still running moves to the status panel.
  useEffect(
    () => () => {
      const { batchId: id, finished: seen } = latest.current;
      if (!id) return;
      if (seen) void dismissBatch(id);
      else setOwned(null);
    },
    [],
  );
  const close = onClose;

  const add = (list: Picked[]) => {
    setError("");
    setPicked((cur) => {
      const seen = new Set(cur.map((p) => p.path));
      return [...cur, ...list.filter((p) => !seen.has(p.path))];
    });
  };

  const submit = async () => {
    if (!picked.length) return;
    setError("");
    try {
      setBusy("Getting the files ready…");
      const { files, skipped } = await prepare(picked, setBusy);
      if (!files.length) throw new Error("There are no course files in what you chose (Word, PowerPoint, PDF, Markdown, HTML or Rise exports).");
      if (files.length > BULK_LIMITS.files) throw new Error(`You can import up to ${BULK_LIMITS.files} files at a time. Choose fewer files.`);
      setBusy("Starting…");
      const opts = { folderId: target || null, brandKitId: kit || null, notes: hasPptx && !deck && notes, deck: hasPptx && deck, skipped };
      if (files.length === 1 && !skipped.length) {
        const b = await startImport(files, { ...opts, own: true });
        setBatchId(b.id);
      } else {
        await startImport(files, opts);
        onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "The import couldn't start.");
    } finally {
      setBusy("");
    }
  };

  const reset = () => {
    if (batchId) void dismissBatch(batchId);
    setBatchId(null);
    setPicked([]);
  };

  const footer = job ? undefined : (
    <div className="flex w-full items-center justify-between gap-3">
      <p className="min-w-0 text-[13px] text-ink-3" aria-live="polite">
        {busy ? (
          <span className="inline-flex items-center gap-2">
            <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden /> {busy}
          </span>
        ) : picked.length > 1 || fromFolders.length ? (
          "You can keep working while they import."
        ) : null}
      </p>
      <button type="button" className="btn-primary h-10 shrink-0" disabled={!picked.length || !!busy} onClick={submit}>
        {single || !picked.length ? "Import" : fromFolders.length ? "Import folder" : `Import ${picked.length} files`}
      </button>
    </div>
  );

  return (
    <Modal title="Import courses" onClose={close} width={600} busy={!!busy} footer={footer}>
      {job ? (
        <SingleResult job={job} onAnother={reset} />
      ) : (
        <div
          className="space-y-4"
          onDragOver={(e) => (e.preventDefault(), setDrag(true))}
          onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget as Node) || setDrag(false)}
          onDrop={async (e) => {
            e.preventDefault();
            setDrag(false);
            try {
              add(await fromDrop(e.dataTransfer));
            } catch (err) {
              setError(err instanceof Error ? err.message : "Those files couldn't be read.");
            }
          }}
        >
          <p className="text-[13px] text-ink-2">
            Word, PowerPoint, PDF, Markdown or HTML become new courses: headings become lessons and sections, and pictures, tables and lists come along. Rise 360 courses keep their blocks: in Rise, select Publish, then Web or LMS, and choose the .zip it downloads. Choose as many as you like, a zip of several, or a whole folder.
          </p>
          <div className={`grid place-items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${drag ? "border-accent bg-accent/5" : "border-line"}`}>
            <FileUp size={22} className="text-ink-3" aria-hidden />
            <p className="text-sm font-semibold">Drop files or folders here</p>
            <div className="flex flex-wrap justify-center gap-2">
              <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13px]" onClick={() => filesInput.current?.click()} disabled={!!busy} aria-describedby={hintId}>
                <FileUp size={15} aria-hidden /> Choose files
              </button>
              <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13px]" onClick={() => folderInput.current?.click()} disabled={!!busy} aria-describedby={hintId}>
                <FolderUp size={15} aria-hidden /> Choose a folder
              </button>
            </div>
            <p id={hintId} className="text-[12px] text-ink-3">
              .docx · .pptx · .pdf · .md · .html · Rise .zip · up to {BULK_LIMITS.files} files, {BULK_LIMITS.fileBytes / 1024 / 1024} MB each
            </p>
          </div>
          <input ref={filesInput} id="import-file" aria-label="Files to import" type="file" multiple hidden accept={ACCEPT} onChange={(e) => (e.target.files && add(fromInput(e.target.files)), (e.target.value = ""))} />
          <input ref={folderInput} id="import-folder" aria-label="Folder to import" type="file" multiple hidden onChange={(e) => (e.target.files && add(fromInput(e.target.files)), (e.target.value = ""))} />

          {picked.length > 0 && (
            <section aria-labelledby="imp-chosen">
              <div className="mb-1.5 flex items-baseline justify-between gap-3">
                <h3 id="imp-chosen" className="text-[13px] font-semibold text-ink-2">
                  Chosen: {picked.length === 1 ? "1 file" : `${picked.length} files`} · {size(total)}
                </h3>
                <button type="button" className="text-[12.5px] font-semibold text-accent hover:underline" onClick={() => setPicked([])} disabled={!!busy}>
                  Clear
                </button>
              </div>
              <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {folderNames.map((f) => {
                  const n = fromFolders.filter((p) => p.path.startsWith(`${f}/`)).length;
                  return (
                    <li key={`dir:${f}`} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                      <FolderUp size={15} className="shrink-0 text-ink-3" aria-hidden />
                      <span className="min-w-0 flex-1 truncate font-medium">{f}</span>
                      <span className="shrink-0 text-[12px] text-ink-3">folder · {n} files</span>
                      <button type="button" className="btn-ghost h-7 px-1.5" aria-label={`Remove folder ${f}`} onClick={() => setPicked((cur) => cur.filter((p) => !p.path.startsWith(`${f}/`)))} disabled={!!busy}>
                        <X size={14} aria-hidden />
                      </button>
                    </li>
                  );
                })}
                {loose.map((p) => {
                  const problem = fileProblem(p.file.name, p.file.size);
                  return (
                    <li key={p.path} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                      <FileUp size={15} className="shrink-0 text-ink-3" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{p.file.name}</span>
                        {problem && <span className="block text-[12px] text-red-800">{problem}</span>}
                      </span>
                      <span className="shrink-0 text-[12px] text-ink-3">{size(p.file.size)}</span>
                      <button type="button" className="btn-ghost h-7 px-1.5" aria-label={`Remove ${p.file.name}`} onClick={() => setPicked((cur) => cur.filter((x) => x !== p))} disabled={!!busy}>
                        <X size={14} aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="imp-target">
                Put the courses in
              </label>
              <select id="imp-target" className="field" value={target} onChange={(e) => setTarget(e.target.value)} disabled={!!busy}>
                <option value="">My courses</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="imp-kit">
                Brand kit
              </label>
              <select id="imp-kit" className="field" value={kit} onChange={(e) => setKit(e.target.value)} disabled={!!busy} aria-describedby="imp-kit-help">
                <option value="">Automatic</option>
                {kits.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                    {k.isDefault ? " (default)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <p id="imp-kit-help" className="text-[12px] text-ink-3 sm:col-span-2">
              {kit ? "Every imported course gets this kit's colors, fonts and logo, Rise courses too." : "Documents get your organization's default brand kit. Rise courses keep their own colors and fonts."}
            </p>
          </div>

          {hasPptx && (
            <fieldset className="space-y-1.5">
              <legend className="sr-only">PowerPoint options</legend>
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={deck} onChange={(e) => setDeck(e.target.checked)} disabled={!!busy} /> Import PowerPoint files as Training Decks
              </label>
              <p className="pl-6 text-[12px] text-ink-3">{deck ? "One slide per slide, with the speaker notes kept for presenter view." : "Otherwise each becomes a course: each slide a heading with its content."}</p>
              {!deck && (
                <label className="flex items-center gap-2 text-[13px]">
                  <input type="checkbox" checked={notes} onChange={(e) => setNotes(e.target.checked)} disabled={!!busy} /> Include speaker notes as text
                </label>
              )}
            </fieldset>
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

/** One file imported from the dialog: its live stage, then the result (or the error). */
function SingleResult({ job, onAnother }: { job: NonNullable<ReturnType<typeof useImports>["batches"][number]["jobs"][number]>; onAnother: () => void }) {
  const { local } = useImports();
  if (job.status === "done" && job.courseId)
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
          <div role="status">
            <p className="font-semibold">Imported “{job.title}”</p>
            <p className="text-[13px] text-ink-2">{resultLine(job)}</p>
          </div>
        </div>
        <WarningList warnings={job.warnings} idBase="imp-one" />
        <div className="-mx-5 -mb-4 flex justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn-ghost h-10 px-3" onClick={onAnother}>
            Import more
          </button>
          <Link className="btn-primary h-10" href={`/courses/${job.courseId}`}>
            Open the course
          </Link>
        </div>
      </div>
    );
  if (job.status === "failed" || job.status === "canceled")
    return (
      <div className="space-y-4">
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          <span className="font-semibold">{job.name} couldn't be imported.</span> {job.error ?? "The import was canceled."}
        </p>
        <div className="-mx-5 -mb-4 flex justify-end gap-2 border-t border-line px-5 py-3">
          <button type="button" className="btn-primary h-10" onClick={onAnother}>
            Choose another file
          </button>
        </div>
      </div>
    );
  const p = job.status === "uploading" ? 0.5 * (local[job.id] ?? job.uploaded) : { queued: 0.5, reading: 0.6, converting: 0.7, saving: 0.85 }[job.status as "queued"] ?? 0.9;
  return (
    <div className="space-y-3 py-2">
      <p className="truncate text-[14px] font-semibold">{job.name}</p>
      <div role="progressbar" aria-label="Import progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)} className="h-2 overflow-hidden rounded-full bg-black/[0.07]">
        <div className="h-full origin-left rounded-full bg-accent transition-transform duration-500 motion-reduce:transition-none" style={{ transform: `scaleX(${Math.max(0.02, p)})` }} />
      </div>
      <p className="inline-flex items-center gap-2 text-[13px] text-ink-2" aria-live="polite">
        <Loader2 size={14} className="motion-safe:animate-spin" aria-hidden /> {stageText(job, local[job.id])}
      </p>
      <p className="text-[12px] text-ink-3">You can close this: the import carries on, and the status panel shows how it went.</p>
    </div>
  );
}
