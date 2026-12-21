import "server-only";
import { passOk } from "./share-pass";
import { requireCourse } from "./access";
import { courseBackgrounds, prepareThemes } from "@carmia/design";
import type { Course } from "@carmia/schema";
import { zipSync, type Zippable } from "fflate";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { Prisma } from "../generated/prisma/client";
import { mediaUrls, PLAYER_DIR, rewrite } from "./export";
import { activityIri, buildManifest, LMS_STANDARDS, type LmsStandard } from "./lms-export";
import { readLiveCourse } from "./live-docs";
import { languageEditions, publishableLanguages, type LanguageEdition, type LanguageSelection } from "./multilang";
import { decrypt, encrypt } from "./reviews";
import { PUBLIC_URL } from "./public-url";

/*
 * Live packages (Rise calls them connected packages): the LMS gets a tiny
 * package once. At every launch its index.html fetches the published course
 * and the current player from this server and runs them inside the LMS's own
 * frame, so the SCORM API / xAPI launch work exactly as in a full package.
 * Updating the course is "Publish update"; nothing is re-uploaded to the LMS.
 */

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const liveCourseUrl = (token: string) => `${PUBLIC_URL}/api/live/${token}/course`;
export const liveEventsUrl = (token: string) => `${PUBLIC_URL}/api/live/${token}/events`;
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";

function assertEditor(user: SessionUser) {
  if (user.role === "VIEWER") throw new Error("Viewers can't manage live packages.");
}

export async function listLivePackages(courseId: string) {
  // Share links (standard "web") and LMS links ("lti") are live packages too, with their own lists (share-links.ts, lti.ts).
  const rows = await prisma.livePackage.findMany({ where: { courseId, standard: { notIn: ["web", "lti"] } }, orderBy: { createdAt: "desc" } });
  const stats = await liveStats(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    standard: r.standard as LmsStandard,
    version: r.version,
    publishedAt: r.publishedAt,
    revoked: !!r.revokedAt,
    launches: r.launches,
    lastLaunchAt: r.lastLaunchAt,
    notifyUpdates: r.notifyUpdates,
    resetOnUpdate: r.resetOnUpdate,
    /** Translations published with the course (multi-language package); empty: the course's own language only. */
    languages: r.languages,
    stats: stats.get(r.id) ?? null,
  }));
}

/**
 * The language editions for a live package, share link or LMS link (multi-language publishing), and their tags.
 * `select` undefined on a republish: the package's languages so far, leaving out translations deleted since.
 */
export async function packageEditions(user: SessionUser, course: Course, select: LanguageSelection, keep?: readonly string[]): Promise<{ languages: string[]; editions: LanguageEdition[] | null }> {
  if (select === undefined && keep?.length) {
    const still = new Set((await publishableLanguages(course.id)).map((t) => t.locale));
    select = keep.filter((l) => still.has(l));
  }
  const editions = await languageEditions(user, course, select);
  return { languages: editions.map((e) => e.locale), editions: editions.length ? editions : null };
}

export async function createLivePackage(user: SessionUser, courseId: string, standard: LmsStandard, title?: string, languages?: LanguageSelection) {
  assertEditor(user);
  if (!(standard in LMS_STANDARDS)) throw new Error("Choose SCORM 1.2, SCORM 2004, xAPI or cmi5.");
  await requireCourse(user, courseId, "edit");
  await (await import("./image-review")).assertNoPendingImages(courseId);
  const course = await readLiveCourse(courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const ml = await packageEditions(user, course, languages);
  const token = randomBytes(18).toString("base64url");
  const row = await prisma.livePackage.create({
    data: { courseId, standard, title: (title?.trim() || `${course.title} (${LMS_STANDARDS[standard]})`).slice(0, 120), tokenHash: sha(token), tokenEnc: encrypt(token), snapshot: course as object, languages: ml.languages, editions: (ml.editions as object[] | null) ?? undefined, createdById: user.id },
  });
  await audit(user, "live-package.created", { type: "course", id: courseId, label: course.title }, { standard, title: row.title, ...(ml.languages.length && { languages: ml.languages }) });
  return { id: row.id, title: row.title };
}

/**
 * Learners get the course as it is now, from their next launch. Translations published with it are rebuilt
 * from their current text too; `languages` changes which ones (undefined keeps them, [] publishes the original only).
 */
export async function publishLivePackage(user: SessionUser, id: string, languages?: LanguageSelection) {
  assertEditor(user);
  const row = await prisma.livePackage.findUniqueOrThrow({ where: { id } });
  await requireCourse(user, row.courseId, "edit");
  if (row.revokedAt) throw new Error("This live package is turned off.");
  await (await import("./image-review")).assertNoPendingImages(row.courseId);
  const course = await readLiveCourse(row.courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const ml = await packageEditions(user, course, languages, row.languages);
  const updated = await prisma.livePackage.update({ where: { id }, data: { snapshot: course as object, languages: ml.languages, editions: (ml.editions as object[] | null) ?? Prisma.DbNull, version: { increment: 1 }, publishedAt: new Date() } });
  await audit(user, "live-package.published", { type: "live-package", id, label: row.title }, { version: updated.version, ...(ml.languages.length && { languages: ml.languages }) });
  return { version: updated.version, languages: ml.languages };
}

export async function revokeLivePackage(user: SessionUser, id: string) {
  assertEditor(user);
  await requireCourse(user, (await prisma.livePackage.findUniqueOrThrow({ where: { id }, select: { courseId: true } })).courseId, "edit");
  const row = await prisma.livePackage.update({ where: { id }, data: { revokedAt: new Date() } });
  await audit(user, "live-package.revoked", { type: "live-package", id, label: row.title });
}

/** A live package's update options (take effect at each learner's next launch; no new upload needed). */
export async function setLivePackageOptions(user: SessionUser, id: string, opts: { notifyUpdates?: boolean; resetOnUpdate?: boolean }) {
  assertEditor(user);
  await requireCourse(user, (await prisma.livePackage.findUniqueOrThrow({ where: { id }, select: { courseId: true } })).courseId, "edit");
  await prisma.livePackage.update({ where: { id }, data: { ...(typeof opts.notifyUpdates === "boolean" && { notifyUpdates: opts.notifyUpdates }), ...(typeof opts.resetOnUpdate === "boolean" && { resetOnUpdate: opts.resetOnUpdate }) } });
}

/** The player's current files (their names are content hashes, so they change with every player build). */
export async function playerFiles() {
  const html = await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "index.html"), "utf8").catch(() => {
    throw new Error("The export player isn't built. Run: pnpm --filter @carmia/player build:export");
  });
  const js = html.match(/<script[^>]*src="\.\/assets\/([^"]+\.js)"/)?.[1];
  const css = html.match(/<link[^>]*href="\.\/assets\/([^"]+\.css)"/)?.[1];
  if (!js || !css) throw new Error("The export player build looks incomplete.");
  return { js: `${PUBLIC_URL}/api/live/player/${js}`, css: `${PUBLIC_URL}/api/live/player/${css}` };
}

/** What a launch receives: the published course (media as absolute URLs on this server), its themes and the player. */
export async function liveLaunch(token: string, cookie?: string | null): Promise<{ status: number; body: object }> {
  const row = await prisma.livePackage.findUnique({ where: { tokenHash: sha(token) }, include: { course: { select: { deletedAt: true } } } });
  if (!row) return { status: 404, body: { error: "This course link doesn't exist. Ask your training team for help." } };
  // A share link with a password: only browsers that entered it (the /s/ page sets the cookie).
  if (!passOk(row, cookie)) return { status: 401, body: { error: "This link needs its password. Open it again to enter it." } };
  if (row.revokedAt || row.course.deletedAt) return { status: 410, body: { error: "This course has been withdrawn. Ask your training team for help." } };
  if (row.expiresAt && row.expiresAt < new Date()) return { status: 410, body: { error: "This link has expired. Ask whoever shared it for a new one." } };
  const snapshot = row.snapshot as unknown as Course;
  const editions = Array.isArray(row.editions) ? (row.editions as unknown as LanguageEdition[]) : [];
  const map = new Map([...mediaUrls([snapshot, ...editions.map((e) => e.course)])].map((u) => [u, PUBLIC_URL + u]));
  const course = rewrite(snapshot, map);
  // Multi-language: every language, in the original's theme; learners choose at launch.
  const languages = editions.map((e) => ({ locale: e.locale, course: rewrite({ ...e.course, theme: snapshot.theme, tracking: snapshot.tracking }, map) }));
  await prisma.livePackage.update({ where: { id: row.id }, data: { launches: { increment: 1 }, lastLaunchAt: new Date() } });
  // The languages ride inside `live`: packages already in an LMS copy only course, themes and live into the player.
  return { status: 200, body: { version: row.version, live: { version: row.version, notify: row.notifyUpdates, reset: row.resetOnUpdate, ...(languages.length && { languages }) }, course, themes: prepareThemes(course.theme, courseBackgrounds(course)), player: await playerFiles() } };
}

export type LiveStats = {
  /** Launches that sent progress (a launch that closed before the first save isn't here). */
  sessions: number;
  completed: number;
  passed: number;
  failed: number;
  /** Average best score among launches that have one, 0..100. */
  avgScore: number | null;
  /** Average share of lessons done, 0..1. */
  avgProgress: number | null;
};

const STATUSES = ["completed", "passed", "failed", "incomplete"] as const;

/**
 * Progress from a live package's player. The token is public inside the LMS, so this is
 * anonymous, clamped and advisory: it never names a learner and nothing here grades anyone.
 */
export async function recordLiveEvent(token: string, body: unknown, cookie?: string | null): Promise<{ status: number }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const session = typeof b.session === "string" && /^[\w-]{8,64}$/.test(b.session) ? b.session : null;
  const status = STATUSES.find((s) => s === b.status);
  const progress = typeof b.progress === "number" && Number.isFinite(b.progress) ? Math.min(1, Math.max(0, b.progress)) : null;
  const score = typeof b.score === "number" && Number.isFinite(b.score) ? Math.round(Math.min(100, Math.max(0, b.score))) : null;
  if (!session || !status || progress === null) return { status: 400 };
  const row = await prisma.livePackage.findUnique({ where: { tokenHash: sha(token) }, select: { id: true, version: true, revokedAt: true, expiresAt: true, standard: true, passwordHash: true } });
  // LTI packages report through /api/lti/events (a verified launch), never anonymously.
  if (!row || row.standard === "lti" || row.revokedAt || (row.expiresAt && row.expiresAt < new Date())) return { status: 404 };
  if (!passOk(row, cookie)) return { status: 401 };
  const version = typeof b.version === "number" && Number.isInteger(b.version) && b.version > 0 && b.version <= row.version ? b.version : row.version;
  const finished = status !== "incomplete";
  const prev = await prisma.liveSession.findUnique({ where: { livePackageId_session: { livePackageId: row.id, session } } });
  if (!prev && (await prisma.liveSession.count({ where: { livePackageId: row.id, startedAt: { gt: new Date(Date.now() - 60_000) } } })) >= 600) return { status: 429 };
  await prisma.liveSession.upsert({
    where: { livePackageId_session: { livePackageId: row.id, session } },
    create: { livePackageId: row.id, session, status, progress, score, version, finishedAt: finished ? new Date() : null },
    // A launch's result only moves forward: a late, out-of-order message can't un-complete it.
    update: prev && prev.status !== "incomplete" && status === "incomplete" ? {} : { status, progress: Math.max(prev?.progress ?? 0, progress), score: score ?? prev?.score ?? null, version, finishedAt: finished ? (prev?.finishedAt ?? new Date()) : null },
  });
  return { status: 204 };
}

/**
 * A submitted survey block from a live package (public, anonymous: the token is the only credential).
 * One response per launch and block; a resubmission replaces it. Values are capped to the block's limits.
 */
export async function recordSurveyResponse(token: string | { packageId: string; session: string }, body: unknown, cookie?: string | null): Promise<{ status: number }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  // An LTI launch passes its verified session; anonymous live packages send their own random id.
  const session = typeof token === "object" ? token.session : typeof b.session === "string" && /^[\w-]{8,64}$/.test(b.session) ? b.session : null;
  const blockId = typeof b.blockId === "string" && /^[\w-]{1,64}$/.test(b.blockId) ? b.blockId : null;
  const lessonId = typeof b.lessonId === "string" && /^[\w-]{1,64}$/.test(b.lessonId) ? b.lessonId : null;
  if (!session || !blockId || !Array.isArray(b.responses) || b.responses.length > 30) return { status: 400 };
  const answers: { questionId: string; value: number | string | string[] }[] = [];
  for (const r of b.responses as unknown[]) {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    if (typeof x.questionId !== "string" || !/^[\w-]{1,64}$/.test(x.questionId)) return { status: 400 };
    const v = x.value;
    const value =
      typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10
        ? v
        : typeof v === "string"
          ? v.slice(0, 5000)
          : Array.isArray(v) && v.length <= 20 && v.every((c) => typeof c === "string" && c.length <= 64)
            ? (v as string[])
            : null;
    if (value === null) return { status: 400 };
    answers.push({ questionId: x.questionId, value });
  }
  const row = await prisma.livePackage.findUnique({ where: typeof token === "object" ? { id: token.packageId } : { tokenHash: sha(token) }, select: { id: true, version: true, revokedAt: true, expiresAt: true, standard: true, passwordHash: true } });
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt < new Date())) return { status: 404 };
  if (typeof token === "string" && !passOk(row, cookie)) return { status: 401 };
  // LTI packages only take answers from a verified launch (their token is visible in the launch page).
  if (row.standard === "lti" && typeof token !== "object") return { status: 404 };
  if ((await prisma.surveyResponse.count({ where: { livePackageId: row.id, createdAt: { gt: new Date(Date.now() - 60_000) } } })) >= 600) return { status: 429 };
  await prisma.surveyResponse.upsert({
    where: { livePackageId_session_blockId: { livePackageId: row.id, session, blockId } },
    create: { livePackageId: row.id, session, blockId, lessonId, answers, version: row.version },
    update: { answers, lessonId, version: row.version },
  });
  return { status: 204 };
}

/**
 * Knowledge-check and quiz answers from a launch (question analytics), batched by the player:
 * { session, answers: [{ questionId, blockId?, lessonId?, source, correct, prompt, response, confidence?, latencyMs? }] }.
 * Anonymous like survey answers; each answer is numbered per learner and question (1 = first try).
 */
export async function recordAnswers(token: string | { packageId: string; session: string }, body: unknown, cookie?: string | null): Promise<{ status: number }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const session = typeof token === "object" ? token.session : typeof b.session === "string" && /^[\w-]{8,64}$/.test(b.session) ? b.session : null;
  if (!session || !Array.isArray(b.answers) || !b.answers.length || b.answers.length > 50) return { status: 400 };
  const id = (v: unknown) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : undefined);
  const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 300) : "");
  const answers = [];
  for (const r of b.answers as unknown[]) {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const questionId = id(x.questionId);
    if (!questionId || typeof x.correct !== "boolean" || (x.source !== "kc" && x.source !== "quiz")) return { status: 400 };
    const confidence = x.confidence === 1 || x.confidence === 2 || x.confidence === 3 ? x.confidence : null;
    const latencyMs = typeof x.latencyMs === "number" && Number.isFinite(x.latencyMs) && x.latencyMs >= 0 ? Math.min(Math.round(x.latencyMs), 86_400_000) : null;
    answers.push({ questionId, blockId: id(x.blockId) ?? null, lessonId: id(x.lessonId) ?? null, source: x.source, correct: x.correct, prompt: text(x.prompt), response: text(x.response), confidence, latencyMs });
  }
  const row = await prisma.livePackage.findUnique({ where: typeof token === "object" ? { id: token.packageId } : { tokenHash: sha(token) }, select: { id: true, version: true, revokedAt: true, expiresAt: true, standard: true, passwordHash: true } });
  if (!row || row.revokedAt || (row.expiresAt && row.expiresAt < new Date())) return { status: 404 };
  if (typeof token === "string" && !passOk(row, cookie)) return { status: 401 };
  if (row.standard === "lti" && typeof token !== "object") return { status: 404 };
  if ((await prisma.answerEvent.count({ where: { livePackageId: row.id, createdAt: { gt: new Date(Date.now() - 60_000) } } })) >= 3000) return { status: 429 };
  // Attempt numbers continue from what this learner already sent for each question.
  const ids = [...new Set(answers.map((a) => a.questionId))];
  const prior = await prisma.answerEvent.groupBy({ by: ["questionId"], where: { livePackageId: row.id, session, questionId: { in: ids } }, _max: { attempt: true } });
  const next = new Map(prior.map((p) => [p.questionId, p._max.attempt ?? 0]));
  const data = answers.flatMap((a) => {
    const attempt = (next.get(a.questionId) ?? 0) + 1;
    next.set(a.questionId, attempt);
    // A learner retrying the same question endlessly adds nothing after a while.
    return attempt > 100 ? [] : [{ ...a, livePackageId: row.id, session, attempt, version: row.version }];
  });
  if (data.length) await prisma.answerEvent.createMany({ data });
  return { status: 204 };
}

/** Totals per live package (ids that never reported are absent). */
export async function liveStats(packageIds: string[]): Promise<Map<string, LiveStats>> {
  const out = new Map<string, LiveStats>();
  if (!packageIds.length) return out;
  const rows = await prisma.liveSession.groupBy({ by: ["livePackageId", "status"], where: { livePackageId: { in: packageIds } }, _count: { _all: true }, _sum: { progress: true } });
  const scores = await prisma.liveSession.groupBy({ by: ["livePackageId"], where: { livePackageId: { in: packageIds }, score: { not: null } }, _avg: { score: true } });
  for (const r of rows) {
    const s = out.get(r.livePackageId) ?? { sessions: 0, completed: 0, passed: 0, failed: 0, avgScore: null, avgProgress: null };
    s.sessions += r._count._all;
    if (r.status === "completed") s.completed += r._count._all;
    if (r.status === "passed") s.passed += r._count._all;
    if (r.status === "failed") s.failed += r._count._all;
    s.avgProgress = (s.avgProgress ?? 0) + (r._sum.progress ?? 0);
    out.set(r.livePackageId, s);
  }
  for (const s of out.values()) s.avgProgress = s.sessions ? s.avgProgress! / s.sessions : null;
  for (const r of scores) {
    const s = out.get(r.livePackageId);
    if (s && r._avg.score !== null) s.avgScore = Math.round(r._avg.score);
  }
  return out;
}

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The package's whole front end: fetch the course, then the player; a plain message if the server can't be reached. */
export function shimHtml(course: Course, standard: LmsStandard, token: string) {
  const config = JSON.stringify({ standard, activityId: activityIri(course), live: true, events: liveEventsUrl(token) }).replace(/</g, "\\u003c");
  const src = JSON.stringify(liveCourseUrl(token));
  const host = JSON.stringify(new URL(PUBLIC_URL).host);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="generator" content="Carmia (live package)" />
    <title>${esc(course.title)}</title>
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
        var src = ${src};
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
        var offline = "Check your internet connection, then try again. The course is loaded from " + ${host} + ".";
        fetch(src, { cache: "no-store", credentials: "omit" })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw { shown: j && j.error };
              return j;
            });
          })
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

/** The package to upload to the LMS: the shim and the standard's manifest. */
export async function buildLivePackage(id: string) {
  const row = await prisma.livePackage.findUniqueOrThrow({ where: { id } });
  // Share links and LMS links have no package to download.
  if (row.standard === "web" || row.standard === "lti") throw new Error("That isn't a live LMS package.");
  if (row.revokedAt) throw new Error("This live package is turned off.");
  const course = row.snapshot as unknown as Course;
  const standard = row.standard as LmsStandard;
  const enc = new TextEncoder();
  const files: Zippable = { "index.html": [enc.encode(shimHtml(course, standard, decrypt(row.tokenEnc))), { level: 6 }] };
  const editions = Array.isArray(row.editions) ? (row.editions as unknown as LanguageEdition[]) : [];
  const manifest = buildManifest(course, standard, files, editions);
  files[manifest.name] = [enc.encode(manifest.xml), { level: 6 }];
  return { zip: zipSync(files), filename: `${slug(course.title)}-${standard}-live.zip`, courseId: row.courseId };
}
