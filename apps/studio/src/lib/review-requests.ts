import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SessionUser } from "./auth";
import { requireCourse } from "./access";
import { audit } from "./audit";
import { prisma } from "./db";
import { activeOrgId } from "./org-context";
import { emailConfigured, mailer } from "./notify";
import { decrypt, encrypt, reviewUrl } from "./reviews";

/**
 * Review requests (Review 360's "Request review"): invite people to a review link by email, with a message
 * and an optional due date. Each person gets their own invite link (the review link plus ?invite=…), so
 * the team can see who has opened it, how many comments they've left, and who has said they're done.
 * Reviewers are reminded the day before the due date, and the course owner hears once if it passes.
 */

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export type RequestStatus = "invited" | "opened" | "done" | "overdue";

/** Split "a@x.com, b@y.com\nc@z.com" into unique, valid addresses (and the ones that aren't). */
export function parseEmails(input: string | string[]) {
  const all = (Array.isArray(input) ? input : input.split(/[\s,;]+/)).map((e) => e.trim().toLowerCase()).filter(Boolean);
  const valid = [...new Set(all.filter((e) => EMAIL.test(e) && e.length <= 200))];
  return { valid, invalid: all.filter((e) => !EMAIL.test(e) || e.length > 200) };
}

/** "2026-12-20" → the end of that day (UTC), when the review is due. */
export function dueFromDate(date?: string | null) {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) throw new Error("Choose a due date (YYYY-MM-DD).");
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59));
  if (Number.isNaN(d.getTime())) throw new Error("Choose a valid due date.");
  if (d.getTime() < Date.now() - 86_400_000) throw new Error("The due date is in the past.");
  return d;
}

const inviteUrl = (linkToken: string, inviteToken: string) => `${reviewUrl(linkToken)}?invite=${inviteToken}`;
const dueText = (d: Date) => d.toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });

async function mailInvite(kind: "invite" | "reminder", to: string, v: { from: string; courseTitle: string; linkTitle: string; url: string; message?: string | null; dueAt?: Date | null; password: boolean; org: string }) {
  const subject = kind === "invite" ? `${v.from} asked you to review “${v.courseTitle}”` : `Reminder: your review of “${v.courseTitle}” is due ${v.dueAt ? dueText(v.dueAt) : "soon"}`;
  const lines = [
    kind === "invite" ? `${v.from} would like your feedback on “${v.courseTitle}”.` : `${v.from} is waiting for your feedback on “${v.courseTitle}”.`,
    v.dueAt ? `Please review it by ${dueText(v.dueAt)}.` : "",
    v.password ? "The link has a password: ask the person who sent it." : "",
  ].filter(Boolean);
  await mailer().sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject,
    text: `${lines.join("\n")}${v.message ? `\n\n${v.message}` : ""}\n\nOpen the review: ${v.url}\nNo account needed: enter your name, then click the comment pin on any part of the course.\n\n— ${v.org} (Carmia)`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#1c1d22;max-width:560px">
<p style="font-size:17px;font-weight:600;margin:0 0 8px">${esc(subject)}</p>
${lines.map((l) => `<p style="margin:0 0 8px">${esc(l)}</p>`).join("")}
${v.message ? `<blockquote style="margin:12px 0 16px;padding:8px 12px;border-left:3px solid #c9ccd6;white-space:pre-wrap">${esc(v.message)}</blockquote>` : ""}
<p style="margin:16px 0 8px"><a href="${esc(v.url)}" style="display:inline-block;background:#1f4fd8;color:#fff;text-decoration:none;padding:9px 16px;border-radius:8px;font-weight:600">Open the review</a></p>
<p style="font-size:12.5px;color:#5c5f6a;margin:0">No account needed: enter your name, then click the comment pin on any part of the course. · ${esc(v.org)}</p></div>`,
  });
}

async function linkForEdit(user: SessionUser, linkId: string) {
  if (user.role === "VIEWER") throw new Error("Viewers can't request reviews.");
  const link = await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId }, include: { course: { select: { title: true } } } });
  await requireCourse(user, link.courseId, "edit");
  if (link.revokedAt) throw new Error("This review link is turned off.");
  return link;
}

/**
 * Invite people to review. Emails each invite when the server can send email; either way returns each
 * person's invite link, so it can be shared another way. Asking someone again replaces their invite.
 */
export async function requestReview(user: SessionUser, linkId: string, input: { emails: string | string[]; message?: string; due?: string | null }) {
  const link = await linkForEdit(user, linkId);
  const { valid, invalid } = parseEmails(input.emails);
  if (invalid.length) throw new Error(`${invalid.length === 1 ? "This isn't an email address" : "These aren't email addresses"}: ${invalid.slice(0, 5).join(", ")}`);
  if (!valid.length) throw new Error("Add at least one email address.");
  if (valid.length > 50) throw new Error("Invite at most 50 people at once.");
  const message = input.message?.trim().slice(0, 2000) || null;
  const dueAt = dueFromDate(input.due);
  const org = (await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { name: true } }))?.name ?? "Carmia";
  const linkToken = decrypt(link.tokenEnc);
  const canEmail = emailConfigured().ok;
  const out: { email: string; url: string; emailed: boolean; error?: string }[] = [];
  for (const email of valid) {
    const token = randomBytes(18).toString("base64url");
    await prisma.reviewRequest.deleteMany({ where: { reviewLinkId: linkId, email } });
    const row = await prisma.reviewRequest.create({ data: { reviewLinkId: linkId, email, message, dueAt, tokenHash: sha(token), tokenEnc: encrypt(token), createdById: user.id } });
    const url = inviteUrl(linkToken, token);
    let emailed = false;
    let error: string | undefined;
    if (canEmail) {
      try {
        await mailInvite("invite", email, { from: user.name, courseTitle: link.course.title, linkTitle: link.title, url, message, dueAt, password: !!link.passwordHash, org });
        await prisma.reviewRequest.update({ where: { id: row.id }, data: { emailedAt: new Date() } });
        emailed = true;
      } catch (e) {
        error = e instanceof Error ? e.message : "The email couldn't be sent.";
        console.error(`[review-request] email to ${email} failed:`, error);
      }
    }
    out.push({ email, url, emailed, ...(error && { error }) });
  }
  await audit(user, "review-link.requested", { type: "review-link", id: linkId, label: link.title }, { people: valid.length, due: dueAt?.toISOString() ?? null });
  return { emailConfigured: canEmail, invites: out };
}

/** The people asked to review a link, with where each has got to. */
export async function listReviewRequests(linkId: string) {
  const rows = await prisma.reviewRequest.findMany({ where: { reviewLinkId: linkId }, orderBy: { createdAt: "asc" } });
  if (!rows.length) return [];
  const link = await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId }, select: { tokenEnc: true } });
  const counts = await prisma.comment.groupBy({ by: ["authorEmail"], where: { reviewLinkId: linkId, authorEmail: { in: rows.map((r) => r.email) } }, _count: true });
  const now = Date.now();
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    message: r.message,
    dueAt: r.dueAt,
    emailedAt: r.emailedAt,
    openedAt: r.openedAt,
    doneAt: r.doneAt,
    comments: counts.find((c) => c.authorEmail === r.email)?._count ?? 0,
    status: (r.doneAt ? "done" : r.dueAt && r.dueAt.getTime() < now ? "overdue" : r.openedAt ? "opened" : "invited") as RequestStatus,
    url: inviteUrl(decrypt(link.tokenEnc), decrypt(r.tokenEnc)),
  }));
}

/** Withdraw an invite: its link stops identifying the person (the review link itself still works). */
export async function cancelReviewRequest(user: SessionUser, requestId: string) {
  if (user.role === "VIEWER") throw new Error("Viewers can't change review requests.");
  const r = await prisma.reviewRequest.findUniqueOrThrow({ where: { id: requestId }, include: { reviewLink: { select: { courseId: true } } } });
  await requireCourse(user, r.reviewLink.courseId, "edit");
  await prisma.reviewRequest.delete({ where: { id: requestId } });
}

/** The request behind an invite token on this link, if it's real. */
export async function requestByInvite(linkId: string, invite?: string | null) {
  if (!invite || invite.length > 64) return null;
  const r = await prisma.reviewRequest.findUnique({ where: { tokenHash: sha(invite) } });
  return r && r.reviewLinkId === linkId ? r : null;
}

/** The reviewer opened their invite (first time only). */
export async function markOpened(requestId: string) {
  await prisma.reviewRequest.updateMany({ where: { id: requestId, openedAt: null }, data: { openedAt: new Date() } });
}

/** The reviewer says they're done (Review 360's "I'm done"): the person who asked hears about it. */
export async function markDone(requestId: string, done: boolean) {
  const r = await prisma.reviewRequest.update({ where: { id: requestId }, data: { doneAt: done ? new Date() : null }, include: { reviewLink: { include: { course: { select: { id: true, title: true, ownerId: true } } } } } });
  if (!done) return;
  const { notify } = await import("./notify");
  const c = r.reviewLink.course;
  await notify([r.createdById, c.ownerId], { kind: "review-progress", title: `${r.email} finished reviewing “${c.title}”`, body: `On ${r.reviewLink.title}.`, href: `/courses/${c.id}?comments=1` }).catch((e) => console.error("[notify] review done:", e instanceof Error ? e.message : e));
}

/**
 * Scheduler: remind people who haven't finished, the day before their due date (once), and tell the
 * person who asked, once, when a due date passes with people still to finish.
 */
export async function reviewRequestTick(now = new Date()) {
  const soon = new Date(now.getTime() + 24 * 3_600_000);
  const due = await prisma.reviewRequest.findMany({
    where: { doneAt: null, remindedAt: null, dueAt: { lte: soon, gt: now }, emailedAt: { not: null }, reviewLink: { revokedAt: null } },
    include: { reviewLink: { include: { course: { select: { title: true } } } } },
    take: 100,
  });
  if (due.length && emailConfigured().ok) {
    const org = (await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { name: true } }))?.name ?? "Carmia";
    for (const r of due) {
      const claimed = await prisma.reviewRequest.updateMany({ where: { id: r.id, remindedAt: null }, data: { remindedAt: now } });
      if (claimed.count !== 1) continue;
      const by = await prisma.user.findUnique({ where: { id: r.createdById }, select: { name: true } });
      await mailInvite("reminder", r.email, { from: by?.name ?? "The course team", courseTitle: r.reviewLink.course.title, linkTitle: r.reviewLink.title, url: inviteUrl(decrypt(r.reviewLink.tokenEnc), decrypt(r.tokenEnc)), message: null, dueAt: r.dueAt, password: !!r.reviewLink.passwordHash, org }).catch((e) =>
        console.error(`[review-request] reminder to ${r.email} failed:`, e instanceof Error ? e.message : e),
      );
    }
  }
  // Overdue: one notice per link and person who asked, listing who hasn't finished.
  const late = await prisma.reviewRequest.findMany({ where: { doneAt: null, overdueNotifiedAt: null, dueAt: { lte: now }, reviewLink: { revokedAt: null } }, include: { reviewLink: { include: { course: { select: { id: true, title: true } } } } }, take: 200 });
  const groups = new Map<string, typeof late>();
  for (const r of late) groups.set(`${r.reviewLinkId}:${r.createdById}`, [...(groups.get(`${r.reviewLinkId}:${r.createdById}`) ?? []), r]);
  for (const rows of groups.values()) {
    const claimed = await prisma.reviewRequest.updateMany({ where: { id: { in: rows.map((r) => r.id) }, overdueNotifiedAt: null }, data: { overdueNotifiedAt: now } });
    if (!claimed.count) continue;
    const c = rows[0]!.reviewLink.course;
    const { notify } = await import("./notify");
    await notify([rows[0]!.createdById], {
      kind: "review-progress",
      title: `The review of “${c.title}” is past its due date`,
      body: `Still to finish: ${rows.map((r) => r.email).join(", ")}.`,
      href: `/courses/${c.id}?share=1`,
    }).catch((e) => console.error("[notify] review overdue:", e instanceof Error ? e.message : e));
  }
  return { reminded: due.length, overdue: late.length };
}
