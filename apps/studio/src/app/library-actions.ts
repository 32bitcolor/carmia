"use server";

import { revalidatePath } from "next/cache";
import { AccessError, courseAccess, folderAccess } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import * as ops from "@/lib/library-ops";
import type { Grant } from "@/lib/library-ops";

/**
 * Server actions for the library UI: each signs the person in from their session
 * cookie, calls the shared operation in lib/library-ops (the same one the MCP
 * tools use), and refreshes the pages that show the result.
 */
type Result<T = void> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
type Level = Grant;

async function run<T>(layout: boolean, fn: (user: Awaited<ReturnType<typeof requireUser>>) => Promise<T>): Promise<Result<T>> {
  try {
    const data = await fn(await requireUser());
    if (layout) revalidatePath("/", "layout");
    else revalidatePath("/");
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}
/** For reads: no revalidation. */
async function read<T>(fn: (user: Awaited<ReturnType<typeof requireUser>>) => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn(await requireUser()) };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------------------------------------------------------- folders */

/** A private folder (yours) or a team folder; inside `parentId` for a subfolder (same kind as its parent). */
export const createFolderAction = async (input: { name: string; kind: "PRIVATE" | "TEAM"; parentId?: string | null }): Promise<Result<{ id: string }>> =>
  run(false, async (u) => ({ id: (await ops.createFolder(u, input)).id }));

export const renameFolderAction = async (id: string, newName: string): Promise<Result> => run(false, async (u) => void (await ops.renameFolder(u, id, newName)));

/** Delete a folder; its courses and subfolders move up a level. */
export const deleteFolderAction = async (id: string): Promise<Result<{ parentId: string | null }>> =>
  run(false, async (u) => ({ parentId: (await ops.deleteFolder(u, id)).parentId }));

/** Who a team folder is shared with (set on the top-level team folder; subfolders inherit it). */
export const folderSharingAction = async (id: string): Promise<Result<ops.FolderSharing>> => read((u) => ops.folderSharing(u, id));

export const setFolderSharingAction = async (id: string, input: { everyone: Level | null; members: { userId: string; level: Level }[] }): Promise<Result> =>
  run(false, async (u) => void (await ops.setFolderSharing(u, id, input)));

/* ---------------------------------------------------------------- courses */

export const moveCourseAction = async (courseId: string, folderId: string | null): Promise<Result> => run(false, async (u) => void (await ops.moveCourse(u, courseId, folderId)));

/** Folders a course can be moved to, for the Move dialog. */
export const moveTargetsAction = async (courseId: string): Promise<Result<{ id: string; name: string; kind: "PRIVATE" | "TEAM"; parentId: string | null }[]>> =>
  read((u) => ops.moveTargets(u, courseId));

export type CourseSharing = ops.CourseSharing;
export const courseSharingAction = async (courseId: string): Promise<Result<CourseSharing>> => read((u) => ops.courseSharing(u, courseId));

/** Share a course with a person (EDIT or VIEW), or stop sharing it (null). */
export const shareCourseAction = async (courseId: string, userId: string, level: Level | null): Promise<Result> => run(false, async (u) => void (await ops.shareCourse(u, courseId, userId, level)));

/** PRIVATE: only the owner, people it's shared with and its team folder. ORG: everyone in the organisation. */
export const setVisibilityAction = async (courseId: string, visibility: "PRIVATE" | "ORG"): Promise<Result> => run(false, async (u) => void (await ops.setVisibility(u, courseId, visibility)));

/** Active members, for the share pickers. */
export const membersAction = async (): Promise<Result<{ id: string; name: string; email: string; role: string }[]>> => read(() => ops.listMembers());

/* -------------------------------------------------------------- shortcuts */

export async function toggleShortcutAction(target: { courseId?: string; folderId?: string }): Promise<Result<{ on: boolean }>> {
  try {
    const user = await requireUser();
    const where = target.courseId ? { userId: user.id, courseId: target.courseId } : target.folderId ? { userId: user.id, folderId: target.folderId } : null;
    if (!where) throw new Error("Nothing to add.");
    if (target.courseId && (await courseAccess(user, target.courseId)) === "none") throw new AccessError("You can't see that course.");
    if (target.folderId && (await folderAccess(user, target.folderId)) === "none") throw new AccessError("You can't see that folder.");
    const existing = await prisma.shortcut.findFirst({ where });
    if (existing) await prisma.shortcut.delete({ where: { id: existing.id } });
    else await prisma.shortcut.create({ data: where });
    revalidatePath("/", "layout");
    return { ok: true, data: { on: !existing } };
  } catch (e) {
    return fail(e);
  }
}

/* ------------------------------------------------- duplicate, delete, restore */

export const duplicateCourseAction = async (courseId: string): Promise<Result<{ id: string; title: string }>> => run(false, (u) => ops.duplicateCourse(u, courseId));

/** Move a course to Deleted (restorable for 30 days). */
export const deleteCourseAction = async (courseId: string): Promise<Result> => run(true, async (u) => void (await ops.deleteCourse(u, courseId)));

export const restoreCourseAction = async (courseId: string): Promise<Result> => run(true, async (u) => void (await ops.restoreCourse(u, courseId)));

/** Delete a course for good (from the Deleted tab). */
export const purgeCourseAction = async (courseId: string): Promise<Result> => run(false, (u) => ops.purgeCourse(u, courseId));
