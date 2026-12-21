import "server-only";
import type { Course } from "@carmia/schema";
import { createHash, randomBytes } from "node:crypto";
import { requireCourse } from "./access";
import { hashPassword, type SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { liveCourseUrl, liveEventsUrl, liveStats, packageEditions, type LiveStats } from "./live-packages";
import type { LanguageSelection } from "./multilang";
import { readLiveCourse } from "./live-docs";
import { decrypt, encrypt } from "./reviews";
import { passCookieName, passOk, unlock } from "./share-pass";
import { PUBLIC_URL } from "./public-url";

/*
 * Share links (Rise's Quick Share): a public web link to the published course, built on live packages
 * (standard "web"), so "Publish update", turning it off, progress and survey results work the same way.
 * Optionally a guestbook asks learners for their name (and email) first: then results show who did what.
 * Guest names and emails are personal data: they're only shown to owners and the link's creator, and
 * they're deleted with the link.
 */

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const shareUrl = (token: string) => `${PUBLIC_URL}/s/${token}`;
export const GUESTBOOK = ["off", "name", "email"] as const;
export type Guestbook = (typeof GUESTBOOK)[number];
const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;

function assertEditor(user: SessionUser) {
  if (user.role === "VIEWER") throw new Error("Viewers can't manage share links.");
}

/** password: a string sets or changes it; null or "" removes it; undefined leaves it alone. */
export type ShareOptions = { title?: string; guestbook?: Guestbook; expectedAudience?: number | null; expiresAt?: Date | string | null; password?: string | null };

async function cleanOptions(o: ShareOptions) {
  const out: { title?: string; guestbook?: Guestbook; expectedAudience?: number | null; expiresAt?: Date | null; passwordHash?: string | null } = {};
  if (o.password !== undefined) {
    const pw = o.password ?? "";
    if (pw && (pw.length < 8 || pw.length > 200)) throw new Error("A link password is 8 to 200 characters.");
    out.passwordHash = pw ? await hashPassword(pw) : null;
  }
  if (o.title !== undefined) out.title = o.title.trim().slice(0, 120) || undefined;
  if (o.guestbook !== undefined) {
    if (!GUESTBOOK.includes(o.guestbook)) throw new Error("The guestbook is off, name, or email.");
    out.guestbook = o.guestbook;
  }
  if (o.expectedAudience !== undefined) {
    if (o.expectedAudience !== null && (!Number.isInteger(o.expectedAudience) || o.expectedAudience < 1 || o.expectedAudience > 1_000_000)) throw new Error("The expected audience is a whole number from 1.");
    out.expectedAudience = o.expectedAudience;
  }
  if (o.expiresAt !== undefined) {
    const d = o.expiresAt === null || o.expiresAt === "" ? null : new Date(o.expiresAt);
    if (d && Number.isNaN(+d)) throw new Error("That expiry date isn't valid.");
    out.expiresAt = d;
  }
  return out;
}

const statusOf = (r: { revokedAt: Date | null; expiresAt: Date | null }) => (r.revokedAt ? "off" : r.expiresAt && r.expiresAt < new Date() ? "expired" : "live");

export type ShareLinkRow = {
  id: string;
  title: string;
  url: string;
  status: "live" | "off" | "expired";
  version: number;
  publishedAt: Date;
  guestbook: Guestbook;
  expectedAudience: number | null;
  expiresAt: Date | null;
  views: number;
  lastViewAt: Date | null;
  notifyUpdates: boolean;
  resetOnUpdate: boolean;
  /** Learners enter a password first. */
  hasPassword: boolean;
  /** Translations published with the course (learners choose at launch); empty: the course's own language only. */
  languages: string[];
  stats: LiveStats | null;
  createdAt: Date;
};

export async function listShareLinks(courseId: string): Promise<ShareLinkRow[]> {
  const rows = await prisma.livePackage.findMany({ where: { courseId, standard: "web" }, orderBy: { createdAt: "desc" } });
  const stats = await liveStats(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    url: shareUrl(decrypt(r.tokenEnc)),
    status: statusOf(r),
    version: r.version,
    publishedAt: r.publishedAt,
    guestbook: (GUESTBOOK as readonly string[]).includes(r.guestbook) ? (r.guestbook as Guestbook) : "off",
    expectedAudience: r.expectedAudience,
    expiresAt: r.expiresAt,
    views: r.launches,
    lastViewAt: r.lastLaunchAt,
    notifyUpdates: r.notifyUpdates,
    resetOnUpdate: r.resetOnUpdate,
    hasPassword: !!r.passwordHash,
    languages: r.languages,
    stats: stats.get(r.id) ?? null,
    createdAt: r.createdAt,
  }));
}

async function shareRow(user: SessionUser, id: string, need: "view" | "edit") {
  const row = await prisma.livePackage.findUnique({ where: { id } });
  // LTI links share the results page (learners named by their LMS).
  if (!row || (row.standard !== "web" && row.standard !== "lti")) throw new Error("That share link doesn't exist.");
  await requireCourse(user, row.courseId, need);
  return row;
}

/** `languages`: translations to publish with the course (multi-language share link): "all" or language tags. */
export async function createShareLink(user: SessionUser, courseId: string, opts: ShareOptions & { languages?: LanguageSelection } = {}) {
  assertEditor(user);
  await requireCourse(user, courseId, "edit");
  await (await import("./image-review")).assertNoPendingImages(courseId);
  const o = await cleanOptions(opts);
  const course = await readLiveCourse(courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const ml = await packageEditions(user, course, opts.languages);
  const token = randomBytes(18).toString("base64url");
  const row = await prisma.livePackage.create({
    data: {
      courseId,
      standard: "web",
      languages: ml.languages,
      editions: (ml.editions as object[] | null) ?? undefined,
      title: o.title ?? `${course.title} (share link)`.slice(0, 120),
      tokenHash: sha(token),
      tokenEnc: encrypt(token),
      snapshot: course as object,
      guestbook: o.guestbook ?? "off",
      expectedAudience: o.expectedAudience ?? null,
      expiresAt: o.expiresAt ?? null,
      passwordHash: o.passwordHash ?? null,
      createdById: user.id,
    },
  });
  await audit(user, "share-link.created", { type: "course", id: courseId, label: course.title }, { title: row.title, guestbook: row.guestbook, password: !!row.passwordHash, ...(ml.languages.length && { languages: ml.languages }) });
  return { id: row.id, title: row.title, url: shareUrl(token), languages: ml.languages };
}

export async function updateShareLink(user: SessionUser, id: string, opts: ShareOptions) {
  assertEditor(user);
  const row = await shareRow(user, id, "edit");
  const o = await cleanOptions(opts);
  await prisma.livePackage.update({ where: { id }, data: o });
  if (o.passwordHash !== undefined) await audit(user, o.passwordHash ? "share-link.password-set" : "share-link.password-removed", { type: "course", id: row.courseId, label: row.title });
}

/** Delete a share link and everything it collected (progress, guest names and emails, survey answers). */
export async function deleteShareLink(user: SessionUser, id: string) {
  assertEditor(user);
  const row = await shareRow(user, id, "edit");
  await prisma.livePackage.delete({ where: { id } });
  await audit(user, "share-link.deleted", { type: "course", id: row.courseId, label: row.title });
}

/** Whether this person may see guest emails: owners and whoever made the link. */
const seesEmails = (user: SessionUser, row: { createdById: string }) => user.role === "OWNER" || user.id === row.createdById;

export type ShareResults = Awaited<ReturnType<typeof shareResults>>;

export async function shareResults(user: SessionUser, id: string) {
  const row = await shareRow(user, id, "view");
  const sessions = await prisma.liveSession.findMany({ where: { livePackageId: id }, orderBy: { startedAt: "desc" }, take: 5000 });
  const stats = (await liveStats([id])).get(id) ?? null;
  const finished = stats ? stats.completed + stats.passed + stats.failed : 0;
  const emails = seesEmails(user, row);
  return {
    id,
    courseId: row.courseId,
    title: row.title,
    url: row.standard === "lti" ? "LMS link (LTI 1.3)" : shareUrl(decrypt(row.tokenEnc)),
    status: statusOf(row),
    lti: row.standard === "lti",
    // LTI learners are named by their LMS (name and email), like a guestbook asking for both.
    guestbook: (row.standard === "lti" ? "email" : row.guestbook) as Guestbook,
    expectedAudience: row.expectedAudience,
    views: row.launches,
    learners: sessions.length,
    finished,
    passed: stats?.passed ?? 0,
    failed: stats?.failed ?? 0,
    avgScore: stats?.avgScore ?? null,
    avgProgress: stats?.avgProgress ?? null,
    /** Finished against the expected audience when there is one, else against everyone who started. */
    completionRate: row.expectedAudience ? Math.min(1, finished / row.expectedAudience) : sessions.length ? finished / sessions.length : null,
    showsEmails: emails,
    rows: sessions.map((s) => ({
      name: s.guestName,
      email: emails ? s.guestEmail : null,
      status: s.status,
      progress: s.progress,
      score: s.score,
      version: s.version,
      startedAt: s.startedAt,
      lastActiveAt: s.updatedAt,
      finishedAt: s.finishedAt,
    })),
  };
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  // Quote everything; neutralize spreadsheet formulas in guest-typed text.
  return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

export function shareCsv(r: ShareResults): string {
  const head = ["Name", ...(r.showsEmails ? ["Email"] : []), "Status", "Progress (%)", "Score", "Version", "Started", "Last active", "Finished"];
  const lines = r.rows.map((x) => [x.name ?? "(anonymous)", ...(r.showsEmails ? [x.email] : []), x.status, Math.round(x.progress * 100), x.score, x.version, x.startedAt, x.lastActiveAt, x.finishedAt].map(csvCell).join(","));
  return [head.map(csvCell).join(","), ...lines].join("\r\n") + "\r\n";
}

/* ------------------------------------------------------------------ the public page */

export type SharePage =
  | { state: "missing" }
  | { state: "off" | "expired"; title: string }
  | { state: "password"; title: string; packageId: string }
  | { state: "guestbook"; title: string; guestbook: Exclude<Guestbook, "off">; packageId: string }
  | { state: "open"; title: string; course: Course; packageId: string; session?: string };

/** What /s/<token> shows. `guest` is the session from the visitor's guestbook cookie, if any. */
export async function sharePage(token: string, guest?: string, cookie?: string | null): Promise<SharePage> {
  if (!/^[\w-]{16,64}$/.test(token)) return { state: "missing" };
  const row = await prisma.livePackage.findUnique({ where: { tokenHash: sha(token) }, include: { course: { select: { deletedAt: true } } } });
  if (!row || row.standard !== "web") return { state: "missing" };
  const title = (row.snapshot as unknown as Course).title;
  if (row.revokedAt || row.course.deletedAt) return { state: "off", title };
  if (row.expiresAt && row.expiresAt < new Date()) return { state: "expired", title };
  if (!passOk(row, cookie)) return { state: "password", title, packageId: row.id };
  const book = row.guestbook as Guestbook;
  if (book === "name" || book === "email") {
    const known = guest && /^[a-f0-9]{32}$/.test(guest) ? await prisma.liveSession.findUnique({ where: { livePackageId_session: { livePackageId: row.id, session: guest } }, select: { session: true } }) : null;
    if (!known) return { state: "guestbook", title, guestbook: book, packageId: row.id };
    return { state: "open", title, course: row.snapshot as unknown as Course, packageId: row.id, session: known.session };
  }
  return { state: "open", title, course: row.snapshot as unknown as Course, packageId: row.id };
}

/** The link's password: returns the cookie to set for it. Throws a message for the learner. */
export async function unlockShareLink(token: string, password: string, ip: string): Promise<{ name: string; value: string; packageId: string }> {
  if (!/^[\w-]{16,64}$/.test(token)) throw new Error("This link isn't available.");
  const row = await prisma.livePackage.findUnique({ where: { tokenHash: sha(token) }, select: { id: true, standard: true, passwordHash: true, revokedAt: true, expiresAt: true } });
  if (!row || row.standard !== "web" || row.revokedAt || (row.expiresAt && row.expiresAt < new Date())) throw new Error("This link isn't available.");
  return { name: passCookieName(row.id), value: await unlock(row, password, ip), packageId: row.id };
}

/** A guestbook entry: returns the learner's session id (kept in a cookie for this link). */
export async function signGuestbook(token: string, rawName: string, rawEmail: string, cookie?: string | null): Promise<{ session: string; packageId: string }> {
  const page = await sharePage(token, undefined, cookie);
  if (page.state !== "guestbook") throw new Error(page.state === "open" ? "This link doesn't have a guestbook." : "This link isn't available.");
  const name = rawName.trim().replace(/\s+/g, " ").slice(0, 80);
  const email = rawEmail.trim().toLowerCase().slice(0, 200);
  if (!name) throw new Error("Enter your name.");
  if (page.guestbook === "email" && !EMAIL.test(email)) throw new Error("Enter a valid email address.");
  if ((await prisma.liveSession.count({ where: { livePackageId: page.packageId, startedAt: { gt: new Date(Date.now() - 60_000) } } })) >= 600) throw new Error("Lots of people are starting right now. Try again in a minute.");
  const session = randomBytes(16).toString("hex");
  await prisma.liveSession.create({ data: { livePackageId: page.packageId, session, guestName: name, guestEmail: page.guestbook === "email" ? email : null } });
  return { session, packageId: page.packageId };
}

/** The share page's HTML: the same loader as a live package, set up for the web (no LMS). */
export function shareHtml(title: string, token: string, session?: string) {
  return loaderHtml(title, token, { standard: "web", activityId: "", live: true, events: liveEventsUrl(token), ...(session && { session }) }, "share link");
}

/** The live loader page: fetches the published course for this token, then the player, with `cfg` as its LMS config. */
export function loaderHtml(title: string, token: string, cfg: object, kind: string) {
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const config = JSON.stringify(cfg).replace(/</g, "\\u003c");
  const src = JSON.stringify(liveCourseUrl(token));
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <meta name="generator" content="Carmia (${esc(kind)})" />
    <title>${esc(title)}</title>
    <script id="cf-lms" type="application/json">${config}</script>
    <style>
      :root { color-scheme: light dark; }
      .cf-live-msg { font: 1rem/1.5 system-ui, sans-serif; max-width: 34rem; margin: 18vh auto 0; padding: 0 1.5rem; }
      .cf-live-msg h1 { font-size: 1.375rem; margin: 0 0 0.5rem; }
      .cf-live-msg button { font: inherit; margin-top: 1rem; padding: 0.5rem 1.1rem; border-radius: 0.5rem; border: 1px solid currentColor; background: transparent; color: inherit; cursor: pointer; }
    </style>
  </head>
  <body>
    <div id="root"><p class="cf-live-msg" role="status">Loading the course…</p></div>
    <script>
      (function () {
        var root = document.getElementById("root");
        function fail(message) {
          var box = document.createElement("div");
          box.className = "cf-live-msg";
          box.setAttribute("role", "alert");
          var h = document.createElement("h1");
          h.textContent = "This course couldn't load";
          var p = document.createElement("p");
          p.textContent = message;
          var b = document.createElement("button");
          b.type = "button";
          b.textContent = "Try again";
          b.onclick = function () { location.reload(); };
          box.appendChild(h); box.appendChild(p); box.appendChild(b);
          root.innerHTML = "";
          root.appendChild(box);
        }
        var offline = "Check your internet connection, then try again.";
        fetch(${src}, { cache: "no-store", credentials: "same-origin" })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw { shown: j && j.error }; return j; }); })
          .then(function (j) {
            var data = document.createElement("script");
            data.id = "cf-course";
            data.type = "application/json";
            data.textContent = JSON.stringify({ course: j.course, themes: j.themes, live: j.live }).replace(/</g, "\\\\u003c");
            document.head.appendChild(data);
            var css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = j.player.css;
            css.onload = css.onerror = function () {
              var js = document.createElement("script");
              js.src = j.player.js;
              js.onerror = function () { fail(offline); };
              document.body.appendChild(js);
            };
            document.head.appendChild(css);
          })
          .catch(function (e) { fail((e && e.shown) || offline); });
      })();
    </script>
  </body>
</html>
`;
}
