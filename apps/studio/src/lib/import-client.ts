"use client";

import { useSyncExternalStore } from "react";
import { batchSummary, isFinished, STATUS_LABEL, type BatchView, type JobView } from "./import-jobs";
import { uploadInParts } from "./upload";

/**
 * The browser side of bulk import: one store for the whole studio (it survives client-side navigation),
 * which starts batches, uploads their files with progress (big files in resumable chunks), polls the
 * server for each file's stage while anything is in progress, and keeps announcements for screen readers.
 */

export interface ImportState {
  batches: BatchView[];
  /** Upload progress the browser knows before the server does (0–1 per job). */
  local: Record<string, number>;
  /** Jobs that need their file chosen again (retry after a refresh: the browser no longer has it). */
  needsFile: string[];
  minimized: boolean;
  /** A batch the import dialog shows itself (the panel leaves it out while the dialog is open). */
  owned: string | null;
  /** The latest message for the panel's live region. */
  announcement: string;
  /** Bumped when a batch starts, so the panel can take focus. */
  started: number;
  error: string;
  loaded: boolean;
}

const MIN_KEY = "cf:importPanelMinimized";
let state: ImportState = { batches: [], local: {}, needsFile: [], minimized: false, owned: null, announcement: "", started: 0, error: "", loaded: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<ImportState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
const SERVER: ImportState = state;

export function useImports(): ImportState {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}

/** Files the browser still holds, for retries without choosing them again. */
const files = new Map<string, File>();
const uploads = new Map<string, AbortController>();
const waiting: string[] = [];
const UPLOADS_AT_ONCE = 2;

/* ------------------------------------------------------------ polling */

let timer: ReturnType<typeof setTimeout> | null = null;
let inflight = false;

const busy = () => uploads.size > 0 || waiting.length > 0 || state.batches.some((b) => b.jobs.some((j) => !isFinished(j.status)));

/** Fetch the batches now, then keep polling while anything is in progress. */
export async function refreshImports(): Promise<void> {
  if (inflight) return;
  inflight = true;
  try {
    const r = await fetch("/api/import/batches", { cache: "no-store" });
    if (r.status === 401) return;
    const d = (await r.json().catch(() => null)) as { batches?: BatchView[] } | null;
    if (d?.batches) applyBatches(d.batches);
  } catch {
    /* offline for a moment: the next poll catches up */
  } finally {
    inflight = false;
    schedule();
  }
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (typeof document === "undefined") return;
  if (busy()) timer = setTimeout(() => void refreshImports(), document.hidden ? 4000 : 1000);
}

/** Announce what changed (a file finished or failed; a batch completed) to screen readers. */
function applyBatches(next: BatchView[]) {
  const before = new Map(state.batches.flatMap((b) => b.jobs.map((j) => [j.id, j.status] as const)));
  const msgs: string[] = [];
  for (const b of next) {
    for (const j of b.jobs) {
      const was = before.get(j.id);
      if (!was || was === j.status || j.format === "bundle") continue;
      if (j.status === "done") msgs.push(`Imported ${j.title ?? j.name}${j.warnings.some((w) => w.level === "warning") ? ", with warnings" : ""}.`);
      else if (j.status === "failed") msgs.push(`${j.name} failed: ${j.error ?? "it couldn't be imported"}`);
    }
    const prev = state.batches.find((p) => p.id === b.id);
    const s = batchSummary(b);
    if (prev && batchSummary(prev).active > 0 && s.active === 0) msgs.push(`Import finished: ${s.done} of ${s.total} imported${s.failed ? `, ${s.failed} failed` : ""}.`);
  }
  const local = Object.fromEntries(Object.entries(state.local).filter(([id]) => uploads.has(id)));
  set({ batches: next, local, loaded: true, ...(msgs.length ? { announcement: msgs.slice(-3).join(" ") } : {}) });
}

if (typeof window !== "undefined") {
  try {
    state = { ...state, minimized: localStorage.getItem(MIN_KEY) === "1" };
  } catch {
    /* storage unavailable */
  }
  document.addEventListener("visibilitychange", () => !document.hidden && busy() && void refreshImports());
}

export function setMinimized(minimized: boolean) {
  try {
    if (minimized) localStorage.setItem(MIN_KEY, "1");
    else localStorage.removeItem(MIN_KEY);
  } catch {
    /* storage unavailable */
  }
  set({ minimized });
}

export const setOwned = (owned: string | null) => set({ owned });

/* ------------------------------------------------------------ starting */

export interface StartOptions {
  folderId?: string | null;
  brandKitId?: string | null;
  notes?: boolean;
  deck?: boolean;
  /** Files in a chosen folder that weren't course files. */
  skipped?: string[];
  /** The dialog shows this batch itself. */
  own?: boolean;
}

/** Start a bulk import of these files. Returns the batch, or throws a readable error (nothing was started). */
export async function startImport(list: File[], opts: StartOptions = {}): Promise<BatchView> {
  const r = await fetch("/api/import/batches", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ files: list.map((f) => ({ name: f.name, size: f.size })), folderId: opts.folderId, brandKitId: opts.brandKitId, notes: opts.notes, deck: opts.deck, skipped: opts.skipped }),
  });
  const d = (await r.json().catch(() => ({}))) as { batch?: BatchView; error?: string };
  if (!r.ok || !d.batch) throw new Error(d.error ?? "The import couldn't start.");
  const batch = d.batch;
  batch.jobs.forEach((j, i) => list[i] && files.set(j.id, list[i]!));
  set({ batches: [...state.batches.filter((b) => b.id !== batch.id), batch], ...(opts.own ? { owned: batch.id } : { minimized: false, started: state.started + 1 }), announcement: `Importing ${list.length} file${list.length === 1 ? "" : "s"}.` });
  for (const j of batch.jobs) if (j.status === "uploading") waiting.push(j.id);
  pump();
  schedule();
  return batch;
}

/* ------------------------------------------------------------ uploads */

function patchJob(id: string, patch: Partial<JobView>) {
  set({ batches: state.batches.map((b) => (b.jobs.some((j) => j.id === id) ? { ...b, jobs: b.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) } : b)) });
}

const post = (id: string, body: object) => fetch(`/api/import/jobs/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

function pump() {
  while (uploads.size < UPLOADS_AT_ONCE && waiting.length) {
    const id = waiting.shift()!;
    const file = files.get(id);
    if (!file) continue;
    void upload(id, file);
  }
}

async function upload(id: string, file: File) {
  const ctl = new AbortController();
  uploads.set(id, ctl);
  let sent = 0;
  let lastPost = 0;
  const beat = () => void post(id, { action: "progress", uploaded: sent }).catch(() => {});
  // Progress also keeps the upload alive on the server (an upload that goes quiet is marked failed).
  const heartbeat = setInterval(beat, 15_000);
  set({ local: { ...state.local, [id]: 0 } });
  try {
    const d = await uploadInParts(
      `/api/import/jobs/${id}/file?name=${encodeURIComponent(file.name)}`,
      "/api/import/uploads",
      file,
      (p) => {
        sent = p;
        set({ local: { ...state.local, [id]: p } });
        if (Date.now() - lastPost > 2500) (lastPost = Date.now()), beat();
      },
      "application/octet-stream",
      ctl.signal,
    );
    if (d.job) patchJob(id, d.job as JobView);
    files.delete(id);
  } catch (e) {
    const err = e as Error & { canceled?: boolean };
    if (!err.canceled) {
      await post(id, { action: "failed", error: err.message }).catch(() => {});
      patchJob(id, { status: "failed", error: err.message, canRetry: true });
    }
  } finally {
    clearInterval(heartbeat);
    uploads.delete(id);
    const { [id]: _, ...rest } = state.local;
    set({ local: rest });
    pump();
    void refreshImports();
  }
}

/* ------------------------------------------------------------ actions */

async function act(id: string, body: object): Promise<Record<string, unknown>> {
  const r = await post(id, body);
  const d = (await r.json().catch(() => ({}))) as Record<string, unknown> & { error?: string };
  if (!r.ok) throw new Error(d.error ?? "That didn't work.");
  return d;
}

/** Cancel a file that's uploading or waiting. */
export async function cancelJob(id: string) {
  const i = waiting.indexOf(id);
  if (i >= 0) waiting.splice(i, 1);
  uploads.get(id)?.abort();
  try {
    const d = await act(id, { action: "cancel" });
    if (d.job) patchJob(id, d.job as JobView);
    files.delete(id);
    set({ announcement: "Canceled." });
  } catch (e) {
    set({ announcement: e instanceof Error ? e.message : "That couldn't be canceled." });
  }
  void refreshImports();
}

/** Retry a failed file: the server re-imports the file it kept, or the browser sends it again. */
export async function retryJob(id: string) {
  try {
    const d = (await act(id, { action: "retry" })) as { job: JobView; needsFile: boolean };
    patchJob(id, d.job);
    if (d.needsFile) {
      if (files.has(id)) {
        waiting.push(id);
        pump();
      } else set({ needsFile: [...state.needsFile, id] });
    }
    set({ announcement: `Retrying ${d.job.name}.` });
  } catch (e) {
    set({ announcement: e instanceof Error ? e.message : "That couldn't be retried." });
  }
  void refreshImports();
}

/** The file chosen again for a retry (it must be the same kind of file). */
export function provideFile(id: string, file: File): string | null {
  const job = state.batches.flatMap((b) => b.jobs).find((j) => j.id === id);
  if (!job) return null;
  const ext = (n: string) => n.split(".").pop()?.toLowerCase();
  if (ext(job.name) !== ext(file.name)) return `Choose ${job.name} (or another .${ext(job.name)} file).`;
  files.set(id, file);
  set({ needsFile: state.needsFile.filter((x) => x !== id) });
  waiting.push(id);
  pump();
  return null;
}

/** Cancel every file of a batch that hasn't started importing. */
export async function cancelRemaining(batchId: string) {
  const b = state.batches.find((x) => x.id === batchId);
  if (!b) return;
  await Promise.all(b.jobs.filter((j) => j.status === "uploading" || j.status === "queued").map((j) => cancelJob(j.id)));
}

/** Hide a batch from the panel (its courses stay). */
export async function dismissBatch(batchId: string) {
  const r = await fetch(`/api/import/batches/${batchId}`, { method: "DELETE" });
  if (!r.ok && r.status !== 404) {
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    set({ announcement: d.error ?? "That couldn't be dismissed." });
    return;
  }
  const b = state.batches.find((x) => x.id === batchId);
  b?.jobs.forEach((j) => files.delete(j.id));
  set({ batches: state.batches.filter((x) => x.id !== batchId), owned: state.owned === batchId ? null : state.owned, needsFile: state.needsFile.filter((id) => !b?.jobs.some((j) => j.id === id)), announcement: "Import dismissed." });
}

/** What a row says about where a file is. */
export function stageText(j: JobView, local?: number): string {
  if (j.status === "uploading") return local === undefined && !j.uploaded ? "Waiting to upload" : `Uploading ${Math.round((local ?? j.uploaded) * 100)}%`;
  if (j.status === "reading") return "Reading the file…";
  if (j.status === "converting") return "Converting…";
  if (j.status === "saving") return "Saving pictures and media…";
  return STATUS_LABEL[j.status];
}
