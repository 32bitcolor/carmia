import "server-only";
import { cache } from "react";
import { atLeast, courseLevel, folderLevel, type FolderNode, type Level } from "./access-rules";
import type { SessionUser } from "./auth";
import { prisma } from "./db";

export { atLeast, type Level } from "./access-rules";

/** Thrown when someone may not do something with a course; the message is safe to show. */
export class AccessError extends Error {}

/** Every folder with its members (a small table; loaded once per request). */
export const loadFolders = cache(async (): Promise<Map<string, FolderNode>> => {
  const rows = await prisma.folder.findMany({ select: { id: true, kind: true, ownerId: true, parentId: true, everyone: true, members: { select: { userId: true, level: true } } } });
  return new Map(rows.map((f) => [f.id, f]));
});

/** A person's level on one course ("none" if it doesn't exist or they can't see it). */
export async function courseAccess(user: Pick<SessionUser, "id" | "role">, courseId: string): Promise<Level> {
  const c = await prisma.course.findUnique({ where: { id: courseId }, select: { ownerId: true, visibility: true, folderId: true, deletedAt: true, shares: { where: { userId: user.id }, select: { level: true } } } });
  // A deleted course (in the Deleted tab) can't be opened by anyone until it's restored.
  if (!c || c.deletedAt) return "none";
  return courseLevel(user, { ...c, share: c.shares[0]?.level }, await loadFolders());
}

const NEED: Record<Exclude<Level, "none">, string> = {
  view: "You don't have access to this course. Ask its owner to share it with you.",
  edit: "You can view this course but not change it. Ask its owner for edit access.",
  manage: "Only the course's owner (or an organisation owner) can do that.",
};

/**
 * Check a level and return it, or throw an AccessError. A course someone can't
 * see is reported as missing, so its existence isn't revealed.
 */
export async function requireCourse(user: Pick<SessionUser, "id" | "role">, courseId: string, need: Exclude<Level, "none"> = "view"): Promise<Level> {
  const level = await courseAccess(user, courseId);
  if (level === "none") throw new AccessError(`No course with id ${courseId}.`);
  if (!atLeast(level, need)) throw new AccessError(NEED[need]);
  return level;
}

/** Every course id a person can see, with their level on it. */
export async function accessibleCourses(user: Pick<SessionUser, "id" | "role">): Promise<Map<string, Level>> {
  const [rows, folders] = await Promise.all([
    prisma.course.findMany({ where: { deletedAt: null }, select: { id: true, ownerId: true, visibility: true, folderId: true, shares: { where: { userId: user.id }, select: { level: true } } } }),
    loadFolders(),
  ]);
  const out = new Map<string, Level>();
  for (const c of rows) {
    const level = courseLevel(user, { ...c, share: c.shares[0]?.level }, folders);
    if (level !== "none") out.set(c.id, level);
  }
  return out;
}

/**
 * Courses that appear in someone's lists (library, Review, counts). Like
 * accessibleCourses, except organisation owners see what a member would:
 * they can open any course, but other people's private work isn't listed.
 */
export async function listedCourseIds(user: Pick<SessionUser, "id" | "role">): Promise<string[]> {
  const as = { id: user.id, role: user.role === "OWNER" ? ("EDITOR" as const) : user.role };
  return [...(await accessibleCourses(as)).keys()];
}

/** A person's level on a deleted course (to restore or delete it for good): what it would be if it weren't deleted. */
export async function deletedCourseAccess(user: Pick<SessionUser, "id" | "role">, courseId: string): Promise<Level> {
  const c = await prisma.course.findUnique({ where: { id: courseId }, select: { ownerId: true, visibility: true, folderId: true, deletedAt: true, shares: { where: { userId: user.id }, select: { level: true } } } });
  if (!c?.deletedAt) return "none";
  return courseLevel(user, { ...c, share: c.shares[0]?.level }, await loadFolders());
}

/** A person's level on a folder. */
export async function folderAccess(user: Pick<SessionUser, "id" | "role">, folderId: string): Promise<Level> {
  return folderLevel(user, await loadFolders(), folderId);
}

/** A collab-token / live-document user for this level: view-only access connects read-only. */
export function asLevel<U extends { role: SessionUser["role"] }>(user: U, level: Level): U {
  return level === "view" && user.role !== "VIEWER" ? { ...user, role: "VIEWER" } : user;
}
