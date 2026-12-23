import "server-only";
import { prisma } from "./db";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { replaceImageInDoc } from "./replace-image";
import { withLiveDoc } from "./live-docs";

/**
 * Review and sign-off of image updates. Bringing a newer version of a screen into the courses that use it
 * (capture-course-updates.ts, image-edit.ts) leaves each change "pending" until a reviewer keeps or reverts it,
 * and the course can't be published to an LMS until none are pending (sign-off).
 */

export const PUBLISH_BLOCKED = "This course has image updates waiting for review. Open it in the editor, review the updated images and sign off before publishing.";

/** Pending image updates for a course (empty when it can be published). */
export function pendingImageUpdates(courseId: string) {
  return prisma.courseImageUpdate.findMany({ where: { courseId, status: "pending" }, orderBy: { createdAt: "asc" } });
}
export async function assertNoPendingImages(courseId: string) {
  if (await prisma.courseImageUpdate.count({ where: { courseId, status: "pending" } })) throw new Error(PUBLISH_BLOCKED);
}

/** Keep an update as it is (the course already shows the new image). */
export async function keepImageUpdate(user: SessionUser, id: string) {
  return prisma.courseImageUpdate.update({ where: { id, status: "pending" }, data: { status: "kept", reviewedById: user.id, reviewedAt: new Date() } });
}

/** Put the earlier image back wherever the update changed it. */
export async function revertImageUpdate(user: SessionUser, id: string) {
  const u = await prisma.courseImageUpdate.findUniqueOrThrow({ where: { id } });
  if (u.status !== "pending") throw new Error("That update has already been reviewed.");
  const before = await prisma.asset.findFirst({ where: { key: u.fromSrc.replace(/^\/assets\//, "") }, select: { width: true, height: true } });
  await withLiveDoc(u.courseId, user, "Image review", (doc) => replaceImageInDoc(doc, new Set([u.toSrc]), { src: u.fromSrc, width: before?.width ?? undefined, height: before?.height ?? undefined }), { write: true });
  return prisma.courseImageUpdate.update({ where: { id }, data: { status: "reverted", reviewedById: user.id, reviewedAt: new Date() } });
}

/** Sign off: everything still pending is kept, and the course can be published again. */
export async function signOffImages(user: SessionUser, courseId: string) {
  const r = await prisma.courseImageUpdate.updateMany({ where: { courseId, status: "pending" }, data: { status: "kept", reviewedById: user.id, reviewedAt: new Date() } });
  const reviewed = await prisma.courseImageUpdate.count({ where: { courseId, reviewedAt: { gt: new Date(Date.now() - 24 * 3600_000) } } });
  const course = await prisma.course.findUnique({ where: { id: courseId }, select: { title: true } });
  await audit(user, "course.images-signed-off", { type: "course", id: courseId, label: course?.title ?? courseId }, { kept: r.count, reviewedToday: reviewed });
  // The review is done: clear the reminders for this course.
  await prisma.notification.updateMany({ where: { kind: "image-review", href: `/courses/${courseId}?images=review`, readAt: null }, data: { readAt: new Date() } });
  return r.count;
}
