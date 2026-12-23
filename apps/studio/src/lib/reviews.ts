import "server-only";
import { requireCourse } from "./access";
import { readCourse, setBlockField } from "@carmia/collab";
import { applyText, extractText, type Course } from "@carmia/schema";
import { applyEditable, blockTexts, changedStrings, suggestionSummary, type TextSuggestion } from "./text-suggestions";
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { jwtVerify, SignJWT } from "jose";
import { cookies } from "next/headers";
import type { SessionUser } from "./auth";
import { hashPassword, verifyPassword } from "./auth";
import { prisma } from "./db";
import { readLiveCourse, withLiveDoc } from "./live-docs";
import { orgSettings } from "./org";
import { audit } from "./audit";
import { PUBLIC_URL } from "./public-url";
import { sha256 } from "./hash";
import { sessionSecret } from "./session-secret";

const encKey = () => scryptSync(sessionSecret(), "courseforge-review-links", 32);

/** Seal a URL token so people who can edit the course can copy the link again (also used by live packages). */
export function encrypt(token: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(token, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}
export function decrypt(blob: string) {
  const [iv, tag, data] = blob.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", encKey(), iv!);
  d.setAuthTag(tag!);
  return Buffer.concat([d.update(data!), d.final()]).toString("utf8");
}

export const reviewUrl = (token: string) => `${PUBLIC_URL}/review/${token}`;

/** Studio-side view of a link (the URL is decrypted for people who can edit the course). */
export async function listReviewLinks(courseId: string) {
  const rows = await prisma.reviewLink.findMany({ where: { courseId }, orderBy: { createdAt: "desc" }, include: { _count: { select: { comments: true } } } });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    url: reviewUrl(decrypt(r.tokenEnc)),
    hasPassword: !!r.passwordHash,
    expiresAt: r.expiresAt,
    revoked: !!r.revokedAt,
    commentsOff: r.commentsOff,
    version: r.version,
    updatedAt: r.updatedAt,
    comments: r._count.comments,
  }));
}

export async function createReviewLink(user: SessionUser, courseId: string, opts: { title?: string; password?: string; expiresDays?: number } = {}) {
  if (user.role === "VIEWER") throw new Error("Viewers can't share courses for review.");
  await requireCourse(user, courseId, "edit");
  const org = await orgSettings();
  if (!org.reviewLinksEnabled) throw new Error("Review links are turned off for this Carmia (Admin → Settings).");
  if (org.reviewLinkRequirePassword && !opts.password) throw new Error("Review links need a password here: add one.");
  if (org.reviewLinkMaxDays > 0 && (!opts.expiresDays || opts.expiresDays > org.reviewLinkMaxDays)) opts = { ...opts, expiresDays: org.reviewLinkMaxDays };
  const course = await readLiveCourse(courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const token = randomBytes(18).toString("base64url");
  const row = await prisma.reviewLink.create({
    data: {
      courseId,
      title: (opts.title?.trim() || `Review of ${course.title}`).slice(0, 120),
      tokenHash: sha256(token),
      tokenEnc: encrypt(token),
      snapshot: course as object,
      versions: { create: { number: 1, snapshot: course as object, createdById: user.id } },
      passwordHash: opts.password ? await hashPassword(opts.password) : null,
      expiresAt: opts.expiresDays ? new Date(Date.now() + opts.expiresDays * 86_400_000) : null,
      createdById: user.id,
    },
  });
  await audit(user, "review-link.created", { type: "course", id: courseId, label: course.title }, { title: row.title, password: !!opts.password, expiresDays: opts.expiresDays ?? null });
  return { id: row.id, url: reviewUrl(token) };
}

/**
 * Reviewers see a snapshot; this publishes the course as it is now to the same link as a new version
 * (Review 360's versions). Earlier versions stay, and reviewers can switch back to read them.
 */
export async function refreshReviewLink(user: SessionUser, linkId: string) {
  if (user.role === "VIEWER") throw new Error("Viewers can't update review links.");
  const link = await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId } });
  await requireCourse(user, link.courseId, "edit");
  const course = await readLiveCourse(link.courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const number = link.version + 1;
  await prisma.$transaction([
    prisma.reviewVersion.create({ data: { reviewLinkId: linkId, number, snapshot: course as object, createdById: user.id } }),
    prisma.reviewLink.update({ where: { id: linkId }, data: { snapshot: course as object, version: number } }),
  ]);
  return { version: number };
}

/** A link's published versions, newest first (who published each is not shown to reviewers). */
export async function listReviewVersions(linkId: string) {
  return prisma.reviewVersion.findMany({ where: { reviewLinkId: linkId }, orderBy: { number: "desc" }, select: { number: true, createdAt: true } });
}

/** The course as a given version of the link showed it, or null. */
export async function reviewVersionSnapshot(linkId: string, number: number) {
  const v = await prisma.reviewVersion.findUnique({ where: { reviewLinkId_number: { reviewLinkId: linkId, number } }, select: { snapshot: true } });
  return (v?.snapshot as unknown as Course | undefined) ?? null;
}

export async function revokeReviewLink(user: SessionUser, linkId: string) {
  if (user.role === "VIEWER") throw new Error("Viewers can't revoke review links.");
  await requireCourse(user, (await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId }, select: { courseId: true } })).courseId, "edit");
  const link = await prisma.reviewLink.update({ where: { id: linkId }, data: { revokedAt: new Date() } });
  await audit(user, "review-link.revoked", { type: "review-link", id: linkId, label: link.title });
}

/** Let reviewers comment on a link, or stop them (they can still open it and read the comments). */
export async function setReviewComments(user: SessionUser, linkId: string, on: boolean) {
  if (user.role === "VIEWER") throw new Error("Viewers can't change review links.");
  await requireCourse(user, (await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId }, select: { courseId: true } })).courseId, "edit");
  const link = await prisma.reviewLink.update({ where: { id: linkId }, data: { commentsOff: !on } });
  await audit(user, on ? "review-link.comments-on" : "review-link.comments-off", { type: "review-link", id: linkId, label: link.title });
}

/** A live link by its URL token, or why it can't be used. */
export async function linkByToken(token: string) {
  const row = await prisma.reviewLink.findUnique({ where: { tokenHash: sha256(token) }, include: { course: { select: { deletedAt: true } } } });
  if (!row) return { error: "This review link doesn't exist." } as const;
  if (row.course.deletedAt) return { error: "This course has been deleted." } as const;
  if (!(await orgSettings()).reviewLinksEnabled) return { error: "Review links are turned off." } as const;
  if (row.revokedAt) return { error: "This review link has been turned off." } as const;
  if (row.expiresAt && row.expiresAt < new Date()) return { error: "This review link has expired." } as const;
  return { link: row } as const;
}

/** The course a review link shows (link lookups leave it out: comments and sign-in don't need it). */
export async function linkCourse(linkId: string): Promise<Course> {
  return (await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId }, select: { snapshot: true } })).snapshot as unknown as Course;
}

/* --------------------------------------------------------- reviewer session */

export interface Reviewer {
  name: string;
  email?: string;
  link: string;
  /** Identifies this reviewer's session on the link (their "review complete" state). */
  session: string;
  /** The review request they came from (an emailed invite), if any. */
  invite?: string;
}
const COOKIE = "cf_review";

export async function startReview(token: string, input: { name: string; email?: string; password?: string; invite?: string }) {
  const r = await linkByToken(token);
  if ("error" in r) throw new Error(r.error);
  if (r.link.passwordHash && !(await verifyPassword(input.password ?? "", r.link.passwordHash))) throw new Error("That password isn't right.");
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Enter your name so the team knows who commented.");
  // An emailed invite identifies the person: their comments count towards it, and they can say they're done.
  const { requestByInvite, markOpened } = await import("./review-requests");
  const request = await requestByInvite(r.link.id, input.invite);
  const email = request?.email ?? (input.email?.trim().slice(0, 200) || undefined);
  if (request) await markOpened(request.id);
  const jwt = await new SignJWT({ name, email, link: r.link.id, sid: randomBytes(12).toString("base64url"), ...(request && { invite: request.id }) }).setProtectedHeader({ alg: "HS256" }).setAudience("review").setIssuedAt().setExpirationTime("30d").sign(new TextEncoder().encode(sessionSecret()));
  (await cookies()).set(COOKIE, jwt, { httpOnly: true, sameSite: "lax", secure: PUBLIC_URL.startsWith("https"), path: "/", maxAge: 30 * 86_400 });
}

export async function currentReviewer(linkId: string): Promise<Reviewer | null> {
  const jwt = (await cookies()).get(COOKIE)?.value;
  if (!jwt) return null;
  try {
    const { payload } = await jwtVerify(jwt, new TextEncoder().encode(sessionSecret()), { audience: "review" });
    if (payload.link !== linkId) return null;
    // Cookies from before sessions had an id: their name and start time stand in for one.
    const session = typeof payload.sid === "string" ? payload.sid : createHash("sha256").update(`${payload.name}:${payload.iat}`).digest("base64url").slice(0, 16);
    return { name: String(payload.name), email: payload.email ? String(payload.email) : undefined, link: linkId, session, ...(typeof payload.invite === "string" && { invite: payload.invite }) };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ comments */

/** Comments for a course (studio) or one review link (reviewers), threads with replies. */
export async function listComments(where: { courseId: string; linkId?: string; status?: "OPEN" | "RESOLVED" }) {
  const rows = await prisma.comment.findMany({
    where: { courseId: where.courseId, parentId: null, ...(where.linkId && { reviewLinkId: where.linkId }), ...(where.status && { status: where.status }) },
    orderBy: { createdAt: "asc" },
    include: { replies: { orderBy: { createdAt: "asc" } }, reviewLink: { select: { title: true } } },
  });
  const shape = (c: (typeof rows)[number] | (typeof rows)[number]["replies"][number]) => ({
    id: c.id,
    authorName: c.authorName,
    fromStudio: !!c.userId,
    body: c.body,
    createdAt: c.createdAt.toISOString(),
    version: c.reviewVersion,
  });
  return rows.map((c) => ({
    ...shape(c),
    lessonId: c.lessonId,
    blockId: c.blockId,
    context: c.context,
    status: c.status,
    link: c.reviewLink?.title,
    replies: c.replies.map(shape),
    ...(c.suggestion && { suggestion: c.suggestion as unknown as TextSuggestion, appliedAt: c.appliedAt?.toISOString() ?? null }),
  }));
}

const g = globalThis as typeof globalThis & { __cfCommentRate?: Map<string, number[]> };
const recent: Map<string, number[]> = (g.__cfCommentRate ??= new Map());
/** A reviewer can post at most 30 comments per 10 minutes per link. */
function rateLimit(key: string) {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 600_000);
  if (hits.length >= 30) throw new Error("You're commenting very quickly. Wait a few minutes and try again.");
  hits.push(now);
  recent.set(key, hits);
}

/** What a block says, for the comment's context line. */
function blockContext(course: Course, blockId?: string | null): string | undefined {
  for (const l of course.lessons)
    for (const b of l.blocks)
      if (b.id === blockId) {
        const c = b.content as Record<string, unknown>;
        const t = String(c.heading ?? c.title ?? c.question ?? c.text ?? c.body ?? c.caption ?? c.label ?? b.type).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        return `${b.type}: ${t.slice(0, 120)}`;
      }
  return undefined;
}

export async function addComment(input: {
  courseId: string;
  linkId?: string;
  lessonId?: string;
  blockId?: string;
  parentId?: string;
  body: string;
  author: { name: string; email?: string; userId?: string };
  snapshot?: Course;
  /** The review version the reviewer was looking at. */
  version?: number;
  /** Suggested wording for one of the block's texts: the unit and the reviewer's edit (lines, see lib/text-suggestions). */
  suggest?: { unit: string; text: string };
}) {
  let suggestion: TextSuggestion | undefined;
  if (input.suggest) {
    if (!input.blockId || !input.snapshot || input.parentId) throw new Error("Suggest an edit from a block's comment.");
    const t = blockTexts(input.snapshot, input.blockId).find((x) => x.unit === input.suggest!.unit);
    if (!t) throw new Error("That text isn't in this block.");
    if (t.editable === null) throw new Error("That text has formatting, so it can't be edited here. Describe the change in a comment instead.");
    const to = applyEditable(t, input.suggest.text.slice(0, 8000));
    if (to === t.text) throw new Error("The suggested text is the same as the current text.");
    suggestion = { unit: t.unit, from: t.text, to };
  }
  const body = (input.body.trim() || (suggestion ? suggestionSummary(suggestion) : "")).slice(0, 4000);
  if (!body) throw new Error("Write a comment first.");
  if (!input.author.userId) {
    if (input.linkId && (await prisma.reviewLink.findUnique({ where: { id: input.linkId }, select: { commentsOff: true } }))?.commentsOff) throw new Error("Comments are turned off for this review.");
    rateLimit(`${input.linkId}:${input.author.name}`);
  }
  if (input.parentId) {
    const parent = await prisma.comment.findUnique({ where: { id: input.parentId } });
    if (!parent || parent.courseId !== input.courseId || (input.linkId && parent.reviewLinkId !== input.linkId)) throw new Error("That conversation isn't available.");
  }
  const row = await prisma.comment.create({
    data: {
      courseId: input.courseId,
      reviewLinkId: input.linkId,
      lessonId: input.lessonId,
      blockId: input.blockId,
      parentId: input.parentId,
      reviewVersion: input.version,
      context: input.snapshot ? blockContext(input.snapshot, input.blockId) : undefined,
      body,
      ...(suggestion && { suggestion: suggestion as object }),
      authorName: input.author.name.slice(0, 80),
      authorEmail: input.author.email,
      userId: input.author.userId,
    },
  });
  // A reply re-opens a resolved thread.
  if (input.parentId) await prisma.comment.update({ where: { id: input.parentId }, data: { status: "OPEN", resolvedAt: null } });
  await notifyComment(input, body).catch((e) => console.error("[notify] comment:", e instanceof Error ? e.message : e));
  return row.id;
}

export async function setCommentStatus(user: SessionUser, commentId: string, status: "OPEN" | "RESOLVED") {
  if (user.role === "VIEWER") throw new Error("Viewers can't resolve comments.");
  const c = await prisma.comment.findUniqueOrThrow({ where: { id: commentId } });
  await requireCourse(user, c.courseId, "edit");
  await prisma.comment.update({ where: { id: c.parentId ?? c.id }, data: { status, resolvedAt: status === "RESOLVED" ? new Date() : null } });
}

/**
 * Apply a reviewer's suggested text with a click. On a translation, it goes in like an XLIFF import (the
 * translation is rebuilt from the original plus its translated text); on any other course, the text is
 * replaced in the live course. If the text changed since the suggestion, `force` is needed.
 */
export async function applySuggestion(user: SessionUser, commentId: string, opts: { force?: boolean } = {}) {
  if (user.role === "VIEWER") throw new Error("Viewers can't apply suggestions.");
  const c = await prisma.comment.findUnique({ where: { id: commentId } });
  if (!c?.suggestion) throw new Error("That comment has no suggested text.");
  await requireCourse(user, c.courseId, "edit");
  if (c.appliedAt) throw new Error("That suggestion was already applied.");
  const s = c.suggestion as unknown as TextSuggestion;
  const row = await prisma.course.findUniqueOrThrow({ where: { id: c.courseId }, select: { sourceId: true, locale: true, title: true } });
  let current: string | undefined;
  if (row.sourceId) {
    const { translationUnits } = await import("./translations");
    const r = await translationUnits(user, row.sourceId, row.locale || "");
    current = r.targets.get(s.unit) ?? r.units.find((u) => u.id === s.unit)?.text;
  } else current = extractText((await readLiveCourse(c.courseId, user)) ?? (() => { throw new Error("That course is empty."); })(), { labels: false }).find((u) => u.id === s.unit)?.text;
  if (current === undefined) throw new Error("That text is no longer in the course (its block was removed).");
  if (current === s.to) {
    // Someone already made the same change.
  } else if (current !== s.from && !opts.force) throw new Error("The text changed since the reviewer suggested this. Check the block, then apply anyway or resolve the comment.");
  else if (row.sourceId) {
    const { applyTranslation } = await import("./translations");
    await applyTranslation(user, row.sourceId, row.locale || "", new Map([[s.unit, s.to]]));
  } else {
    // Only the suggested field changes (never the whole document: that would drop edits others are making).
    await withLiveDoc(
      c.courseId,
      user,
      "system:suggestion",
      (d) => {
        const before = readCourse(d);
        const after = applyText(before, new Map([[s.unit, s.to]]));
        const blocks = (x: Course) => x.lessons.flatMap((l) => l.blocks);
        const changed = blocks(after).flatMap((b, i) => changedStrings(blocks(before)[i], b).map((f) => ({ id: b.id, ...f })));
        if (!changed.length) throw new Error("That text is no longer in the course (its block was removed).");
        for (const f of changed) setBlockField(d, f.id, f.path, f.value);
      },
      { write: true },
    );
  }
  await prisma.comment.update({ where: { id: c.id }, data: { appliedAt: new Date(), status: "RESOLVED", resolvedAt: new Date() } });
  await prisma.comment.create({ data: { courseId: c.courseId, parentId: c.id, body: "Applied the suggested text.", authorName: user.name.slice(0, 80), userId: user.id } });
  await audit(user, "course.suggestion-applied", { type: "course", id: c.courseId, label: row.title }, { comment: c.id, unit: s.unit });
  return { unit: s.unit, text: s.to };
}

/** Tell the course's owner, and members earlier in the conversation, about a new comment (not the person who wrote it). */
async function notifyComment(input: { courseId: string; parentId?: string; author: { name: string; userId?: string } }, body: string) {
  const course = await prisma.course.findUnique({ where: { id: input.courseId }, select: { title: true, ownerId: true } });
  if (!course) return;
  const thread = input.parentId ? await prisma.comment.findMany({ where: { OR: [{ id: input.parentId }, { parentId: input.parentId }], userId: { not: null } }, select: { userId: true } }) : [];
  const to = [course.ownerId, ...thread.map((c) => c.userId!)].filter((id) => id !== input.author.userId);
  const { notify } = await import("./notify");
  await notify(to, {
    kind: "review-comment",
    title: `${input.author.name} ${input.parentId ? "replied" : "commented"} on “${course.title}”`,
    body: body.length > 280 ? `${body.slice(0, 277)}…` : body,
    href: `/courses/${input.courseId}?comments=1`,
  });
}

/* -------------------------------------------------------------------- export */

const csvCell = (v: unknown) => {
  const t = String(v ?? "");
  // Neutralize spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Every comment and reply on a course as CSV (Rise's "Export comments"), one row each, threads kept together. */
export async function commentsCsv(courseId: string, course: Course, status?: "OPEN" | "RESOLVED") {
  const threads = await listComments({ courseId, ...(status && { status }) });
  const lesson = (id?: string | null) => course.lessons.find((l) => l.id === id)?.title ?? "";
  const rows = [["Thread", "Type", "Status", "Lesson", "Block", "Author", "From", "Review link", "Version", "Date", "Comment"]];
  threads.forEach((t, i) => {
    type Entry = { authorName: string; fromStudio: boolean; createdAt: string; body: string; version: number | null };
    const row = (type: string, e: Entry) => [String(i + 1), type, t.status, lesson(t.lessonId), t.context ?? "", e.authorName, e.fromStudio ? "Team" : "Reviewer", t.link ?? "", e.version ? String(e.version) : "", e.createdAt, e.body];
    const summary = t.suggestion ? suggestionSummary(t.suggestion) : "";
    rows.push(row("Comment", { ...t, body: summary && !t.body.includes(summary) ? `${t.body}\n${summary}${t.appliedAt ? " (applied)" : ""}` : t.body }));
    for (const r of t.replies) rows.push(row("Reply", r));
  });
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------ review complete */

/** Whether this reviewer has said they're done with the link's current version. */
export async function reviewDone(reviewer: Reviewer, version: number) {
  const row = await prisma.reviewCompletion.findUnique({ where: { reviewLinkId_session: { reviewLinkId: reviewer.link, session: reviewer.session } }, select: { doneAt: true, version: true } });
  return !!row?.doneAt && row.version === version;
}

/**
 * A reviewer says they've finished reviewing (or takes it back). The course owner and whoever made
 * the link are notified when a review is completed; an emailed invite is marked done as well.
 */
export async function completeReview(reviewer: Reviewer, done: boolean) {
  const link = await prisma.reviewLink.findUniqueOrThrow({ where: { id: reviewer.link }, include: { course: { select: { id: true, title: true, ownerId: true } } } });
  const at = done ? new Date() : null;
  const key = { reviewLinkId_session: { reviewLinkId: link.id, session: reviewer.session } };
  const before = await prisma.reviewCompletion.findUnique({ where: key, select: { doneAt: true, version: true } });
  await prisma.reviewCompletion.upsert({
    where: key,
    create: { reviewLinkId: link.id, session: reviewer.session, name: reviewer.name, email: reviewer.email, version: link.version, doneAt: at },
    update: { name: reviewer.name, email: reviewer.email, version: link.version, doneAt: at },
  });
  if (reviewer.invite) {
    const { markDone } = await import("./review-requests");
    const request = await prisma.reviewRequest.findUnique({ where: { id: reviewer.invite }, select: { reviewLinkId: true } });
    // markDone notifies on its own for invites.
    if (request?.reviewLinkId === link.id) return void (await markDone(reviewer.invite, done));
  }
  // Tell people once per version: undoing and redoing doesn't notify again.
  if (!done || (before?.doneAt && before.version === link.version)) return;
  const comments = await prisma.comment.count({ where: { reviewLinkId: link.id, authorName: reviewer.name, userId: null } });
  const c = link.course;
  const { notify } = await import("./notify");
  await notify([c.ownerId, link.createdById], {
    kind: "review-progress",
    title: `${reviewer.name} finished reviewing “${c.title}”`,
    body: `On ${link.title}${link.version > 1 ? ` (version ${link.version})` : ""}. ${comments === 0 ? "No comments." : comments === 1 ? "1 comment." : `${comments} comments.`}`,
    href: `/courses/${c.id}?comments=1`,
  }).catch((e) => console.error("[notify] review complete:", e instanceof Error ? e.message : e));
}
