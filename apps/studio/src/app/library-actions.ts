"use server";

import { revalidatePath } from "next/cache";
import { AccessError, atLeast, courseAccess, deletedCourseAccess, folderAccess, loadFolders, requireCourse } from "@/lib/access";
import { createCourse } from "@/lib/courses";
import { readLiveCourse } from "@/lib/live-docs";
import { rootOf } from "@/lib/access-rules";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
const name = (s: string) => {
  const n = s.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!n) throw new Error("Give the folder a name.");
  return n;
};
type Level = "EDIT" | "VIEW";
const isLevel = (l: unknown): l is Level => l === "EDIT" || l === "VIEW";

async function editor() {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new AccessError("Viewers can't organise or share courses.");
  return user;
}

/* ---------------------------------------------------------------- folders */

/** A private folder (yours) or a team folder; inside `parentId` for a subfolder (same kind as its parent). */
export async function createFolderAction(input: { name: string; kind: "PRIVATE" | "TEAM"; parentId?: string | null }): Promise<Result<{ id: string }>> {
  try {
    const user = await editor();
    let kind = input.kind === "TEAM" ? "TEAM" : "PRIVATE";
    if (input.parentId) {
      const parent = await prisma.folder.findUnique({ where: { id: input.parentId }, select: { kind: true } });
      if (!parent || !atLeast(await folderAccess(user, input.parentId), "edit")) throw new AccessError("You can't add folders here.");
      kind = parent.kind;
    }
    const f = await prisma.folder.create({ data: { name: name(input.name), kind: kind as "PRIVATE" | "TEAM", ownerId: user.id, parentId: input.parentId ?? null } });
    await audit(user, "folder.created", { type: "folder", id: f.id, label: f.name }, { kind });
    revalidatePath("/");
    return { ok: true, data: { id: f.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function renameFolderAction(id: string, newName: string): Promise<Result> {
  try {
    const user = await editor();
    if (!atLeast(await folderAccess(user, id), "manage")) throw new AccessError("Only the folder's owner can rename it.");
    const f = await prisma.folder.update({ where: { id }, data: { name: name(newName) } });
    await audit(user, "folder.renamed", { type: "folder", id, label: f.name });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Delete a folder. Nothing inside is lost: its courses and subfolders move up
 * to the folder above (or, at the top, courses go back to their owners' My courses).
 */
export async function deleteFolderAction(id: string): Promise<Result<{ parentId: string | null }>> {
  try {
    const user = await editor();
    if (!atLeast(await folderAccess(user, id), "manage")) throw new AccessError("Only the folder's owner can delete it.");
    const f = await prisma.folder.findUniqueOrThrow({ where: { id } });
    await prisma.$transaction([
      prisma.course.updateMany({ where: { folderId: id }, data: { folderId: f.parentId } }),
      prisma.folder.updateMany({ where: { parentId: id }, data: { parentId: f.parentId } }),
      prisma.folder.delete({ where: { id } }),
    ]);
    await audit(user, "folder.deleted", { type: "folder", id, label: f.name });
    revalidatePath("/");
    return { ok: true, data: { parentId: f.parentId } };
  } catch (e) {
    return fail(e);
  }
}

/** Who a team folder is shared with (set on the top-level team folder; subfolders inherit it). */
export async function folderSharingAction(id: string): Promise<Result<{ name: string; ownerId: string; ownerName: string; everyone: Level | null; members: { userId: string; name: string; email: string; level: Level }[]; canManage: boolean }>> {
  try {
    const user = await requireUser();
    const root = rootOf(await loadFolders(), id);
    if (!root || root.kind !== "TEAM" || !atLeast(await folderAccess(user, root.id), "view")) throw new AccessError("That isn't a team folder you can see.");
    const f = await prisma.folder.findUniqueOrThrow({ where: { id: root.id }, include: { owner: { select: { name: true } }, members: { include: { user: { select: { name: true, email: true } } }, orderBy: { addedAt: "asc" } } } });
    return {
      ok: true,
      data: {
        name: f.name,
        ownerId: f.ownerId,
        ownerName: f.owner.name,
        everyone: f.everyone,
        members: f.members.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, level: m.level })),
        canManage: atLeast(await folderAccess(user, root.id), "manage"),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

export async function setFolderSharingAction(id: string, input: { everyone: Level | null; members: { userId: string; level: Level }[] }): Promise<Result> {
  try {
    const user = await editor();
    const root = rootOf(await loadFolders(), id);
    if (!root || root.kind !== "TEAM") throw new Error("Only team folders are shared.");
    if (!atLeast(await folderAccess(user, root.id), "manage")) throw new AccessError("Only the folder's owner can change who it's shared with.");
    const members = input.members.filter((m) => isLevel(m.level) && m.userId !== root.ownerId).slice(0, 500);
    const valid = new Set((await prisma.user.findMany({ where: { id: { in: members.map((m) => m.userId) }, disabledAt: null }, select: { id: true } })).map((u) => u.id));
    await prisma.$transaction([
      prisma.folder.update({ where: { id: root.id }, data: { everyone: isLevel(input.everyone) ? input.everyone : null } }),
      prisma.folderMember.deleteMany({ where: { folderId: root.id } }),
      prisma.folderMember.createMany({ data: members.filter((m) => valid.has(m.userId)).map((m) => ({ folderId: root.id, userId: m.userId, level: m.level })) }),
    ]);
    await audit(user, "folder.shared", { type: "folder", id: root.id }, { members: members.length, everyone: input.everyone });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------------------------------------------------------- courses */

/**
 * Move a course: to the owner's My courses (null), one of the owner's private
 * folders, or a team folder the mover can add to. Moving needs manage access
 * (the owner, or an organisation owner).
 */
export async function moveCourseAction(courseId: string, folderId: string | null): Promise<Result> {
  try {
    const user = await editor();
    await requireCourse(user, courseId, "manage");
    const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { ownerId: true, title: true } });
    if (folderId) {
      const f = await prisma.folder.findUnique({ where: { id: folderId }, select: { kind: true, ownerId: true } });
      if (!f) throw new Error("That folder doesn't exist.");
      if (f.kind === "PRIVATE" && f.ownerId !== course.ownerId) throw new AccessError("A course can only go in its owner's private folders.");
      if (!atLeast(await folderAccess(user, folderId), "edit")) throw new AccessError("You can't add courses to that folder.");
    }
    await prisma.course.update({ where: { id: courseId }, data: { folderId } });
    await audit(user, "course.moved", { type: "course", id: courseId, label: course.title }, { folderId });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Folders a course can be moved to, for the Move dialog. */
export async function moveTargetsAction(courseId: string): Promise<Result<{ id: string; name: string; kind: "PRIVATE" | "TEAM"; parentId: string | null }[]>> {
  try {
    const user = await requireUser();
    await requireCourse(user, courseId, "manage");
    const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { ownerId: true } });
    const all = await prisma.folder.findMany({ select: { id: true, name: true, kind: true, parentId: true, ownerId: true }, orderBy: { name: "asc" } });
    const out = [];
    for (const f of all) {
      if (f.kind === "PRIVATE" && f.ownerId !== course.ownerId) continue;
      if (atLeast(await folderAccess(user, f.id), "edit")) out.push({ id: f.id, name: f.name, kind: f.kind, parentId: f.parentId });
    }
    return { ok: true, data: out };
  } catch (e) {
    return fail(e);
  }
}

export interface CourseSharing {
  title: string;
  owner: { id: string; name: string; email: string };
  visibility: "PRIVATE" | "ORG";
  shares: { userId: string; name: string; email: string; level: Level }[];
  /** Access that comes from the course's team folder (read-only here; change it on the folder). */
  folder: { id: string; name: string; members: number; everyone: Level | null } | null;
  canManage: boolean;
  orgName: string;
}

export async function courseSharingAction(courseId: string): Promise<Result<CourseSharing>> {
  try {
    const user = await requireUser();
    const level = await requireCourse(user, courseId, "view");
    const c = await prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      include: { owner: { select: { id: true, name: true, email: true } }, shares: { include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } } },
    });
    const root = rootOf(await loadFolders(), c.folderId);
    const folder = root?.kind === "TEAM" ? await prisma.folder.findUnique({ where: { id: root.id }, select: { id: true, name: true, everyone: true, _count: { select: { members: true } } } }) : null;
    const org = await prisma.orgSettings.findUnique({ where: { id: "org" }, select: { name: true } });
    return {
      ok: true,
      data: {
        title: c.title,
        owner: c.owner,
        visibility: c.visibility,
        shares: c.shares.map((s) => ({ userId: s.userId, name: s.user.name, email: s.user.email, level: s.level })),
        folder: folder ? { id: folder.id, name: folder.name, members: folder._count.members, everyone: folder.everyone } : null,
        canManage: level === "manage",
        orgName: org?.name || "your organisation",
      },
    };
  } catch (e) {
    return fail(e);
  }
}

/** Share a course with a person (EDIT or VIEW), or stop sharing it (null). */
export async function shareCourseAction(courseId: string, userId: string, level: Level | null): Promise<Result> {
  try {
    const user = await editor();
    await requireCourse(user, courseId, "manage");
    const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { ownerId: true, title: true } });
    if (userId === course.ownerId) throw new Error("The owner always has full access.");
    const person = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, disabledAt: true } });
    if (!person || person.disabledAt) throw new Error("That person isn't an active member.");
    if (level === null) {
      await prisma.courseShare.deleteMany({ where: { courseId, userId } });
      await audit(user, "course.unshared", { type: "course", id: courseId, label: course.title }, { with: person.name });
    } else {
      if (!isLevel(level)) throw new Error("Choose edit or view access.");
      const before = await prisma.courseShare.findUnique({ where: { courseId_userId: { courseId, userId } }, select: { level: true } });
      await prisma.courseShare.upsert({ where: { courseId_userId: { courseId, userId } }, create: { courseId, userId, level, sharedById: user.id }, update: { level } });
      if (before?.level !== level && userId !== user.id) {
        const { notify } = await import("@/lib/notify");
        await notify([userId], { kind: "course-shared", title: `${user.name} shared “${course.title}” with you`, body: level === "EDIT" ? "You can edit it." : "You can view it.", href: `/courses/${courseId}` });
      }
      await audit(user, "course.shared", { type: "course", id: courseId, label: course.title }, { with: person.name, level });
    }
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** PRIVATE: only the owner, people it's shared with and its team folder. ORG: everyone in the organisation. */
export async function setVisibilityAction(courseId: string, visibility: "PRIVATE" | "ORG"): Promise<Result> {
  try {
    const user = await editor();
    await requireCourse(user, courseId, "manage");
    if (visibility !== "PRIVATE" && visibility !== "ORG") throw new Error("Choose private or everyone.");
    const c = await prisma.course.update({ where: { id: courseId }, data: { visibility } });
    await audit(user, "course.visibility", { type: "course", id: courseId, label: c.title }, { visibility });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Active members, for the share pickers. */
export async function membersAction(): Promise<Result<{ id: string; name: string; email: string; role: string }[]>> {
  try {
    await requireUser();
    return { ok: true, data: await prisma.user.findMany({ where: { disabledAt: null }, select: { id: true, name: true, email: true, role: true }, orderBy: { name: "asc" } }) };
  } catch (e) {
    return fail(e);
  }
}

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

/**
 * A copy of a course for the person duplicating it: everything in the course
 * (lessons, blocks, theme, question banks, glossary), owned by them and private.
 * It goes in the same folder when they can add to it, otherwise My courses.
 * Review links, comments, live packages and sharing aren't copied.
 */
export async function duplicateCourseAction(courseId: string): Promise<Result<{ id: string; title: string }>> {
  try {
    const user = await editor();
    await requireCourse(user, courseId, "view");
    const course = await readLiveCourse(courseId, user);
    if (!course) throw new Error("That course doesn't exist.");
    const src = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { folderId: true, ownerId: true, locale: true } });
    const title = `${course.title} (copy)`.slice(0, 200);
    let folderId: string | null = null;
    if (src.folderId && atLeast(await folderAccess(user, src.folderId), "edit")) {
      const f = await prisma.folder.findUnique({ where: { id: src.folderId }, select: { kind: true, ownerId: true } });
      if (f && (f.kind === "TEAM" || f.ownerId === user.id)) folderId = src.folderId;
    }
    const { id: _id, translation: _t, ...rest } = course as typeof course & { translation?: unknown };
    const id = await createCourse(user.id, { ...rest, title }, { folderId, visibility: "PRIVATE" });
    await prisma.course.update({ where: { id }, data: { locale: src.locale } });
    await audit(user, "course.duplicated", { type: "course", id, label: title }, { from: courseId });
    revalidatePath("/");
    return { ok: true, data: { id, title } };
  } catch (e) {
    return fail(e);
  }
}

/** Move a course to Deleted: nobody can open it, and its review links and live packages stop working, until it's restored. */
export async function deleteCourseAction(courseId: string): Promise<Result> {
  try {
    const user = await editor();
    await requireCourse(user, courseId, "manage");
    const c = await prisma.course.update({ where: { id: courseId }, data: { deletedAt: new Date(), deletedById: user.id } });
    await prisma.shortcut.deleteMany({ where: { courseId } });
    await audit(user, "course.deleted", { type: "course", id: courseId, label: c.title });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function restoreCourseAction(courseId: string): Promise<Result> {
  try {
    const user = await editor();
    if ((await deletedCourseAccess(user, courseId)) !== "manage") throw new AccessError("Only the course's owner (or an organisation owner) can restore it.");
    // Back where it was, unless its folder has gone (then My courses).
    const c = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { folderId: true } });
    const folderOk = !c.folderId || !!(await prisma.folder.findUnique({ where: { id: c.folderId }, select: { id: true } }));
    const r = await prisma.course.update({ where: { id: courseId }, data: { deletedAt: null, deletedById: null, ...(folderOk ? {} : { folderId: null }) } });
    await audit(user, "course.restored", { type: "course", id: courseId, label: r.title });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Delete a course for good (from the Deleted tab). */
export async function purgeCourseAction(courseId: string): Promise<Result> {
  try {
    const user = await editor();
    if ((await deletedCourseAccess(user, courseId)) !== "manage") throw new AccessError("Only the course's owner (or an organisation owner) can delete it.");
    const c = await prisma.course.delete({ where: { id: courseId } });
    await audit(user, "course.purged", { type: "course", id: courseId, label: c.title });
    revalidatePath("/");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
