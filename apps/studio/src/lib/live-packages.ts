import "server-only";
import { requireCourse } from "./access";
import { courseBackgrounds, prepareThemes } from "@courseforge/design";
import type { Course } from "@courseforge/schema";
import { zipSync, type Zippable } from "fflate";
import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";
import { mediaUrls, PLAYER_DIR, rewrite } from "./export";
import { activityIri, buildManifest, LMS_STANDARDS, type LmsStandard } from "./lms-export";
import { readLiveCourse } from "./live-docs";
import { decrypt, encrypt } from "./reviews";

/*
 * Live packages (Rise calls them connected packages): the LMS gets a tiny
 * package once. At every launch its index.html fetches the published course
 * and the current player from this server and runs them inside the LMS's own
 * frame, so the SCORM API / xAPI launch work exactly as in a full package.
 * Updating the course is "Publish update"; nothing is re-uploaded to the LMS.
 */

const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const liveCourseUrl = (token: string) => `${PUBLIC_URL}/api/live/${token}/course`;
const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "course";

function assertEditor(user: SessionUser) {
  if (user.role === "VIEWER") throw new Error("Viewers can't manage live packages.");
}

export async function listLivePackages(courseId: string) {
  const rows = await prisma.livePackage.findMany({ where: { courseId }, orderBy: { createdAt: "desc" } });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    standard: r.standard as LmsStandard,
    version: r.version,
    publishedAt: r.publishedAt,
    revoked: !!r.revokedAt,
    launches: r.launches,
    lastLaunchAt: r.lastLaunchAt,
  }));
}

export async function createLivePackage(user: SessionUser, courseId: string, standard: LmsStandard, title?: string) {
  assertEditor(user);
  if (!(standard in LMS_STANDARDS)) throw new Error("Choose SCORM 1.2, SCORM 2004, xAPI or cmi5.");
  await requireCourse(user, courseId, "edit");
  await (await import("./image-review")).assertNoPendingImages(courseId);
  const course = await readLiveCourse(courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const token = randomBytes(18).toString("base64url");
  const row = await prisma.livePackage.create({
    data: { courseId, standard, title: (title?.trim() || `${course.title} (${LMS_STANDARDS[standard]})`).slice(0, 120), tokenHash: sha(token), tokenEnc: encrypt(token), snapshot: course as object, createdById: user.id },
  });
  await audit(user, "live-package.created", { type: "course", id: courseId, label: course.title }, { standard, title: row.title });
  return { id: row.id, title: row.title };
}

/** Learners get the course as it is now, from their next launch. */
export async function publishLivePackage(user: SessionUser, id: string) {
  assertEditor(user);
  const row = await prisma.livePackage.findUniqueOrThrow({ where: { id } });
  await requireCourse(user, row.courseId, "edit");
  if (row.revokedAt) throw new Error("This live package is turned off.");
  await (await import("./image-review")).assertNoPendingImages(row.courseId);
  const course = await readLiveCourse(row.courseId, user);
  if (!course) throw new Error("That course doesn't exist.");
  const updated = await prisma.livePackage.update({ where: { id }, data: { snapshot: course as object, version: { increment: 1 }, publishedAt: new Date() } });
  await audit(user, "live-package.published", { type: "live-package", id, label: row.title }, { version: updated.version });
  return { version: updated.version };
}

export async function revokeLivePackage(user: SessionUser, id: string) {
  assertEditor(user);
  await requireCourse(user, (await prisma.livePackage.findUniqueOrThrow({ where: { id }, select: { courseId: true } })).courseId, "edit");
  const row = await prisma.livePackage.update({ where: { id }, data: { revokedAt: new Date() } });
  await audit(user, "live-package.revoked", { type: "live-package", id, label: row.title });
}

/** The player's current files (their names are content hashes, so they change with every player build). */
export async function playerFiles() {
  const html = await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "index.html"), "utf8").catch(() => {
    throw new Error("The export player isn't built. Run: pnpm --filter @courseforge/player build:export");
  });
  const js = html.match(/<script[^>]*src="\.\/assets\/([^"]+\.js)"/)?.[1];
  const css = html.match(/<link[^>]*href="\.\/assets\/([^"]+\.css)"/)?.[1];
  if (!js || !css) throw new Error("The export player build looks incomplete.");
  return { js: `${PUBLIC_URL}/api/live/player/${js}`, css: `${PUBLIC_URL}/api/live/player/${css}` };
}

/** What a launch receives: the published course (media as absolute URLs on this server), its themes and the player. */
export async function liveLaunch(token: string): Promise<{ status: number; body: object }> {
  const row = await prisma.livePackage.findUnique({ where: { tokenHash: sha(token) }, include: { course: { select: { deletedAt: true } } } });
  if (!row) return { status: 404, body: { error: "This course link doesn't exist. Ask your training team for help." } };
  if (row.revokedAt || row.course.deletedAt) return { status: 410, body: { error: "This course has been withdrawn. Ask your training team for help." } };
  const snapshot = row.snapshot as unknown as Course;
  const map = new Map([...mediaUrls(snapshot)].map((u) => [u, PUBLIC_URL + u]));
  const course = rewrite(snapshot, map);
  await prisma.livePackage.update({ where: { id: row.id }, data: { launches: { increment: 1 }, lastLaunchAt: new Date() } });
  return { status: 200, body: { version: row.version, course, themes: prepareThemes(course.theme, courseBackgrounds(course)), player: await playerFiles() } };
}

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The package's whole front end: fetch the course, then the player; a plain message if the server can't be reached. */
export function shimHtml(course: Course, standard: LmsStandard, token: string) {
  const config = JSON.stringify({ standard, activityId: activityIri(course), live: true }).replace(/</g, "\\u003c");
  const src = JSON.stringify(liveCourseUrl(token));
  const host = JSON.stringify(new URL(PUBLIC_URL).host);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="generator" content="CourseForge (live package)" />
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
            data.textContent = JSON.stringify({ course: j.course, themes: j.themes }).replace(/</g, "\\\\u003c");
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
  if (row.revokedAt) throw new Error("This live package is turned off.");
  const course = row.snapshot as unknown as Course;
  const standard = row.standard as LmsStandard;
  const enc = new TextEncoder();
  const files: Zippable = { "index.html": [enc.encode(shimHtml(course, standard, decrypt(row.tokenEnc))), { level: 6 }] };
  const manifest = buildManifest(course, standard, files);
  files[manifest.name] = [enc.encode(manifest.xml), { level: 6 }];
  return { zip: zipSync(files), filename: `${slug(course.title)}-${standard}-live.zip`, courseId: row.courseId };
}
