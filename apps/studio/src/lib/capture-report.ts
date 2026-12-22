import "server-only";
import { prisma } from "./db";
import { findImageUsage } from "./image-usage";

/*
 * Out-of-date screens (retro item 6): every captured screen with when it was last taken, the courses that use it
 * (through images saved from it), which of those still show an older version, and the live packages those courses
 * feed, oldest first. Plus the per-collection recapture reminders the scheduler sends.
 */

export interface ScreenRow {
  id: string;
  name: string;
  position: number;
  collection: { id: string; name: string };
  url: string;
  version: number;
  /** When the screen was last taken (captured, recaptured, or checked by the server and found unchanged), ISO. */
  takenAt: string;
  days: number;
  /** A recapture is waiting to be compared. */
  waiting: boolean;
  courses: { id: string; title: string }[];
  /** Courses showing an older version of the screen. */
  behind: number;
  /** Live packages (not turned off) of the courses that use it. */
  livePackages: number;
}

const DAY = 86_400_000;

/** Every screen in the organization (or one collection), oldest first. */
export async function screensReport(opts: { collectionId?: string; now?: Date } = {}): Promise<ScreenRow[]> {
  const now = opts.now ?? new Date();
  const caps = await prisma.webCapture.findMany({
    where: opts.collectionId ? { collectionId: opts.collectionId } : {},
    select: {
      id: true,
      name: true,
      position: true,
      url: true,
      version: true,
      recapture: true,
      createdAt: true,
      checkedAt: true,
      collection: { select: { id: true, name: true } },
      versions: { where: { source: { in: ["capture", "recapture"] } }, orderBy: { n: "desc" }, take: 1, select: { createdAt: true } },
      images: { where: { archivedAt: null }, select: { key: true, captureVersion: true } },
    },
  });
  const srcs = caps.flatMap((c) => c.images.map((i) => `/assets/${i.key}`));
  const usage = await findImageUsage(srcs);
  const courseIds = new Set<string>();
  for (const uses of usage.values()) for (const u of uses) courseIds.add(u.courseId);
  const lps = courseIds.size ? await prisma.livePackage.groupBy({ by: ["courseId"], where: { courseId: { in: [...courseIds] }, revokedAt: null, standard: { notIn: ["web", "lti"] } }, _count: { _all: true } }) : [];
  const lpBy = new Map(lps.map((l) => [l.courseId, l._count._all]));
  const rows = caps.map((c) => {
    // Looked at by the server and found unchanged is as good as taken again.
    const last = c.versions[0]?.createdAt ?? c.createdAt;
    const taken = c.checkedAt && c.checkedAt > last ? c.checkedAt : last;
    const courses = new Map<string, string>();
    const behind = new Set<string>();
    for (const img of c.images) {
      for (const u of usage.get(`/assets/${img.key}`) ?? []) {
        courses.set(u.courseId, u.courseTitle);
        if ((img.captureVersion ?? 0) < c.version) behind.add(u.courseId);
      }
    }
    return {
      id: c.id,
      name: c.name,
      position: c.position,
      collection: c.collection,
      url: c.url,
      version: c.version,
      takenAt: taken.toISOString(),
      days: Math.max(0, Math.floor((now.getTime() - taken.getTime()) / DAY)),
      waiting: !!c.recapture,
      courses: [...courses].map(([id, title]) => ({ id, title })),
      behind: behind.size,
      livePackages: [...courses.keys()].reduce((n, id) => n + (lpBy.get(id) ?? 0), 0),
    };
  });
  return rows.sort((a, b) => b.days - a.days || a.collection.name.localeCompare(b.collection.name) || a.position - b.position);
}

export const REMINDER_DAYS = [30, 60, 90, 180] as const;

/**
 * Scheduler: for each collection with reminders on, once per period, tell its creator (and the organization's
 * owners) how many of its screens haven't been taken in that many days.
 */
export async function recaptureReminderTick(now = new Date()): Promise<number> {
  const cols = await prisma.webCaptureCollection.findMany({ where: { recaptureEveryDays: { not: null } }, select: { id: true, name: true, createdById: true, recaptureEveryDays: true, recaptureRemindedAt: true } });
  let sent = 0;
  for (const col of cols) {
    const every = col.recaptureEveryDays!;
    if (col.recaptureRemindedAt && now.getTime() - col.recaptureRemindedAt.getTime() < every * DAY) continue;
    const due = (await screensReport({ collectionId: col.id, now })).filter((s) => s.days >= every && !s.waiting);
    if (!due.length) continue;
    const claimed = await prisma.webCaptureCollection.updateMany({ where: { id: col.id, recaptureRemindedAt: col.recaptureRemindedAt }, data: { recaptureRemindedAt: now } });
    if (claimed.count !== 1) continue;
    const inCourses = due.filter((s) => s.courses.length).length;
    const { notify, ownerIds } = await import("./notify");
    await notify([col.createdById, ...(await ownerIds())], {
      kind: "recapture-due",
      title: `${due.length} screen${due.length === 1 ? "" : "s"} in “${col.name}” not recaptured in ${every} days`,
      body: `${inCourses ? `${inCourses} of them ${inCourses === 1 ? "is" : "are"} used in courses. ` : ""}Recapture them to check they still match the app; your edits carry over.`,
      href: `/captures/report?collection=${col.id}&older=${every}`,
    });
    sent++;
  }
  return sent;
}
