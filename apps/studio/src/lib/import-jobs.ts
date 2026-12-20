import type { ImportWarning } from "./import-warnings";

/** Bulk import: shared between the server queue and the browser (limits, file checks, view types). */

export const BULK_LIMITS = {
  /** Files in one batch (and courses in one zip). */
  files: 100,
  /** One file. Big Rise exports with video run to hundreds of MB; they're sent in chunks. */
  fileBytes: 600 * 1024 * 1024,
  /** All the files of one batch together. */
  batchBytes: 5 * 1024 ** 3,
} as const;

/** File types that become courses. */
export const COURSE_EXT = ["docx", "pptx", "pdf", "md", "markdown", "txt", "html", "htm", "zip"] as const;
export const ACCEPT = COURSE_EXT.map((e) => `.${e}`).join(",");

const ext = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
export const isCourseFile = (name: string) => (COURSE_EXT as readonly string[]).includes(ext(name));

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

/** Why a file can't be imported before it's even sent (wrong type, empty, too large), or null. */
export function fileProblem(name: string, size: number): string | null {
  const e = ext(name);
  if (e === "doc" || e === "ppt") return "Old Word and PowerPoint files (.doc, .ppt) aren't supported. Save the file as .docx or .pptx and import that.";
  if (!isCourseFile(name)) return "That file type isn't supported. Import Word (.docx), PowerPoint (.pptx), PDF, Markdown, HTML, or a Rise 360 export (.zip).";
  if (size <= 0) return "The file is empty.";
  if (size > BULK_LIMITS.fileBytes) return `The file is larger than ${mb(BULK_LIMITS.fileBytes)}, the most Carmia imports at once.`;
  return null;
}

/** uploading → queued → reading → converting → saving → done, or failed / canceled. */
export type JobStatus = "uploading" | "queued" | "reading" | "converting" | "saving" | "done" | "failed" | "canceled";

export const FINISHED: readonly JobStatus[] = ["done", "failed", "canceled"];
export const isFinished = (s: JobStatus) => FINISHED.includes(s);

export const STATUS_LABEL: Record<JobStatus, string> = {
  uploading: "Uploading",
  queued: "Waiting",
  reading: "Reading",
  converting: "Converting",
  saving: "Saving",
  done: "Imported",
  failed: "Failed",
  canceled: "Canceled",
};

export interface JobView {
  id: string;
  name: string;
  size: number;
  status: JobStatus;
  uploaded: number;
  /** Set when this file came out of a zip of several courses (the zip's job). */
  parentId: string | null;
  courseId: string | null;
  title: string | null;
  format: string | null;
  lessons: number;
  blocks: number;
  images: number;
  warnings: ImportWarning[];
  error: string | null;
  canRetry: boolean;
}

export interface BatchView {
  id: string;
  createdAt: string;
  folder: { id: string; name: string } | null;
  kit: { id: string; name: string } | null;
  notes: { text: string; files?: string[] }[];
  jobs: JobView[];
}

/** How far a file is through the whole pipeline, 0–1 (upload counts for half, each import stage for a share of the rest). */
export function jobProgress(j: Pick<JobView, "status" | "uploaded">): number {
  switch (j.status) {
    case "uploading":
      return 0.5 * j.uploaded;
    case "queued":
      return 0.5;
    case "reading":
      return 0.6;
    case "converting":
      return 0.7;
    case "saving":
      return 0.85;
    default:
      return 1;
  }
}

/** Jobs that are courses (a zip of several courses is a container, not a course). */
export const courseJobs = (b: BatchView) => b.jobs.filter((j) => j.format !== "bundle");

export function batchSummary(b: BatchView) {
  const jobs = courseJobs(b);
  const done = jobs.filter((j) => j.status === "done").length;
  const failed = jobs.filter((j) => j.status === "failed").length;
  const canceled = jobs.filter((j) => j.status === "canceled").length;
  const active = b.jobs.filter((j) => !isFinished(j.status)).length;
  const warnings = b.jobs.reduce((n, j) => n + j.warnings.filter((w) => w.level === "warning").length, 0);
  const progress = jobs.length ? jobs.reduce((n, j) => n + jobProgress(j), 0) / jobs.length : 1;
  return { total: jobs.length, done, failed, canceled, active, warnings, progress };
}

/* ------------------------------------------------------------ folders */

/** Junk that folders pick up (macOS and Windows metadata, hidden files): ignored without a mention. */
export const isJunkPath = (p: string) => /(^|\/)(__MACOSX|Thumbs\.db|desktop\.ini)(\/|$)/i.test(p) || /(^|\/)\.[^/]*$/.test(p) || /(^|\/)\.[^/]+\//.test(p);

export type FolderPlan = {
  /** Courses to import: one file as it is, or several (an unzipped Rise export, a Markdown file with its pictures) to zip first. */
  items: ({ kind: "file"; path: string } | { kind: "zip"; name: string; root: string; paths: string[] })[];
  /** Files that aren't course files (named in the status panel). */
  skipped: string[];
};

/**
 * What to import from a chosen folder (paths relative to it, e.g. "Exports/Safety/index.html"):
 * each unzipped Rise export (a folder with index.html) becomes one course, zipped in the browser first;
 * Markdown and HTML files come with the pictures in their folder; Word, PowerPoint, PDF and zip files are
 * imported as they are. Plain .txt files in a folder are skipped (they're usually read-me files).
 */
export function planFolder(paths: string[]): FolderPlan {
  const all = paths.map((p) => p.replace(/\\/g, "/").replace(/^\/+/, "")).filter((p) => p && !isJunkPath(p));
  const set = new Set(all);
  const dirOf = (p: string) => p.replace(/[^/]*$/, "");
  // Unzipped exports: folders with an index.html and a lib/ or assets/ folder, or a SCORM scormcontent/ folder.
  const roots = new Set<string>();
  for (const p of all) {
    const m = /^(.*?)(scormcontent\/)?index\.html$/i.exec(p);
    if (!m) continue;
    const d = m[1]!;
    const inner = d + (m[2] ?? "");
    if (m[2] || all.some((o) => o.startsWith(`${inner}lib/`) || o.startsWith(`${inner}assets/`))) roots.add(d);
  }
  const rise = [...roots].filter((d) => ![...roots].some((o) => o !== d && d.startsWith(o))).sort();
  const items: FolderPlan["items"] = [];
  const used = new Set<string>();
  for (const d of rise) {
    const inside = all.filter((p) => p.startsWith(d));
    inside.forEach((p) => used.add(p));
    const name = (d.replace(/\/$/, "").split("/").pop() || "Rise export") + ".zip";
    items.push({ kind: "zip", name, root: d, paths: inside });
  }
  const rest = all.filter((p) => !used.has(p));
  for (const p of rest.filter((p) => /\.(docx|pptx|pdf|zip)$/i.test(p))) (items.push({ kind: "file", path: p }), used.add(p));
  for (const p of rest.filter((p) => /\.(md|markdown|html?)$/i.test(p) && !used.has(p))) {
    const d = dirOf(p);
    const pics = rest.filter((o) => !used.has(o) && o.startsWith(d) && /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(o));
    used.add(p);
    if (!pics.length) {
      items.push({ kind: "file", path: p });
      continue;
    }
    pics.forEach((o) => used.add(o));
    items.push({ kind: "zip", name: `${p.split("/").pop()!.replace(/\.[^.]+$/, "")}.zip`, root: d, paths: [p, ...pics] });
  }
  return { items, skipped: all.filter((p) => !used.has(p) && set.has(p)) };
}

/* ------------------------------------------------------------ queue rules (pure, for the server queue and tests) */

export const QUEUE = {
  /** Files this big run one at a time (a big Rise export unpacks to a lot of memory). */
  heavyBytes: 120 * 1024 * 1024,
  /** Tries before a job that keeps getting interrupted is marked failed. */
  maxAttempts: 3,
} as const;

/** What the queue may start next, given the sizes of the files it's importing: null when it's full, else the largest size allowed. */
export function nextSlot(running: number[], concurrency: number): { maxSize: number } | null {
  if (running.length >= concurrency) return null;
  return { maxSize: running.some((b) => b > QUEUE.heavyBytes) ? QUEUE.heavyBytes : Number.POSITIVE_INFINITY };
}

/** A job a server stopped working on (it crashed or restarted): pick it up again, or give up. */
export function recovery(job: { attempts: number }, fileStillThere: boolean): { action: "resume" } | { action: "fail"; error: string } {
  if (fileStillThere && job.attempts < QUEUE.maxAttempts) return { action: "resume" };
  return {
    action: "fail",
    error: !fileStillThere
      ? "The server restarted while importing this file, and the file was lost. Select Retry and choose the file again."
      : "The server was interrupted several times while importing this file. It may be too large or damaged; retry it, or try a smaller export.",
  };
}
