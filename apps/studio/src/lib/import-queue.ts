import "server-only";
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { splitBundle } from "@carmia/import";
import { atLeast, folderAccess } from "./access";
import type { SessionUser } from "./auth";
import { getKit } from "./brand-kits";
import { BULK_IMPORT_MAX, importCourse, type ImportStage } from "./course-import";
import { prisma, rootPrisma } from "./db";
import { withOrg } from "./org-context";
import { warningsFor, type ImportWarning } from "./import-warnings";
import { BULK_LIMITS, fileProblem, nextSlot, recovery, type BatchView, type JobStatus, type JobView } from "./import-jobs";

/**
 * The bulk import queue. A batch is a set of files a person chose together; each file is a job.
 * The browser creates the batch, uploads each file (POST …/jobs/<id>/file), and the server imports
 * queued jobs in parallel (a few at a time, one big file at a time). Jobs live in the database, so the
 * status panel survives refreshes and navigation; a job a crashed or restarted server was working on
 * is picked up again (or marked failed after a few tries) by the sweep.
 *
 * Files are kept privately under data/imports (never served) until the job is done or the batch is
 * dismissed, so a failed file can be retried without uploading it again.
 */

export const IMPORT_DIR = process.env.IMPORT_DIR ?? join(/* turbopackIgnore: true */ process.cwd(), "data", "imports");
/** Jobs imported at the same time. */
const CONCURRENCY = Math.max(1, Number(process.env.IMPORT_CONCURRENCY) || 3);
/** A running job touches its row this often; one untouched for STALE_RUN is orphaned (its server died). */
const TOUCH_MS = 15_000;
const STALE_RUN_MS = 60_000;
/** The browser reports upload progress every couple of seconds; silence this long means the upload stopped. */
const STALE_UPLOAD_MS = 90_000;
const SWEEP_MS = 20_000;
/** Dismissed batches are deleted for good after a week; finished, undismissed ones after 30 days. */
const KEEP_DISMISSED_MS = 7 * 86_400_000;
const KEEP_FINISHED_MS = 30 * 86_400_000;

const ACTIVE: JobStatus[] = ["queued", "reading", "converting", "saving"];
const RUNNING: JobStatus[] = ["reading", "converting", "saving"];

const SAFE_KEY = /^[a-z0-9]{20,40}$/;
const fileOf = (key: string) => {
  if (!SAFE_KEY.test(key)) throw new Error("Bad file key.");
  return join(/* turbopackIgnore: true */ IMPORT_DIR, key);
};
const exists = (key: string | null) => (key ? stat(fileOf(key)).then(() => true, () => false) : Promise.resolve(false));
const drop = (key: string | null | undefined) => (key && SAFE_KEY.test(key) ? rm(fileOf(key), { force: true }) : Promise.resolve());

/** Shared across route module instances (see CLAUDE.md). */
type QueueState = { running: Map<string, number>; kicking: boolean; sweeper?: NodeJS.Timeout };
const g = globalThis as { __cfImportQueue?: QueueState };
const state: QueueState = (g.__cfImportQueue ??= { running: new Map(), kicking: false });

export class ImportError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

/* ------------------------------------------------------------ views */

type JobRow = Awaited<ReturnType<typeof prisma.importJob.findMany>>[number];
type BatchRow = Awaited<ReturnType<typeof prisma.importBatch.findMany>>[number] & { jobs: JobRow[] };

function jobView(j: JobRow): JobView {
  return {
    id: j.id,
    name: j.name,
    size: j.size,
    status: j.status as JobStatus,
    uploaded: j.uploaded,
    parentId: j.parentId,
    courseId: j.courseId,
    title: j.title,
    format: j.format,
    lessons: j.lessons,
    blocks: j.blocks,
    images: j.images,
    warnings: (j.warnings as unknown as ImportWarning[]) ?? [],
    error: j.error,
    canRetry: (j.status === "failed" || j.status === "canceled") && j.format !== "bundle",
  };
}

function batchView(b: BatchRow, folderName: string | null, kitName: string | null): BatchView {
  return {
    id: b.id,
    createdAt: b.createdAt.toISOString(),
    folder: b.folderId ? { id: b.folderId, name: folderName ?? "Folder" } : null,
    kit: b.brandKitId ? { id: b.brandKitId, name: kitName ?? "Brand kit" } : null,
    notes: (b.notes as unknown as { text: string; files?: string[] }[]) ?? [],
    jobs: b.jobs.map(jobView),
  };
}

async function views(rows: BatchRow[]): Promise<BatchView[]> {
  const folderIds = [...new Set(rows.map((b) => b.folderId).filter((x): x is string => !!x))];
  const kitIds = [...new Set(rows.map((b) => b.brandKitId).filter((x): x is string => !!x))];
  const [folders, kits] = await Promise.all([
    folderIds.length ? prisma.folder.findMany({ where: { id: { in: folderIds } }, select: { id: true, name: true } }) : [],
    kitIds.length ? prisma.brandKit.findMany({ where: { id: { in: kitIds } }, select: { id: true, name: true } }) : [],
  ]);
  const fn = new Map(folders.map((f) => [f.id, f.name]));
  const kn = new Map(kits.map((k) => [k.id, k.name]));
  return rows.map((b) => batchView(b, b.folderId ? (fn.get(b.folderId) ?? null) : null, b.brandKitId ? (kn.get(b.brandKitId) ?? null) : null));
}

const withJobs = { jobs: { orderBy: [{ position: "asc" as const }, { createdAt: "asc" as const }] } };

/** A person's batches that are still on show in the status panel (newest last). */
export async function listBatches(user: Pick<SessionUser, "id">): Promise<BatchView[]> {
  await failStaleUploads({ batch: { userId: user.id } });
  const rows = await prisma.importBatch.findMany({ where: { userId: user.id, dismissedAt: null }, include: withJobs, orderBy: { createdAt: "asc" }, take: 20 });
  return views(rows);
}

export async function getBatch(user: Pick<SessionUser, "id">, batchId: string): Promise<BatchView> {
  const row = await prisma.importBatch.findFirst({ where: { id: batchId, userId: user.id }, include: withJobs });
  if (!row) throw new ImportError("That import doesn't exist.", 404);
  return (await views([row]))[0]!;
}

/* ------------------------------------------------------------ starting a batch */

export interface BatchInput {
  files: { name: string; size: number }[];
  folderId?: string | null;
  brandKitId?: string | null;
  notes?: boolean;
  deck?: boolean;
  /** Files in a chosen folder that weren't course files (named in the panel, so nothing goes missing silently). */
  skipped?: string[];
}

/** Start a batch: checks permissions and limits, and creates one job per file (waiting for its upload). */
export async function createBatch(user: SessionUser, input: BatchInput): Promise<BatchView> {
  if (user.role === "VIEWER") throw new ImportError("Viewers can't create courses.", 403);
  const files = Array.isArray(input.files) ? input.files : [];
  if (!files.length) throw new ImportError("Choose at least one file to import.");
  if (files.length > BULK_LIMITS.files) throw new ImportError(`You can import up to ${BULK_LIMITS.files} files at a time. Split them into smaller groups.`, 413);
  const total = files.reduce((n, f) => n + (Number(f.size) || 0), 0);
  if (total > BULK_LIMITS.batchBytes) throw new ImportError(`Those files add up to more than ${BULK_LIMITS.batchBytes / 1024 ** 3} GB. Import them in smaller groups.`, 413);
  const busy = await prisma.importJob.count({ where: { status: { in: ["uploading", ...ACTIVE] }, batch: { userId: user.id } } });
  if (busy + files.length > BULK_LIMITS.files * 2) throw new ImportError("You already have a lot of files importing. Wait for those to finish, then try again.", 429);
  const folderId = input.folderId || null;
  if (folderId && !atLeast(await folderAccess(user, folderId), "edit")) throw new ImportError("You can't add courses to that folder.", 403);
  const brandKitId = input.brandKitId || null;
  if (brandKitId && !(await getKit(brandKitId))) throw new ImportError("That brand kit doesn't exist anymore.", 404);
  const skipped = (Array.isArray(input.skipped) ? input.skipped : []).filter((s) => typeof s === "string").map((s) => s.slice(0, 200));
  const notes = skipped.length ? [{ text: `${skipped.length === 1 ? "1 file wasn't a course file" : `${skipped.length} files weren't course files`} (Word, PowerPoint, PDF, Markdown, HTML or a Rise export), so ${skipped.length === 1 ? "it was" : "they were"} skipped.`, files: skipped.slice(0, 50) }] : [];
  const batch = await prisma.importBatch.create({
    data: {
      userId: user.id,
      folderId,
      brandKitId,
      options: { notes: !!input.notes, deck: !!input.deck },
      notes,
      jobs: {
        create: files.map((f, i) => {
          const name = String(f.name ?? "file").replace(/^.*[\\/]/, "").slice(0, 200) || "file";
          const size = Math.max(0, Math.floor(Number(f.size) || 0));
          const problem = fileProblem(name, size);
          return { position: i, name, size, ...(problem ? { status: "failed", error: problem, finishedAt: new Date() } : { status: "uploading" }) };
        }),
      },
    },
    include: withJobs,
  });
  return (await views([batch]))[0]!;
}

async function ownJob(user: Pick<SessionUser, "id">, jobId: string) {
  const job = await prisma.importJob.findFirst({ where: { id: jobId, batch: { userId: user.id } }, include: { batch: true } });
  if (!job) throw new ImportError("That import doesn't exist.", 404);
  return job;
}

/** Before receiving a body: is this the person's job, waiting for its file? (Throws an ImportError otherwise.) */
export async function assertAwaitingFile(user: Pick<SessionUser, "id">, jobId: string) {
  const job = await ownJob(user, jobId);
  if (job.status !== "uploading") throw new ImportError(job.status === "canceled" ? "That import was canceled." : "That file was already received.", 409);
}

/** A file arrived (a temp file the caller hands over): store it privately and queue the job. */
export async function receiveFile(user: SessionUser, jobId: string, tmp: string, bytes: number): Promise<JobView> {
  try {
    const job = await ownJob(user, jobId);
    if (job.status !== "uploading") throw new ImportError(job.status === "canceled" ? "That import was canceled." : "That file was already received.", 409);
    const problem = fileProblem(job.name, bytes);
    if (problem) {
      const row = await prisma.importJob.update({ where: { id: jobId }, data: { status: "failed", error: problem, finishedAt: new Date() } });
      return jobView(row);
    }
    await mkdir(/* turbopackIgnore: true */ IMPORT_DIR, { recursive: true });
    const key = `${job.id.toLowerCase().replace(/[^a-z0-9]/g, "")}${Date.now().toString(36)}`.slice(0, 40);
    // Temp uploads sit next to the assets, which may be another disk: copy when a rename can't.
    await rename(tmp, fileOf(key)).catch(async (e: NodeJS.ErrnoException) => {
      if (e.code !== "EXDEV") throw e;
      await copyFile(tmp, fileOf(key));
    });
    const row = await prisma.importJob.update({ where: { id: jobId }, data: { fileKey: key, size: bytes, uploaded: 1, status: "queued", error: null } });
    void kick();
    return jobView(row);
  } finally {
    await rm(tmp, { force: true });
  }
}

/** Upload progress from the browser (also tells the server the upload is still alive). */
export async function reportProgress(user: Pick<SessionUser, "id">, jobId: string, uploaded: number) {
  await prisma.importJob.updateMany({ where: { id: jobId, status: "uploading", batch: { userId: user.id } }, data: { uploaded: Math.min(1, Math.max(0, Number(uploaded) || 0)) } });
}

/** The browser couldn't send the file. */
export async function uploadFailed(user: Pick<SessionUser, "id">, jobId: string, message: string) {
  await prisma.importJob.updateMany({ where: { id: jobId, status: "uploading", batch: { userId: user.id } }, data: { status: "failed", error: String(message || "The upload failed.").slice(0, 500), finishedAt: new Date() } });
}

/** Cancel a file that hasn't started importing (still uploading, or waiting in the queue). */
export async function cancelJob(user: Pick<SessionUser, "id">, jobId: string): Promise<JobView> {
  const job = await ownJob(user, jobId);
  const done = await prisma.importJob.updateMany({ where: { id: jobId, status: { in: ["uploading", "queued"] } }, data: { status: "canceled", finishedAt: new Date() } });
  if (!done.count) throw new ImportError(RUNNING.includes(job.status as JobStatus) ? "That file is already being imported, so it can't be canceled." : "That file isn't waiting to import.", 409);
  await drop(job.fileKey);
  await prisma.importJob.update({ where: { id: jobId }, data: { fileKey: null } });
  return jobView((await prisma.importJob.findUnique({ where: { id: jobId } }))!);
}

/** Try a failed (or canceled) file again. If the server still has the file it's queued; otherwise the browser must send it again. */
export async function retryJob(user: SessionUser, jobId: string): Promise<{ job: JobView; needsFile: boolean }> {
  if (user.role === "VIEWER") throw new ImportError("Viewers can't create courses.", 403);
  const job = await ownJob(user, jobId);
  if (job.status !== "failed" && job.status !== "canceled") throw new ImportError("Only files that failed or were canceled can be retried.", 409);
  if (job.format === "bundle") throw new ImportError("Retry the files from this zip one by one.", 409);
  if (job.batch.folderId && !atLeast(await folderAccess(user, job.batch.folderId), "edit")) throw new ImportError("You can't add courses to that folder anymore.", 403);
  const have = await exists(job.fileKey);
  const row = await prisma.importJob.update({
    where: { id: jobId },
    data: { status: have ? "queued" : "uploading", uploaded: have ? 1 : 0, error: null, warnings: [], attempts: 0, finishedAt: null, startedAt: null, ...(have ? {} : { fileKey: null }) },
  });
  if (have) void kick();
  return { job: jobView(row), needsFile: !have };
}

/** Hide a finished batch from the panel (and delete the files it kept for retries). Files still to do are canceled. */
export async function dismissBatch(user: Pick<SessionUser, "id">, batchId: string) {
  const b = await prisma.importBatch.findFirst({ where: { id: batchId, userId: user.id }, include: { jobs: true } });
  if (!b) throw new ImportError("That import doesn't exist.", 404);
  if (b.jobs.some((j) => RUNNING.includes(j.status as JobStatus))) throw new ImportError("Some files are still importing. Dismiss this when they're done.", 409);
  await prisma.importJob.updateMany({ where: { batchId, status: { in: ["uploading", "queued"] } }, data: { status: "canceled", finishedAt: new Date() } });
  await prisma.importBatch.update({ where: { id: batchId }, data: { dismissedAt: new Date() } });
  await Promise.all(b.jobs.map((j) => drop(j.fileKey)));
  await prisma.importJob.updateMany({ where: { batchId }, data: { fileKey: null } });
}

/* ------------------------------------------------------------ the worker */

/** Start queued jobs up to the concurrency limit. Safe to call any time, from any process (jobs are claimed atomically). */
export async function kick(): Promise<void> {
  if (state.kicking) return;
  state.kicking = true;
  try {
    for (;;) {
      const slot = nextSlot([...state.running.values()], CONCURRENCY);
      if (!slot) break;
      // One queue for the whole install (every organization's jobs, oldest batch first); each job runs in its own.
      const next = await rootPrisma.importJob.findFirst({
        where: { status: "queued", batch: { dismissedAt: null }, org: { status: "ACTIVE" }, ...(Number.isFinite(slot.maxSize) ? { size: { lte: slot.maxSize } } : {}) },
        orderBy: [{ batch: { createdAt: "asc" } }, { position: "asc" }, { createdAt: "asc" }],
      });
      if (!next) break;
      const claimed = await rootPrisma.importJob.updateMany({ where: { id: next.id, status: "queued" }, data: { status: "reading", startedAt: new Date(), attempts: { increment: 1 } } });
      if (claimed.count !== 1) continue;
      state.running.set(next.id, next.size);
      void runJob(next.id)
        .catch((e) => console.error("[import]", e instanceof Error ? e.message : e))
        .finally(() => {
          state.running.delete(next.id);
          void kick();
        });
    }
  } finally {
    state.kicking = false;
  }
}

/** Errors people can act on pass through; anything else is logged and summarized. */
function readable(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (e instanceof ImportError) return m;
  if (/prisma|ECONN|EACCES|ENOSPC|Invalid `|at Object\.|\bundefined\b/i.test(m) || m.length > 600) {
    console.error("[import] unexpected error:", e);
    return /ENOSPC/.test(m) ? "The server ran out of disk space while importing this file. Ask your administrator to free some up, then retry." : "Something went wrong on the server while importing this file. Retry it; if it fails again, please report the file.";
  }
  return m;
}

async function runJob(jobId: string): Promise<void> {
  // The worker has no session: the job's organization is the context for everything it reads and writes.
  const row = await rootPrisma.importJob.findUnique({ where: { id: jobId }, select: { orgId: true } });
  if (row) await withOrg(row.orgId, () => runJobInOrg(jobId, row.orgId));
}

async function runJobInOrg(jobId: string, orgId: string): Promise<void> {
  const job = await prisma.importJob.findUnique({ where: { id: jobId }, include: { batch: { include: { user: true } } } });
  if (!job) return;
  const touch = setInterval(() => void rootPrisma.importJob.update({ where: { id: jobId }, data: { startedAt: job.startedAt } }).catch(() => {}), TOUCH_MS);
  const setStage = (status: ImportStage) => rootPrisma.importJob.update({ where: { id: jobId }, data: { status } }).then(() => undefined);
  try {
    const u = job.batch.user;
    const member = await rootPrisma.membership.findUnique({ where: { orgId_userId: { orgId, userId: u.id } } });
    if (u.disabledAt || !member || member.disabledAt) throw new ImportError("Your account was suspended, so this file wasn't imported.");
    const user: SessionUser = { id: u.id, email: u.email, name: u.name, role: member.role, orgId };
    if (user.role === "VIEWER") throw new ImportError("Viewers can't create courses.");
    const folderId = job.batch.folderId;
    if (folderId && !atLeast(await folderAccess(user, folderId), "edit")) throw new ImportError("You can't add courses to the chosen folder anymore.");
    if (!job.fileKey || !(await exists(job.fileKey))) throw new ImportError("The uploaded file is no longer on the server. Retry and choose the file again.");
    const data = new Uint8Array(await readFile(fileOf(job.fileKey)));

    // A zip of several courses: each becomes a job of its own.
    if (/\.zip$/i.test(job.name) || (data[0] === 0x50 && data[1] === 0x4b && !/\.(docx|pptx)$/i.test(job.name))) {
      const bundle = splitBundle(data);
      if (bundle) {
        if (job.parentId) throw new ImportError("This zip holds several courses itself. Unzip it and import its files, or put them straight into the main zip.");
        await expandBundle(job, bundle);
        return;
      }
    }

    const opts = job.batch.options as { notes?: boolean; deck?: boolean };
    const r = await importCourse(user, job.name, data, { notes: opts.notes, deck: opts.deck, folderId, kitId: job.batch.brandKitId, max: BULK_IMPORT_MAX, onStage: setStage });
    await prisma.importJob.update({
      where: { id: jobId },
      data: { status: "done", courseId: r.courseId, title: r.title.slice(0, 300), format: r.report.format, lessons: r.lessons, blocks: r.blocks, images: r.images, warnings: warningsFor(r.report, { duplicateOf: r.duplicateOf }) as never, error: null, finishedAt: new Date(), fileKey: null },
    });
    await drop(job.fileKey);
  } catch (e) {
    await prisma.importJob.update({ where: { id: jobId }, data: { status: "failed", error: readable(e).slice(0, 700), finishedAt: new Date() } }).catch(() => {});
  } finally {
    clearInterval(touch);
  }
}

async function expandBundle(job: { id: string; batchId: string; position: number; fileKey: string | null; name: string }, bundle: NonNullable<ReturnType<typeof splitBundle>>) {
  if (!bundle.files.length) throw new ImportError("There are no course files in this zip (Word, PowerPoint, PDF, Markdown, HTML or Rise exports).");
  if (bundle.files.length > BULK_LIMITS.files) throw new ImportError(`This zip holds ${bundle.files.length} courses; up to ${BULK_LIMITS.files} can be imported at a time. Split it into smaller zips.`);
  await mkdir(/* turbopackIgnore: true */ IMPORT_DIR, { recursive: true });
  const children: { name: string; size: number; fileKey: string | null; status: string; error: string | null }[] = [];
  for (const [i, f] of bundle.files.entries()) {
    const name = f.name.slice(0, 200);
    const problem = fileProblem(name, f.data.byteLength);
    let fileKey: string | null = null;
    if (!problem) {
      fileKey = `${job.id.toLowerCase().replace(/[^a-z0-9]/g, "")}c${i.toString(36)}${Date.now().toString(36)}`.slice(0, 40);
      await writeFile(fileOf(fileKey), f.data);
    }
    children.push({ name, size: f.data.byteLength, fileKey, status: problem ? "failed" : "queued", error: problem });
  }
  const warnings: ImportWarning[] = [];
  if (bundle.ignored.length) warnings.push({ kind: "unsupported", level: "warning", text: `${bundle.ignored.length === 1 ? "1 file in the zip wasn't a course file" : `${bundle.ignored.length} files in the zip weren't course files`} and ${bundle.ignored.length === 1 ? "was" : "were"} left out: ${bundle.ignored.slice(0, 8).map((n) => n.split("/").pop()).join(", ")}${bundle.ignored.length > 8 ? "…" : ""}.` });
  if (bundle.tooBig.length) warnings.push({ kind: "missing-media", level: "warning", text: `${bundle.tooBig.length === 1 ? "1 file" : `${bundle.tooBig.length} files`} in the zip ${bundle.tooBig.length === 1 ? "was" : "were"} too large to unpack (over 400 MB) and left out: ${bundle.tooBig.slice(0, 5).map((n) => n.split("/").pop()).join(", ")}.` });
  await prisma.$transaction([
    prisma.importJob.createMany({ data: children.map((c) => ({ batchId: job.batchId, position: job.position, parentId: job.id, name: c.name, size: c.size, fileKey: c.fileKey, status: c.status, error: c.error, uploaded: 1, ...(c.error ? { finishedAt: new Date() } : {}) })) }),
    prisma.importJob.update({ where: { id: job.id }, data: { status: "done", format: "bundle", title: `${children.length} course file${children.length === 1 ? "" : "s"}`, warnings: warnings as never, finishedAt: new Date(), fileKey: null } }),
  ]);
  await drop(job.fileKey);
}

/* ------------------------------------------------------------ recovery */

async function failStaleUploads(where: object = {}) {
  await rootPrisma.importJob.updateMany({
    where: { ...where, status: "uploading", updatedAt: { lt: new Date(Date.now() - STALE_UPLOAD_MS) } },
    data: { status: "failed", error: "The upload stopped before it finished (the page was closed or the connection dropped). Select Retry and choose the file again.", finishedAt: new Date() },
  });
}

/**
 * Pick up after a crash or restart: jobs that were importing on a server that's gone (their row stopped
 * being touched) go back in the queue, or are marked failed after a few tries. Uploads that went quiet
 * are marked failed. Old batches and their files are cleaned up. Then the queue is kicked.
 */
export async function sweep(): Promise<{ resumed: number; failed: number }> {
  const stale = await rootPrisma.importJob.findMany({ where: { status: { in: RUNNING }, updatedAt: { lt: new Date(Date.now() - STALE_RUN_MS) }, id: { notIn: [...state.running.keys()] } } });
  let resumed = 0;
  let failed = 0;
  for (const j of stale) {
    const next = recovery(j, await exists(j.fileKey));
    const r = await rootPrisma.importJob.updateMany({
      where: { id: j.id, status: j.status, updatedAt: j.updatedAt },
      data: next.action === "resume" ? { status: "queued" } : { status: "failed", error: next.error, finishedAt: new Date() },
    });
    if (next.action === "resume") resumed += r.count;
    else failed += r.count;
  }
  await failStaleUploads();
  // Clean up: dismissed batches after a week, forgotten finished ones after a month (their files with them).
  const old = await rootPrisma.importBatch.findMany({
    where: { OR: [{ dismissedAt: { lt: new Date(Date.now() - KEEP_DISMISSED_MS) } }, { createdAt: { lt: new Date(Date.now() - KEEP_FINISHED_MS) }, jobs: { none: { status: { in: ["uploading", ...ACTIVE] } } } }] },
    include: { jobs: { select: { fileKey: true } } },
    take: 50,
  });
  for (const b of old) {
    await Promise.all(b.jobs.map((j) => drop(j.fileKey)));
    await rootPrisma.importBatch.delete({ where: { id: b.id } }).catch(() => {});
  }
  await kick();
  return { resumed, failed };
}

/** Started once per server process (instrumentation.ts). */
export function startImportQueue() {
  if (state.sweeper || process.env.IMPORT_QUEUE === "off") return;
  void sweep().catch((e) => console.error("[import] sweep:", e instanceof Error ? e.message : e));
  state.sweeper = setInterval(() => void sweep().catch((e) => console.error("[import] sweep:", e instanceof Error ? e.message : e)), SWEEP_MS);
  state.sweeper.unref?.();
}
