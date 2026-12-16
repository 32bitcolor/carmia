import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import { ASSET_DIR } from "./assets";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { hashPassword, verifyPassword } from "./auth";
import { prisma } from "./db";
import { orgSettings } from "./org";
import { decrypt, encrypt } from "./reviews";

/**
 * File review (Review 360's uploaded-file review): share a video, PDF or image on its own and collect
 * comments anchored to a moment (video), a page (PDF) or a point (PDF pages and images). A file review
 * has versions (upload a new file to the same link) and the same link rules as course review links
 * (Admin → Settings: on/off, password required, longest expiry).
 *
 * Who can do what: everyone in the organisation can see file reviews (In review); editors and owners can
 * comment, reply and resolve; the person who shared it and organisation owners can change or delete it.
 * Files live in data/assets/review/, outside /assets/, so they're only served through the review.
 */

const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");
const secret = () => process.env.SESSION_SECRET ?? "";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const REVIEW_DIR = join(/* turbopackIgnore: true */ ASSET_DIR, "review");
export const fileReviewUrl = (token: string) => `${PUBLIC_URL}/review/file/${token}`;

/**
 * What can be reviewed, and how big. A single request is capped by Cloudflare at 100 MB, so files over
 * DIRECT_MAX_BYTES arrive as a chunked upload (lib/chunked-upload.ts) and the route takes them by upload id.
 */
export const FILE_KINDS = {
  video: { ext: ["mp4", "webm"], max: 1024 * 1024 * 1024, label: "MP4 or WebM video" },
  pdf: { ext: ["pdf"], max: 200 * 1024 * 1024, label: "PDF" },
  image: { ext: ["png", "jpg", "jpeg", "webp", "gif"], max: 20 * 1024 * 1024, label: "PNG, JPEG, WebP or GIF image" },
} as const;
export type FileKind = keyof typeof FILE_KINDS;
const TYPES: Record<string, string> = { mp4: "video/mp4", webm: "video/webm", pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
const SAFE_KEY = /^[a-z0-9]+\.(mp4|webm|pdf|png|jpg|jpeg|webp|gif)$/;

export const extOf = (name: string) => name.split(".").pop()?.toLowerCase() ?? "";
export function fileKindOf(name: string): FileKind | null {
  const ext = extOf(name);
  for (const [k, v] of Object.entries(FILE_KINDS)) if ((v.ext as readonly string[]).includes(ext)) return k as FileKind;
  return null;
}
export const MAX_FILE_BYTES = Math.max(...Object.values(FILE_KINDS).map((k) => k.max));
/** The most one request may carry (Cloudflare's 100 MB body limit, less headroom). Bigger files are uploaded in chunks. */
export const DIRECT_MAX_BYTES = 95 * 1024 * 1024;

/** Check a received upload really is what its name says (magic bytes), so nothing else is served as a video, PDF or image. */
async function sniff(tmp: string, kind: FileKind, ext: string) {
  // Only the first bytes: a reviewed video can be a gigabyte.
  const h = await open(tmp, "r");
  const fh = Buffer.alloc(16);
  try {
    await h.read(fh, 0, 16, 0);
  } finally {
    await h.close();
  }
  const hex = fh.toString("hex");
  const ascii = fh.toString("latin1");
  const ok =
    kind === "pdf"
      ? ascii.startsWith("%PDF-")
      : kind === "video"
        ? ext === "webm"
          ? hex.startsWith("1a45dfa3")
          : ascii.slice(4, 8) === "ftyp"
        : ext === "png"
          ? hex.startsWith("89504e47")
          : ext === "gif"
            ? ascii.startsWith("GIF8")
            : ext === "webp"
              ? ascii.startsWith("RIFF") && ascii.slice(8, 12) === "WEBP"
              : hex.startsWith("ffd8ff");
  if (!ok) throw new Error(`That file isn't a valid ${FILE_KINDS[kind].label}.`);
}

export interface Upload {
  tmp: string;
  bytes: number;
  name: string;
}

async function store(up: Upload, kind: FileKind) {
  const ext = extOf(up.name);
  await sniff(up.tmp, kind, ext);
  const key = `${randomBytes(12).toString("hex")}.${ext}`;
  await mkdir(REVIEW_DIR, { recursive: true });
  await rename(up.tmp, join(REVIEW_DIR, key));
  return { key, name: up.name.slice(0, 200), mime: TYPES[ext]!, bytes: up.bytes };
}

/** Open a stored review file for serving, optionally a byte range (video seeking). */
export async function openReviewFile(key: string, range?: string | null) {
  if (!SAFE_KEY.test(key)) return null;
  const p = join(REVIEW_DIR, key);
  const s = await stat(p).catch(() => null);
  if (!s?.isFile()) return null;
  const type = TYPES[extOf(key)]!;
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    const start = Math.max(0, m[1] ? Number(m[1]) : s.size - Number(m[2]));
    const end = Math.min(m[1] && m[2] ? Number(m[2]) : s.size - 1, s.size - 1);
    if (start > end) return { size: s.size, type, invalid: true as const };
    return { size: s.size, type, start, end, stream: createReadStream(p, { start, end }) };
  }
  return { size: s.size, type, stream: createReadStream(p) };
}

/* ------------------------------------------------------------------- studio */

const canComment = (user: SessionUser) => user.role !== "VIEWER";
const canManage = (user: SessionUser, fr: { ownerId: string }) => user.role === "OWNER" || fr.ownerId === user.id;

async function load(id: string) {
  const fr = await prisma.fileReview.findFirst({ where: { id, deletedAt: null } });
  if (!fr) throw new Error("That file review doesn't exist.");
  return fr;
}
async function loadManaged(user: SessionUser, id: string) {
  const fr = await load(id);
  if (!canManage(user, fr)) throw new Error("Only the person who shared this file, or an organisation owner, can change it.");
  return fr;
}

async function linkRules(opts: { password?: string | null; expiresDays?: number | null }) {
  const org = await orgSettings();
  if (!org.reviewLinksEnabled) throw new Error("Review links are turned off for this CourseForge (Admin → Settings).");
  if (org.reviewLinkRequirePassword && !opts.password) throw new Error("Review links need a password here: add one.");
  let days = opts.expiresDays ?? null;
  if (org.reviewLinkMaxDays > 0 && (!days || days > org.reviewLinkMaxDays)) days = org.reviewLinkMaxDays;
  return { expiresAt: days ? new Date(Date.now() + days * 86_400_000) : null };
}

export async function createFileReview(user: SessionUser, up: Upload, opts: { title?: string; password?: string; expiresDays?: number } = {}) {
  if (!canComment(user)) throw new Error("Viewers can't share files for review.");
  const kind = fileKindOf(up.name);
  if (!kind) throw new Error("Upload a video (MP4, WebM), a PDF or an image (PNG, JPEG, WebP, GIF).");
  if (up.bytes > FILE_KINDS[kind].max) throw new Error(`That file is too large (max ${Math.round(FILE_KINDS[kind].max / 1048576)} MB).`);
  const { expiresAt } = await linkRules(opts);
  const file = await store(up, kind);
  const token = randomBytes(18).toString("base64url");
  const title = (opts.title?.trim() || up.name.replace(/\.[^.]+$/, "")).slice(0, 120);
  const row = await prisma.fileReview.create({
    data: {
      title,
      kind,
      tokenHash: sha(token),
      tokenEnc: encrypt(token),
      passwordHash: opts.password ? await hashPassword(opts.password) : null,
      expiresAt,
      ownerId: user.id,
      versions: { create: { number: 1, ...file, createdById: user.id } },
    },
  });
  await audit(user, "file-review.created", { type: "file-review", id: row.id, label: title }, { kind, password: !!opts.password, expiresDays: opts.expiresDays ?? null });
  return { id: row.id, url: fileReviewUrl(token) };
}

/** Upload a new version of the file to the same link. Comments on earlier versions stay, tagged with their version. */
export async function addFileReviewVersion(user: SessionUser, id: string, up: Upload) {
  const fr = await loadManaged(user, id);
  const kind = fileKindOf(up.name);
  if (!kind || kind !== fr.kind) throw new Error(`Upload a ${FILE_KINDS[fr.kind as FileKind].label}: a new version has to be the same kind of file.`);
  if (up.bytes > FILE_KINDS[kind].max) throw new Error(`That file is too large (max ${Math.round(FILE_KINDS[kind].max / 1048576)} MB).`);
  const file = await store(up, kind);
  const number = fr.version + 1;
  await prisma.$transaction([prisma.fileReviewVersion.create({ data: { fileReviewId: id, number, ...file, createdById: user.id } }), prisma.fileReview.update({ where: { id }, data: { version: number } })]);
  await audit(user, "file-review.version", { type: "file-review", id, label: fr.title }, { version: number });
  return number;
}

export async function updateFileReview(user: SessionUser, id: string, patch: { title?: string; password?: string | null; expiresDays?: number | null; commentsOff?: boolean; on?: boolean }) {
  const fr = await loadManaged(user, id);
  const data: Record<string, unknown> = {};
  if (patch.title !== undefined) data.title = patch.title.trim().slice(0, 120) || fr.title;
  if (patch.commentsOff !== undefined) data.commentsOff = patch.commentsOff;
  if (patch.password !== undefined) {
    const org = await orgSettings();
    if (!patch.password && org.reviewLinkRequirePassword) throw new Error("Review links need a password here.");
    data.passwordHash = patch.password ? await hashPassword(patch.password) : null;
  }
  if (patch.expiresDays !== undefined) data.expiresAt = (await linkRules({ password: "x", expiresDays: patch.expiresDays })).expiresAt;
  if (patch.on !== undefined) data.revokedAt = patch.on ? null : new Date();
  await prisma.fileReview.update({ where: { id }, data });
  await audit(user, patch.on === false ? "file-review.revoked" : "file-review.updated", { type: "file-review", id, label: fr.title }, { fields: Object.keys(data) });
}

export async function deleteFileReview(user: SessionUser, id: string) {
  const fr = await loadManaged(user, id);
  const versions = await prisma.fileReviewVersion.findMany({ where: { fileReviewId: id }, select: { key: true } });
  await prisma.fileReview.delete({ where: { id } });
  await Promise.all(versions.map((v) => rm(join(REVIEW_DIR, v.key), { force: true })));
  await audit(user, "file-review.deleted", { type: "file-review", id, label: fr.title });
}

/** File reviews for In review, newest feedback first. */
export async function listFileReviews() {
  const rows = await prisma.fileReview.findMany({
    where: { deletedAt: null },
    include: {
      owner: { select: { id: true, name: true } },
      comments: { where: { parentId: null, status: "OPEN" }, select: { authorName: true, body: true, createdAt: true }, orderBy: { createdAt: "desc" } },
    },
  });
  return rows
    .map((r) => ({ id: r.id, title: r.title, kind: r.kind as FileKind, owner: r.owner, version: r.version, revoked: !!r.revokedAt, expired: !!r.expiresAt && r.expiresAt < new Date(), open: r.comments, updatedAt: r.updatedAt, latest: r.comments[0]?.createdAt ?? null }))
    .sort((a, b) => +(b.latest ?? b.updatedAt) - +(a.latest ?? a.updatedAt));
}

/** One file review for the studio page. */
export async function getFileReview(user: SessionUser, id: string) {
  const fr = await prisma.fileReview.findFirst({ where: { id, deletedAt: null }, include: { owner: { select: { id: true, name: true } }, versions: { orderBy: { number: "asc" } } } });
  if (!fr) return null;
  return {
    id: fr.id,
    title: fr.title,
    kind: fr.kind as FileKind,
    owner: fr.owner,
    url: fileReviewUrl(decrypt(fr.tokenEnc)),
    hasPassword: !!fr.passwordHash,
    expiresAt: fr.expiresAt?.toISOString() ?? null,
    revoked: !!fr.revokedAt,
    commentsOff: fr.commentsOff,
    version: fr.version,
    versions: fr.versions.map((v) => ({ number: v.number, name: v.name, bytes: v.bytes, createdAt: v.createdAt.toISOString(), src: `/api/file-reviews/${fr.id}/file?v=${v.number}` })),
    canManage: canManage(user, fr),
    canComment: canComment(user),
  };
}
export type FileReviewView = NonNullable<Awaited<ReturnType<typeof getFileReview>>>;

/** The stored file for a version (studio and reviewer routes serve it). */
export async function versionFile(fileReviewId: string, number: number) {
  return prisma.fileReviewVersion.findUnique({ where: { fileReviewId_number: { fileReviewId, number } }, select: { key: true, name: true } });
}

/* ----------------------------------------------------------------- reviewers */

/** A live file review by its URL token, or why it can't be opened. */
export async function fileReviewByToken(token: string) {
  const row = await prisma.fileReview.findUnique({ where: { tokenHash: sha(token) } });
  if (!row || row.deletedAt) return { error: "This review link doesn't exist." } as const;
  if (!(await orgSettings()).reviewLinksEnabled) return { error: "Review links are turned off." } as const;
  if (row.revokedAt) return { error: "This review link has been turned off." } as const;
  if (row.expiresAt && row.expiresAt < new Date()) return { error: "This review link has expired." } as const;
  return { review: row } as const;
}

export interface FileReviewer {
  name: string;
  email?: string;
}
const COOKIE = "cf_file_review";

export async function startFileReview(token: string, input: { name: string; email?: string; password?: string }) {
  const r = await fileReviewByToken(token);
  if ("error" in r) throw new Error(r.error);
  if (r.review.passwordHash && !(await verifyPassword(input.password ?? "", r.review.passwordHash))) throw new Error("That password isn't right.");
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Enter your name so the team knows who commented.");
  const email = input.email?.trim().slice(0, 200) || undefined;
  const jwt = await new SignJWT({ name, email, fr: r.review.id }).setProtectedHeader({ alg: "HS256" }).setAudience("file-review").setIssuedAt().setExpirationTime("30d").sign(new TextEncoder().encode(secret()));
  (await cookies()).set(COOKIE, jwt, { httpOnly: true, sameSite: "lax", secure: PUBLIC_URL.startsWith("https"), path: "/", maxAge: 30 * 86_400 });
}

export async function currentFileReviewer(fileReviewId: string): Promise<FileReviewer | null> {
  const jwt = (await cookies()).get(COOKIE)?.value;
  if (!jwt) return null;
  try {
    const { payload } = await jwtVerify(jwt, new TextEncoder().encode(secret()), { audience: "file-review" });
    return payload.fr === fileReviewId ? { name: String(payload.name), ...(payload.email ? { email: String(payload.email) } : {}) } : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ comments */

export interface Anchor {
  timecode?: number | null;
  page?: number | null;
  x?: number | null;
  y?: number | null;
}

export async function listFileComments(fileReviewId: string) {
  const rows = await prisma.fileComment.findMany({ where: { fileReviewId, parentId: null }, orderBy: { createdAt: "asc" }, include: { replies: { orderBy: { createdAt: "asc" } } } });
  const shape = (c: (typeof rows)[number] | (typeof rows)[number]["replies"][number]) => ({ id: c.id, authorName: c.authorName, fromStudio: !!c.userId, body: c.body, createdAt: c.createdAt.toISOString(), version: c.version });
  return rows.map((c) => ({ ...shape(c), status: c.status, timecode: c.timecode, page: c.page, x: c.x, y: c.y, replies: c.replies.map(shape) }));
}
export type FileCommentView = Awaited<ReturnType<typeof listFileComments>>[number];

const g = globalThis as typeof globalThis & { __cfFileCommentRate?: Map<string, number[]> };
const recent: Map<string, number[]> = (g.__cfFileCommentRate ??= new Map());
function rateLimit(key: string) {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 600_000);
  if (hits.length >= 30) throw new Error("You're commenting very quickly. Wait a few minutes and try again.");
  hits.push(now);
  recent.set(key, hits);
}

/** Keep only a well-formed anchor for this kind of file. */
function cleanAnchor(kind: string, a: Anchor): Anchor {
  const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
  const point = { x: num(a.x, 0, 1), y: num(a.y, 0, 1) };
  const pt = point.x !== null && point.y !== null ? point : { x: null, y: null };
  if (kind === "video") return { timecode: num(a.timecode, 0, 86_400) };
  if (kind === "pdf") {
    const page = num(a.page, 1, 100_000);
    return page === null ? {} : { page: Math.floor(page), ...pt };
  }
  return pt;
}

export async function addFileComment(input: { fileReviewId: string; version?: number; parentId?: string; anchor?: Anchor; body: string; author: { name: string; email?: string; userId?: string } }) {
  const fr = await load(input.fileReviewId);
  const body = input.body.trim().slice(0, 4000);
  if (!body) throw new Error("Write a comment first.");
  if (!input.author.userId) {
    if (fr.commentsOff) throw new Error("Comments are turned off for this review.");
    rateLimit(`${fr.id}:${input.author.name}`);
  }
  const version = input.version && input.version >= 1 && input.version <= fr.version ? input.version : fr.version;
  if (input.parentId) {
    const parent = await prisma.fileComment.findUnique({ where: { id: input.parentId } });
    if (!parent || parent.fileReviewId !== fr.id || parent.parentId) throw new Error("That conversation isn't available.");
  }
  const anchor = input.parentId ? {} : cleanAnchor(fr.kind, input.anchor ?? {});
  const row = await prisma.fileComment.create({
    data: { fileReviewId: fr.id, version, parentId: input.parentId, ...anchor, body, authorName: input.author.name.slice(0, 80), authorEmail: input.author.email, userId: input.author.userId },
  });
  // A reply re-opens a resolved thread.
  if (input.parentId) await prisma.fileComment.update({ where: { id: input.parentId }, data: { status: "OPEN", resolvedAt: null } });
  await notifyFileComment(fr, input, body).catch((e) => console.error("[notify] file comment:", e instanceof Error ? e.message : e));
  return row.id;
}

export async function setFileCommentStatus(user: SessionUser, commentId: string, status: "OPEN" | "RESOLVED") {
  if (!canComment(user)) throw new Error("Viewers can't resolve comments.");
  const c = await prisma.fileComment.findUnique({ where: { id: commentId }, select: { id: true, parentId: true, fileReviewId: true } });
  if (!c) throw new Error("That comment doesn't exist.");
  await load(c.fileReviewId);
  await prisma.fileComment.update({ where: { id: c.parentId ?? c.id }, data: { status, resolvedAt: status === "RESOLVED" ? new Date() : null } });
}

async function notifyFileComment(fr: { id: string; title: string; ownerId: string }, input: { parentId?: string; author: { name: string; userId?: string } }, body: string) {
  const thread = input.parentId ? await prisma.fileComment.findMany({ where: { OR: [{ id: input.parentId }, { parentId: input.parentId }], userId: { not: null } }, select: { userId: true } }) : [];
  const to = [fr.ownerId, ...thread.map((c) => c.userId!)].filter((id) => id !== input.author.userId);
  const { notify } = await import("./notify");
  await notify(to, {
    kind: "review-comment",
    title: `${input.author.name} ${input.parentId ? "replied" : "commented"} on “${fr.title}”`,
    body: body.length > 280 ? `${body.slice(0, 277)}…` : body,
    href: `/review/files/${fr.id}`,
  });
}

/* -------------------------------------------------------------------- export */

const csvCell = (v: unknown) => {
  const t = String(v ?? "");
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return `"${safe.replace(/"/g, '""')}"`;
};
export const timeLabel = (s: number) => {
  const t = Math.floor(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
};

/** Every comment and reply as CSV, threads kept together. */
export async function fileCommentsCsv(fileReviewId: string) {
  const threads = await listFileComments(fileReviewId);
  const head = ["Thread", "Type", "Version", "Where", "Author", "Team", "Status", "Date", "Comment"];
  const lines = [head.map(csvCell).join(",")];
  threads.forEach((t, i) => {
    const where = t.timecode != null ? timeLabel(t.timecode) : t.page != null ? `Page ${t.page}${t.x != null ? " (pinned)" : ""}` : t.x != null ? "Pinned" : "";
    lines.push([i + 1, "Comment", t.version, where, t.authorName, t.fromStudio ? "yes" : "", t.status === "RESOLVED" ? "Resolved" : "Open", t.createdAt, t.body].map(csvCell).join(","));
    for (const r of t.replies) lines.push([i + 1, "Reply", r.version, "", r.authorName, r.fromStudio ? "yes" : "", "", r.createdAt, r.body].map(csvCell).join(","));
  });
  return lines.join("\r\n") + "\r\n";
}

/* ----------------------------------------------------------------- from a URL */

const EXT_OF_TYPE: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/** Download a public https file (SSRF-guarded) into an upload, for AI assistants (share_file_for_review, add_file_review_version). */
export async function uploadFromUrl(src: string): Promise<Upload> {
  const { safeFetch } = await import("./net");
  const { writeFile } = await import("node:fs/promises");
  let name = decodeURIComponent(new URL(src).pathname.split("/").pop() || "file").slice(0, 200);
  const r = await safeFetch(src, { maxBytes: DIRECT_MAX_BYTES, timeoutMs: 120_000 }); // fetched into memory, so the one-request cap
  // A name without a known extension takes one from the content type.
  if (!fileKindOf(name)) {
    const ext = EXT_OF_TYPE[r.type.split(";")[0]!.trim().toLowerCase()];
    if (ext) name = `${name.replace(/\.[^.]*$/, "") || "file"}.${ext}`;
  }
  await mkdir(ASSET_DIR, { recursive: true });
  const tmp = join(ASSET_DIR, `.upload-${Date.now()}-${randomBytes(6).toString("hex")}`);
  await writeFile(tmp, r.body);
  return { tmp, bytes: r.body.length, name };
}
