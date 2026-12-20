"use client";

import { AlertTriangle, Ban, CheckCircle2, ChevronDown, ChevronUp, Clock, ExternalLink, FileUp, FolderOpen, Loader2, Palette, RotateCcw, X, XCircle } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { batchSummary, isFinished, jobProgress, type BatchView, type JobView } from "@/lib/import-jobs";
import { cancelJob, cancelRemaining, dismissBatch, provideFile, refreshImports, retryJob, setMinimized, stageText, useImports } from "@/lib/import-client";
import { warningSummary } from "@/lib/import-warnings";
import { resultLine, WarningList } from "./ImportReport";

let loadedOnce = false;

const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * The bulk import status panel: bottom right on wide screens, a bottom sheet on phones. Shows every
 * batch still on show, each file's stage live, warnings and errors, and the actions for each file.
 * It can be minimized to a small bar while you work elsewhere; it lives in the app shell and the editor,
 * so it follows you around the studio. Announcements go to a polite live region.
 */
export function ImportPanel() {
  const s = useImports();
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const expandBtn = useRef<HTMLButtonElement>(null);
  const startedSeen = useRef(s.started);

  useEffect(() => {
    if (loadedOnce) return;
    loadedOnce = true;
    void refreshImports();
  }, []);

  // A batch started from the import dialog: bring the panel's heading into focus (the dialog just closed).
  useEffect(() => {
    if (s.started === startedSeen.current) return;
    startedSeen.current = s.started;
    // Wait for the dialog to finish closing (it hands focus back to its opener as it goes).
    let tries = 0;
    const t = setInterval(() => {
      if (document.querySelector('[role="dialog"]') && ++tries < 40) return;
      clearInterval(t);
      heading.current?.focus();
    }, 50);
    return () => clearInterval(t);
  }, [s.started]);

  // New courses show up in the course list as they're imported.
  const router = useRouter();
  const pathname = usePathname();
  const doneCount = s.batches.reduce((n, b) => n + b.jobs.filter((j) => j.status === "done").length, 0);
  const seenDone = useRef<number | null>(s.loaded ? doneCount : null);
  useEffect(() => {
    // The first load only tells us where things stand.
    if (!s.loaded) return;
    if (seenDone.current === null || doneCount <= seenDone.current) return void (seenDone.current = doneCount);
    seenDone.current = doneCount;
    if (pathname !== "/") return;
    const t = setTimeout(() => router.refresh(), 600);
    return () => clearTimeout(t);
  }, [doneCount, pathname, router, s.loaded]);

  const batches = s.batches.filter((b) => b.id !== s.owned);
  const live = (
    <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
      {s.announcement}
    </div>
  );
  if (!batches.length) return live;

  const totals = batches.map(batchSummary).reduce((a, b) => ({ total: a.total + b.total, done: a.done + b.done, failed: a.failed + b.failed, active: a.active + b.active, warnings: a.warnings + b.warnings, weighted: a.weighted + b.progress * b.total }), { total: 0, done: 0, failed: 0, active: 0, warnings: 0, weighted: 0 });
  const progress = totals.total ? totals.weighted / totals.total : 1;
  const working = totals.active > 0;
  const title = working ? `Importing ${totals.total} file${totals.total === 1 ? "" : "s"}` : totals.failed ? `Import finished: ${totals.failed} failed` : `${totals.done} course${totals.done === 1 ? "" : "s"} imported`;
  const sub = working ? `${totals.done} of ${totals.total} done${totals.failed ? ` · ${totals.failed} failed` : ""}` : `${totals.done} of ${totals.total} imported${totals.warnings ? ` · ${totals.warnings} warning${totals.warnings === 1 ? "" : "s"}` : ""}`;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" && !s.minimized) {
      e.stopPropagation();
      setMinimized(true);
      requestAnimationFrame(() => expandBtn.current?.focus());
    }
  };

  if (s.minimized)
    return (
      <>
        {live}
        <section aria-label="Import status" className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 sm:inset-x-auto sm:bottom-4 sm:right-4">
          <button
            ref={expandBtn}
            type="button"
            aria-expanded="false"
            onClick={() => setMinimized(false)}
            className="flex w-full items-center gap-3 rounded-xl border border-line bg-white py-2 pl-3 pr-2.5 text-left shadow-[0_18px_40px_-16px_rgb(0_0_0/0.35)] transition hover:bg-canvas sm:w-[300px]"
          >
            <Ring value={progress} status={working ? "active" : totals.failed ? "failed" : "done"} />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold">{title}</span>
              <span className="block truncate text-[12px] text-ink-3">{sub}</span>
            </span>
            <ChevronUp size={17} aria-hidden className="shrink-0 text-ink-3" />
            <span className="sr-only">Show import details</span>
          </button>
        </section>
      </>
    );

  return (
    <>
      {live}
      <section
        aria-labelledby={titleId}
        onKeyDown={onKey}
        className="fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-40 flex max-h-[min(75dvh,640px)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-[0_30px_80px_-24px_rgb(0_0_0/0.45)] sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[420px]"
      >
        <header className="shrink-0 border-b border-line px-4 pb-3 pt-3">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} ref={heading} tabIndex={-1} className="truncate text-[14.5px] font-semibold outline-none">
                {title}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-ink-3">{sub}</p>
            </div>
            <button type="button" className="btn-ghost h-8 px-2" aria-expanded="true" aria-label="Minimize import status" title="Minimize" onClick={() => setMinimized(true)}>
              <ChevronDown size={17} aria-hidden />
            </button>
            {!working && (
              <button type="button" className="btn-ghost h-8 px-2" aria-label="Dismiss all imports" title="Dismiss" onClick={() => batches.forEach((b) => void dismissBatch(b.id))}>
                <X size={17} aria-hidden />
              </button>
            )}
          </div>
          <Bar value={progress} label="Overall import progress" tone={!working && totals.failed ? "warn" : "ok"} className="mt-2.5" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {batches.map((b) => (
            <Batch key={b.id} batch={b} local={s.local} needsFile={s.needsFile} showHeader={batches.length > 1 || !!b.folder || !!b.kit} />
          ))}
        </div>
      </section>
    </>
  );
}

function Batch({ batch, local, needsFile, showHeader }: { batch: BatchView; local: Record<string, number>; needsFile: string[]; showHeader: boolean }) {
  const sum = batchSummary(batch);
  const done = batch.jobs.filter((j) => j.status === "done" && j.courseId);
  const pending = batch.jobs.some((j) => j.status === "uploading" || j.status === "queued");
  const top = batch.jobs.filter((j) => !j.parentId);
  const kids = (id: string) => batch.jobs.filter((j) => j.parentId === id);
  return (
    <div className="border-b border-line last:border-0">
      {showHeader && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-0.5 bg-canvas px-4 py-1.5 text-[12px] text-ink-2">
          <span className="inline-flex items-center gap-1">
            <FolderOpen size={12} aria-hidden /> Into {batch.folder ? batch.folder.name : "My courses"}
          </span>
          {batch.kit && (
            <span className="inline-flex items-center gap-1">
              <Palette size={12} aria-hidden /> {batch.kit.name}
            </span>
          )}
        </p>
      )}
      {batch.notes.map((n, i) => (
        <details key={i} className="mx-4 mt-2.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-950">
          <summary className="cursor-pointer font-medium">{n.text}</summary>
          {n.files && (
            <ul className="mt-1 list-disc space-y-0.5 break-all ps-5">
              {n.files.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          )}
        </details>
      ))}
      <ul className="divide-y divide-line">
        {top.map((j) => (
          <JobRow key={j.id} job={j} local={local[j.id]} needsFile={needsFile.includes(j.id)}>
            {kids(j.id).length > 0 && (
              <ul className="mt-2 divide-y divide-line border-l-2 border-line">
                {kids(j.id).map((k) => (
                  <JobRow key={k.id} job={k} local={local[k.id]} needsFile={needsFile.includes(k.id)} nested />
                ))}
              </ul>
            )}
          </JobRow>
        ))}
      </ul>
      {(sum.active === 0 || pending || done.length > 1) && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-2.5">
          {pending && (
            <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" onClick={() => void cancelRemaining(batch.id)}>
              Cancel remaining
            </button>
          )}
          {sum.active === 0 && (
            <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" onClick={() => void dismissBatch(batch.id)}>
              Dismiss
            </button>
          )}
          {done.length > 1 && (
            <Link href={`/?import=${batch.id}`} className="btn-primary h-8 px-3 text-[13px]">
              Open all ({done.length})
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

function JobRow({ job: j, local, needsFile, nested, children }: { job: JobView; local?: number; needsFile: boolean; nested?: boolean; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pickError, setPickError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const detailsId = useId();
  const active = !isFinished(j.status);
  const bundle = j.format === "bundle";
  const warnCount = j.warnings.filter((w) => w.level === "warning").length;
  const progress = j.status === "uploading" && local !== undefined ? 0.5 * local : jobProgress(j);
  const Icon = j.status === "done" ? (warnCount ? AlertTriangle : CheckCircle2) : j.status === "failed" ? XCircle : j.status === "canceled" ? Ban : j.status === "queued" ? Clock : j.status === "uploading" ? FileUp : Loader2;
  const color = j.status === "done" ? (warnCount ? "text-amber-700" : "text-emerald-700") : j.status === "failed" ? "text-red-700" : "text-ink-3";
  const line = bundle
    ? `Unpacked: ${j.title ?? "course files"}`
    : j.status === "done"
      ? `${resultLine(j)}${j.warnings.length ? ` ${warningSummary(j.warnings)}.` : ""}`
      : j.status === "failed"
        ? null
        : stageText(j, local);
  return (
    <li className={`${nested ? "pl-3 pr-0" : "px-4"} py-2.5`}>
      <div className="flex items-start gap-2.5">
        <Icon size={17} aria-hidden className={`mt-0.5 shrink-0 ${color} ${j.status === "reading" || j.status === "converting" || j.status === "saving" ? "motion-safe:animate-spin" : ""}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-medium text-ink" title={j.name}>
            {j.status === "done" && j.title && !bundle ? j.title : j.name}
          </p>
          {j.status === "done" && j.title && !bundle && j.title !== j.name && <p className="truncate text-[11.5px] text-ink-3">{j.name}</p>}
          {line && <p className={`text-[12.5px] ${j.status === "done" ? "text-ink-2" : "text-ink-3"}`}>{line}</p>}
          {j.status === "failed" && j.error && <p className="text-[12.5px] text-red-800">{j.error}</p>}
          {needsFile && <p className="text-[12.5px] text-ink-2">Choose {j.name} again to retry: the browser no longer has it.</p>}
          {pickError && (
            <p role="alert" className="text-[12.5px] text-red-800">
              {pickError}
            </p>
          )}
          {active && <Bar value={progress} label={`${j.name} progress`} className="mt-1.5" thin />}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {j.status === "done" && j.courseId && (
            <Link href={`/courses/${j.courseId}`} className="btn-ghost h-8 px-2 text-[13px] text-accent" aria-label={`Open ${j.title ?? j.name}`}>
              Open
            </Link>
          )}
          {needsFile ? (
            <>
              <button type="button" className="btn-ghost h-8 px-2 text-[13px]" onClick={() => input.current?.click()} aria-label={`Choose ${j.name} again`}>
                Choose file
              </button>
              <input
                ref={input}
                type="file"
                hidden
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) setPickError(provideFile(j.id, f) ?? "");
                  e.target.value = "";
                }}
              />
            </>
          ) : (
            j.canRetry && (
              <button type="button" className="btn-ghost h-8 px-2 text-[13px]" onClick={() => void retryJob(j.id)} aria-label={`Retry ${j.name}`}>
                <RotateCcw size={14} aria-hidden /> Retry
              </button>
            )
          )}
          {(j.status === "uploading" || j.status === "queued") && (
            <button type="button" className="btn-ghost h-8 px-2 text-[13px]" onClick={() => void cancelJob(j.id)} aria-label={`Cancel ${j.name}`}>
              Cancel
            </button>
          )}
          {j.warnings.length > 0 && (
            <button type="button" className="btn-ghost h-8 px-1.5" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((o) => !o)} aria-label={`${open ? "Hide" : "Show"} details for ${j.name}`} title="Details">
              {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
            </button>
          )}
        </div>
      </div>
      {j.warnings.length > 0 && (
        <div id={detailsId} hidden={!open} className="ml-[27px] mt-2 rounded-lg border border-line bg-canvas px-3 py-2.5">
          <WarningList warnings={j.warnings} idBase={detailsId} compact />
          {j.status === "done" && j.courseId && (
            <Link href={`/courses/${j.courseId}`} className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-semibold text-accent hover:underline">
              Open the course to check <ExternalLink size={12} aria-hidden />
            </Link>
          )}
        </div>
      )}
      {children}
    </li>
  );
}

function Bar({ value, label, className = "", thin = false, tone = "ok" }: { value: number; label: string; className?: string; thin?: boolean; tone?: "ok" | "warn" }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className={`${thin ? "h-1" : "h-1.5"} overflow-hidden rounded-full bg-black/[0.07] ${className}`}>
      <div className={`h-full origin-left rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none ${tone === "warn" ? "bg-amber-600" : "bg-accent"}`} style={{ transform: `scaleX(${Math.max(0.02, value)})` }} />
    </div>
  );
}

function Ring({ value, status }: { value: number; status: "active" | "done" | "failed" }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden className="shrink-0 -rotate-90">
      <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" strokeWidth="3" className="text-black/[0.08]" />
      <circle cx="12" cy="12" r={r} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value)} className={`${status === "failed" ? "text-amber-600" : "text-accent"}`} />
      <title>{pct(value)}</title>
    </svg>
  );
}
