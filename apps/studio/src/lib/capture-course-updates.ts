import "server-only";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { saveCaptureAsImage, type View } from "./capture-image";
import { captureHtml } from "./web-captures";
import { replaceImageInDoc } from "./capture-refresh";
import { carryMarkup } from "./image-edit";
import { prisma } from "./db";
import { findImageUsage } from "./image-usage";
import { withLiveDoc } from "./live-docs";

/*
 * A Carmia Capture screen's newer version, into the courses that use it (retro item 6).
 *
 * "Save as image" puts a screen in the image library at the version it shows. After the screen is recaptured
 * or edited, those images are behind. Updating renders the screen's current version once per image (same name,
 * alt text, folder and click outline), points every course that uses the old image at the new one, and records
 * each change as a pending image update: the course's owner reviews it (keep or revert) and signs off, as after
 * a screenshot refresh, before the course is published to an LMS or a live package again.
 */

export interface OutdatedImage {
  key: string;
  name: string;
  version: number;
  courses: { id: string; title: string; places: number }[];
}

export interface CaptureCourseStatus {
  /** The screen's current version. */
  version: number;
  /** Images saved from an older version that courses still use. */
  outdated: OutdatedImage[];
  /** Courses those images are in (each once). */
  courses: { id: string; title: string }[];
}

/** Which courses still show an older version of this screen. */
export async function captureCourseStatus(captureId: string): Promise<CaptureCourseStatus | null> {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, select: { version: true } });
  if (!cap) return null;
  const assets = await prisma.asset.findMany({
    where: { captureId, archivedAt: null, OR: [{ captureVersion: { lt: cap.version } }, { captureVersion: null }] },
    select: { key: true, name: true, captureVersion: true },
    orderBy: { createdAt: "asc" },
  });
  const srcs = assets.map((a) => `/assets/${a.key}`);
  const usage = await findImageUsage(srcs);
  // A course already updated from an image (and not reverted) may not be saved yet: the open document saves a
  // moment later, so the stored copy can still show the old image for a while. Those courses are done.
  const updated = new Set((await prisma.courseImageUpdate.findMany({ where: { captureId, fromSrc: { in: srcs }, status: { not: "reverted" }, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } }, select: { courseId: true, fromSrc: true } })).map((u) => `${u.courseId} ${u.fromSrc}`));
  const courses = new Map<string, string>();
  const outdated: OutdatedImage[] = [];
  for (const a of assets) {
    const uses = (usage.get(`/assets/${a.key}`) ?? []).filter((u) => !updated.has(`${u.courseId} /assets/${a.key}`));
    if (!uses.length) continue;
    const byCourse = new Map<string, { id: string; title: string; places: number }>();
    for (const u of uses) {
      const c = byCourse.get(u.courseId) ?? { id: u.courseId, title: u.courseTitle, places: 0 };
      c.places++;
      byCourse.set(u.courseId, c);
      courses.set(u.courseId, u.courseTitle);
    }
    outdated.push({ key: a.key, name: a.name.replace(/\.webp$/i, ""), version: a.captureVersion ?? 0, courses: [...byCourse.values()] });
  }
  return { version: cap.version, outdated, courses: [...courses].map(([id, title]) => ({ id, title })) };
}

export interface CaptureCourseUpdateResult {
  version: number;
  images: number;
  courses: { id: string; title: string; places: number }[];
  /** Courses the person can't edit: left as they were. */
  skipped: { id: string; title: string }[];
}

/**
 * An image's view (where the screen was scrolled to) on a newer version, so the update frames the same thing. A
 * recapture numbers its elements afresh: each scrolled one is found again on the new page, as edits are. One that
 * isn't there any more is left at its start.
 */
export async function viewOnVersion(captureId: string, view: View | null, from: number | null, to: number): Promise<View | undefined> {
  if (!view) return undefined;
  if (!view.length || !from || from === to) return view;
  // Edits keep every element's id; only a recapture (or going back past one) changes them.
  if (!(await prisma.webCaptureVersion.count({ where: { captureId, n: { gt: from, lte: to }, source: { in: ["recapture", "restore"] } } }))) return view;
  const [before, after] = await Promise.all([captureHtml(captureId, from), captureHtml(captureId, to)]);
  if (!before || !after) return view;
  const { reanchorOps } = await import("@carmia/capture/server");
  const { map } = reanchorOps(before, after, [], { also: view.map((s) => s.cf) });
  return view.flatMap((s) => (map[s.cf] ? [{ ...s, cf: map[s.cf]! }] : []));
}

/**
 * Bring every course that uses an older version of the screen up to date. Each changed course gets a pending
 * image update (review, then sign off) and its owner is told. Courses the person can't edit are skipped.
 */
export async function updateCaptureCourses(user: SessionUser, captureId: string): Promise<CaptureCourseUpdateResult> {
  const status = await captureCourseStatus(captureId);
  if (!status) throw new Error("That capture doesn't exist any more.");
  const cap = await prisma.webCapture.findUniqueOrThrow({ where: { id: captureId }, select: { name: true, collection: { select: { name: true } } } });
  const screenName = `${cap.collection.name} – ${cap.name}`.slice(0, 180);
  const done = new Map<string, { id: string; title: string; places: number }>();
  const skipped = new Map<string, { id: string; title: string }>();
  let images = 0;
  for (const img of status.outdated) {
    const old = await prisma.asset.findUnique({ where: { key: img.key }, select: { name: true, alt: true, folderId: true, captureClick: true, captureView: true, captureVersion: true, markup: true } });
    if (!old) continue;
    const plain = await saveCaptureAsImage(user, captureId, { name: old.name.replace(/\.webp$/i, ""), alt: old.alt, folderId: old.folderId, showClick: old.captureClick, view: await viewOnVersion(captureId, old.captureView as View | null, old.captureVersion, status.version) });
    // Arrows, callouts and the rest go onto the new picture.
    const fresh = old.markup ? await carryMarkup(user.id, old, plain) : plain;
    images++;
    const from = new Set([`/assets/${img.key}`]);
    for (const c of img.courses) {
      try {
        const places = await withLiveDoc(c.id, user, "Screen update", (doc) => replaceImageInDoc(doc, from, { src: fresh.src, width: fresh.width, height: fresh.height }), { write: true });
        if (!places.length) continue;
        await prisma.courseImageUpdate.create({ data: { courseId: c.id, captureId, recipeName: screenName, fromSrc: places[0]!.was, toSrc: fresh.src, places: places.map(({ was: _, ...p }) => p) } });
        const d = done.get(c.id) ?? { id: c.id, title: c.title, places: 0 };
        d.places += places.length;
        done.set(c.id, d);
      } catch {
        skipped.set(c.id, { id: c.id, title: c.title });
      }
    }
  }
  const courses = [...done.values()];
  await audit(user, "webcapture.courses-updated", { type: "capture", id: captureId, label: screenName }, { version: status.version, images, courses: courses.length, skipped: skipped.size });
  if (courses.length) await notifyCaptureUpdates(user, screenName, courses).catch(() => {});
  return { version: status.version, images, courses, skipped: [...skipped.values()].filter((s) => !done.has(s.id)) };
}

/** Tell each updated course's owner (other than the person who did it) what's waiting for review. */
async function notifyCaptureUpdates(user: SessionUser, screenName: string, courses: { id: string; title: string }[]) {
  const { notify } = await import("./notify");
  const rows = await prisma.course.findMany({ where: { id: { in: courses.map((c) => c.id) } }, select: { id: true, title: true, ownerId: true } });
  for (const c of rows) {
    if (c.ownerId === user.id) continue;
    await notify([c.ownerId], {
      kind: "image-review",
      title: `“${screenName}” was updated in “${c.title}”`,
      body: `${user.name} brought a newer version of this screen into your course. Review the updated image and sign off before publishing the course to your LMS.`,
      href: `/courses/${c.id}?images=review`,
    });
  }
}

/** Every screen in the organization whose saved images are behind, for the out-of-date screens report. */
export async function screensBehindInCourses(): Promise<Map<string, number>> {
  const rows = await prisma.asset.findMany({ where: { captureId: { not: null }, archivedAt: null }, select: { key: true, captureId: true, captureVersion: true, capture: { select: { version: true } } } });
  const behind = rows.filter((r) => r.capture && (r.captureVersion ?? 0) < r.capture.version);
  const usage = await findImageUsage(behind.map((r) => `/assets/${r.key}`));
  const out = new Map<string, number>();
  for (const r of behind) {
    const n = new Set((usage.get(`/assets/${r.key}`) ?? []).map((u) => u.courseId)).size;
    if (n) out.set(r.captureId!, (out.get(r.captureId!) ?? 0) + n);
  }
  return out;
}
