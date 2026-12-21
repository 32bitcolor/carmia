import "server-only";
import { readCourse, reconcileDoc } from "@carmia/collab";
import type { Course, CourseInput } from "@carmia/schema";
import { requireCourse } from "./access";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { withLiveDoc } from "./live-docs";

/** At most this many snapshots per course; the oldest automatic ones go first. */
const KEEP = 50;

export interface SnapshotInfo {
  id: string;
  name: string;
  auto: boolean;
  lessons: number;
  blocks: number;
  createdAt: string;
  createdBy: string | null;
}

const counts = (c: Course) => ({ lessons: c.lessons.length, blocks: c.lessons.reduce((n, l) => n + l.blocks.length, 0) });

export async function listSnapshots(user: SessionUser, courseId: string): Promise<SnapshotInfo[]> {
  await requireCourse(user, courseId, "view");
  const rows = await prisma.courseSnapshot.findMany({ where: { courseId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, auto: true, lessons: true, blocks: true, createdAt: true, createdBy: { select: { name: true } } } });
  return rows.map((r) => ({ id: r.id, name: r.name, auto: r.auto, lessons: r.lessons, blocks: r.blocks, createdAt: r.createdAt.toISOString(), createdBy: r.createdBy?.name ?? null }));
}

async function save(user: SessionUser, courseId: string, course: Course, name: string, auto: boolean) {
  const row = await prisma.courseSnapshot.create({ data: { courseId, name: name.trim().slice(0, 120) || "Snapshot", auto, content: course as object, ...counts(course), createdById: user.id }, select: { id: true } });
  const all = await prisma.courseSnapshot.findMany({ where: { courseId }, orderBy: [{ auto: "desc" }, { createdAt: "asc" }], select: { id: true } });
  if (all.length > KEEP) await prisma.courseSnapshot.deleteMany({ where: { id: { in: all.slice(0, all.length - KEEP).map((s) => s.id) } } });
  return row.id;
}

/** Save the course as it is right now (the live document, including edits not yet stored). */
export async function createSnapshot(user: SessionUser, courseId: string, name: string): Promise<string> {
  await requireCourse(user, courseId, "edit");
  const course = await withLiveDoc(courseId, user, "system:snapshot", (d) => readCourse(d));
  const id = await save(user, courseId, course, name, false);
  await audit(user, "course.snapshot", { type: "course", id: courseId, label: course.title }, { name });
  return id;
}

/** Put a snapshot back: the current version is saved first (automatically), so a restore can be undone. */
export async function restoreSnapshot(user: SessionUser, snapshotId: string): Promise<void> {
  const snap = await prisma.courseSnapshot.findUnique({ where: { id: snapshotId } });
  if (!snap) throw new Error("That snapshot no longer exists.");
  await requireCourse(user, snap.courseId, "edit");
  const content = snap.content as unknown as CourseInput;
  const now = await withLiveDoc(snap.courseId, user, "system:snapshot", (d) => readCourse(d));
  await save(user, snap.courseId, now, `Before restoring “${snap.name}”`, true);
  // The course keeps its own id. Applied as a diff in one transaction: lessons and blocks the snapshot didn't
  // change stay the same objects, so co-editors' edits to them survive (a full replacement is the fallback,
  // and open editors re-read the course either way).
  await withLiveDoc(snap.courseId, user, "system:snapshot", (d) => reconcileDoc(d, { ...content, id: now.id }), { write: true });
  await audit(user, "course.snapshot-restored", { type: "course", id: snap.courseId, label: snap.name }, { snapshot: snap.id });
}

export async function deleteSnapshot(user: SessionUser, snapshotId: string): Promise<void> {
  const snap = await prisma.courseSnapshot.findUnique({ where: { id: snapshotId }, select: { courseId: true } });
  if (!snap) return;
  await requireCourse(user, snap.courseId, "edit");
  await prisma.courseSnapshot.delete({ where: { id: snapshotId } });
}
