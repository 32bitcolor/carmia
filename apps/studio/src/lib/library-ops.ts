import "server-only";
import { AccessError, atLeast, deletedCourseAccess, folderAccess, loadFolders, requireCourse } from "./access";
import { rootOf } from "./access-rules";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { createCourse } from "./courses";
import { prisma } from "./db";
import { activeMemberWhere } from "./members";
import { activeOrgId } from "./org-context";
import { readLiveCourse } from "./live-docs";

/**
 * Library organization (folders, moving, sharing, visibility, duplicate, delete),
 * as plain functions of the acting person. The editor's server actions and the MCP
 * tools both call these, so they obey exactly the same rules. They throw on failure
 * (AccessError / Error messages are safe to show) and never touch the request cache.
 */
type Actor = Pick<SessionUser, "id" | "name" | "role">;
export type Grant = "EDIT" | "VIEW";
const isGrant = (l: unknown): l is Grant => l === "EDIT" || l === "VIEW";

const folderName = (s: string) => {
  const n = s.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!n) throw new Error("Give the folder a name.");
  return n;
};

/** Viewers can look but not organize or share. */
export function assertEditor(user: Actor) {
  if (user.role === "VIEWER") throw new AccessError("Viewers can't organize or share courses.");
}

/* ---------------------------------------------------------------- folders */

export async function createFolder(user: Actor, input: { name: string; kind: "PRIVATE" | "TEAM"; parentId?: string | null }) {
  assertEditor(user);
  let kind = input.kind === "TEAM" ? "TEAM" : "PRIVATE";
  if (input.parentId) {
    const parent = await prisma.folder.findUnique({ where: { id: input.parentId }, select: { kind: true } });
    if (!parent || !atLeast(await folderAccess(user, input.parentId), "edit")) throw new AccessError("You can't add folders here.");
    kind = parent.kind;
  }
  const f = await prisma.folder.create({ data: { name: folderName(input.name), kind: kind as "PRIVATE" | "TEAM", ownerId: user.id, parentId: input.parentId ?? null } });
  await audit(user, "folder.created", { type: "folder", id: f.id, label: f.name }, { kind });
  return { id: f.id, name: f.name, kind };
}

export async function renameFolder(user: Actor, id: string, newName: string) {
  assertEditor(user);
  if (!atLeast(await folderAccess(user, id), "manage")) throw new AccessError("Only the folder's owner can rename it.");
  const f = await prisma.folder.update({ where: { id }, data: { name: folderName(newName) } });
  await audit(user, "folder.renamed", { type: "folder", id, label: f.name });
  return { id, name: f.name };
}

/**
 * Delete a folder. Nothing inside is lost: its courses and subfolders move up
 * to the folder above (or, at the top, courses go back to their owners' My courses).
 */
export async function deleteFolder(user: Actor, id: string) {
  assertEditor(user);
  if (!atLeast(await folderAccess(user, id), "manage")) throw new AccessError("Only the folder's owner can delete it.");
  const f = await prisma.folder.findUniqueOrThrow({ where: { id } });
  await prisma.$transaction([
    prisma.course.updateMany({ where: { folderId: id }, data: { folderId: f.parentId } }),
    prisma.folder.updateMany({ where: { parentId: id }, data: { parentId: f.parentId } }),
    prisma.folder.delete({ where: { id } }),
  ]);
  await audit(user, "folder.deleted", { type: "folder", id, label: f.name });
  return { parentId: f.parentId, name: f.name };
}

/** Folders this person can see (their private folders, team folders they belong to), with their level. */
export async function listFolders(user: Actor) {
  const [all, folders] = await Promise.all([
    prisma.folder.findMany({ select: { id: true, name: true, kind: true, parentId: true, ownerId: true, _count: { select: { courses: true, children: true } } }, orderBy: { name: "asc" } }),
    loadFolders(),
  ]);
  // Like the library, an organization owner is listed what a member would see.
  const as = { id: user.id, role: user.role === "OWNER" ? ("EDITOR" as const) : user.role };
  const out = [];
  for (const f of all) {
    const level = (await folderAccess(as, f.id)) as string;
    if (level === "none") continue;
    out.push({ id: f.id, name: f.name, kind: f.kind, parent_id: f.parentId, owner_id: f.ownerId, level, courses: f._count.courses, subfolders: f._count.children, shared_via: rootOf(folders, f.id)?.id });
  }
  return out;
}

export interface FolderSharing {
  name: string;
  ownerId: string;
  ownerName: string;
  everyone: Grant | null;
  members: { userId: string; name: string; email: string; level: Grant }[];
  canManage: boolean;
}

/** Who a team folder is shared with (set on the top-level team folder; subfolders inherit it). */
export async function folderSharing(user: Actor, id: string): Promise<FolderSharing> {
  const root = rootOf(await loadFolders(), id);
  if (!root || root.kind !== "TEAM" || !atLeast(await folderAccess(user, root.id), "view")) throw new AccessError("That isn't a team folder you can see.");
  const f = await prisma.folder.findUniqueOrThrow({ where: { id: root.id }, include: { owner: { select: { name: true } }, members: { include: { user: { select: { name: true, email: true } } }, orderBy: { addedAt: "asc" } } } });
  return {
    name: f.name,
    ownerId: f.ownerId,
    ownerName: f.owner.name,
    everyone: f.everyone,
    members: f.members.map((m) => ({ userId: m.userId, name: m.user.name, email: m.user.email, level: m.level })),
    canManage: atLeast(await folderAccess(user, root.id), "manage"),
  };
}

export async function setFolderSharing(user: Actor, id: string, input: { everyone: Grant | null; members: { userId: string; level: Grant }[] }) {
  assertEditor(user);
  const root = rootOf(await loadFolders(), id);
  if (!root || root.kind !== "TEAM") throw new Error("Only team folders are shared.");
  if (!atLeast(await folderAccess(user, root.id), "manage")) throw new AccessError("Only the folder's owner can change who it's shared with.");
  const members = input.members.filter((m) => isGrant(m.level) && m.userId !== root.ownerId).slice(0, 500);
  const valid = new Set((await prisma.user.findMany({ where: { id: { in: members.map((m) => m.userId) }, ...(await activeMemberWhere()) }, select: { id: true } })).map((u) => u.id));
  await prisma.$transaction([
    prisma.folder.update({ where: { id: root.id }, data: { everyone: isGrant(input.everyone) ? input.everyone : null } }),
    prisma.folderMember.deleteMany({ where: { folderId: root.id } }),
    prisma.folderMember.createMany({ data: members.filter((m) => valid.has(m.userId)).map((m) => ({ folderId: root.id, userId: m.userId, level: m.level })) }),
  ]);
  await audit(user, "folder.shared", { type: "folder", id: root.id }, { members: members.length, everyone: input.everyone });
  return { folderId: root.id, members: members.filter((m) => valid.has(m.userId)).length, everyone: isGrant(input.everyone) ? input.everyone : null };
}

/* ---------------------------------------------------------------- courses */

/**
 * Move a course: to the owner's My courses (null), one of the owner's private
 * folders, or a team folder the mover can add to. Moving needs manage access
 * (the owner, or an organization owner).
 */
export async function moveCourse(user: Actor, courseId: string, folderId: string | null) {
  assertEditor(user);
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
  return { title: course.title };
}

/** Check that this person may put a new course of theirs in a folder. */
export async function assertCanAddTo(user: Actor, folderId: string) {
  const f = await prisma.folder.findUnique({ where: { id: folderId }, select: { kind: true, ownerId: true } });
  if (!f || !atLeast(await folderAccess(user, folderId), "edit") || (f.kind === "PRIVATE" && f.ownerId !== user.id)) throw new AccessError("You can't add courses to that folder.");
}

/** Folders a course can be moved to, for the Move dialog. */
export async function moveTargets(user: Actor, courseId: string) {
  await requireCourse(user, courseId, "manage");
  const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { ownerId: true } });
  const all = await prisma.folder.findMany({ select: { id: true, name: true, kind: true, parentId: true, ownerId: true }, orderBy: { name: "asc" } });
  const out = [];
  for (const f of all) {
    if (f.kind === "PRIVATE" && f.ownerId !== course.ownerId) continue;
    if (atLeast(await folderAccess(user, f.id), "edit")) out.push({ id: f.id, name: f.name, kind: f.kind, parentId: f.parentId });
  }
  return out;
}

export interface CourseSharing {
  title: string;
  owner: { id: string; name: string; email: string };
  visibility: "PRIVATE" | "ORG";
  shares: { userId: string; name: string; email: string; level: Grant }[];
  /** Access that comes from the course's team folder (read-only here; change it on the folder). */
  folder: { id: string; name: string; members: number; everyone: Grant | null } | null;
  canManage: boolean;
  orgName: string;
}

export async function courseSharing(user: Actor, courseId: string): Promise<CourseSharing> {
  const level = await requireCourse(user, courseId, "view");
  const c = await prisma.course.findUniqueOrThrow({
    where: { id: courseId },
    include: { owner: { select: { id: true, name: true, email: true } }, shares: { include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } } },
  });
  const root = rootOf(await loadFolders(), c.folderId);
  const folder = root?.kind === "TEAM" ? await prisma.folder.findUnique({ where: { id: root.id }, select: { id: true, name: true, everyone: true, _count: { select: { members: true } } } }) : null;
  const org = await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { name: true } });
  return {
    title: c.title,
    owner: c.owner,
    visibility: c.visibility,
    shares: c.shares.map((s) => ({ userId: s.userId, name: s.user.name, email: s.user.email, level: s.level })),
    folder: folder ? { id: folder.id, name: folder.name, members: folder._count.members, everyone: folder.everyone } : null,
    canManage: level === "manage",
    orgName: org?.name || "your organization",
  };
}

/** Share a course with a person (EDIT or VIEW), or stop sharing it (null). */
export async function shareCourse(user: Actor, courseId: string, userId: string, level: Grant | null) {
  assertEditor(user);
  await requireCourse(user, courseId, "manage");
  const course = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { ownerId: true, title: true } });
  if (userId === course.ownerId) throw new Error("The owner always has full access.");
  const person = await prisma.user.findFirst({ where: { id: userId, ...(await activeMemberWhere()) }, select: { id: true, name: true } });
  if (!person) throw new Error("That person isn't an active member.");
  if (level === null) {
    await prisma.courseShare.deleteMany({ where: { courseId, userId } });
    await audit(user, "course.unshared", { type: "course", id: courseId, label: course.title }, { with: person.name });
  } else {
    if (!isGrant(level)) throw new Error("Choose edit or view access.");
    const before = await prisma.courseShare.findUnique({ where: { courseId_userId: { courseId, userId } }, select: { level: true } });
    await prisma.courseShare.upsert({ where: { courseId_userId: { courseId, userId } }, create: { courseId, userId, level, sharedById: user.id }, update: { level } });
    if (before?.level !== level && userId !== user.id) {
      const { notify } = await import("./notify");
      await notify([userId], { kind: "course-shared", title: `${user.name} shared “${course.title}” with you`, body: level === "EDIT" ? "You can edit it." : "You can view it.", href: `/courses/${courseId}` });
    }
    await audit(user, "course.shared", { type: "course", id: courseId, label: course.title }, { with: person.name, level });
  }
  return { title: course.title, person: person.name };
}

/** PRIVATE: only the owner, people it's shared with and its team folder. ORG: everyone in the organization. */
export async function setVisibility(user: Actor, courseId: string, visibility: "PRIVATE" | "ORG") {
  assertEditor(user);
  await requireCourse(user, courseId, "manage");
  if (visibility !== "PRIVATE" && visibility !== "ORG") throw new Error("Choose private or everyone.");
  const c = await prisma.course.update({ where: { id: courseId }, data: { visibility } });
  await audit(user, "course.visibility", { type: "course", id: courseId, label: c.title }, { visibility });
  return { title: c.title };
}

/** Active members, for the share pickers. */
export async function listMembers() {
  const ms = await prisma.membership.findMany({ where: { disabledAt: null, user: { disabledAt: null } }, select: { role: true, user: { select: { id: true, name: true, email: true } } } });
  return ms.map((m) => ({ ...m.user, role: m.role })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * A copy of a course for the person duplicating it: everything in the course
 * (lessons, blocks, theme, question banks, glossary), owned by them and private.
 * It goes in the same folder when they can add to it, otherwise My courses.
 * Review links, comments, live packages and sharing aren't copied.
 */
export async function duplicateCourse(user: SessionUser, courseId: string) {
  assertEditor(user);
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
  return { id, title };
}

/** Move a course to Deleted: nobody can open it, and its review links and live packages stop working, until it's restored. */
export async function deleteCourse(user: Actor, courseId: string, via?: string) {
  assertEditor(user);
  await requireCourse(user, courseId, "manage");
  const c = await prisma.course.update({ where: { id: courseId }, data: { deletedAt: new Date(), deletedById: user.id } });
  await prisma.shortcut.deleteMany({ where: { courseId } });
  await audit(user, "course.deleted", { type: "course", id: courseId, label: c.title }, via ? { via } : undefined);
  return { title: c.title };
}

export async function restoreCourse(user: Actor, courseId: string) {
  assertEditor(user);
  if ((await deletedCourseAccess(user, courseId)) !== "manage") throw new AccessError("Only the course's owner (or an organization owner) can restore it.");
  // Back where it was, unless its folder has gone (then My courses).
  const c = await prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { folderId: true } });
  const folderOk = !c.folderId || !!(await prisma.folder.findUnique({ where: { id: c.folderId }, select: { id: true } }));
  const r = await prisma.course.update({ where: { id: courseId }, data: { deletedAt: null, deletedById: null, ...(folderOk ? {} : { folderId: null }) } });
  await audit(user, "course.restored", { type: "course", id: courseId, label: r.title });
  return { title: r.title };
}

/** Delete a course for good (from the Deleted tab). Editor-only; not offered over MCP. */
export async function purgeCourse(user: Actor, courseId: string) {
  assertEditor(user);
  if ((await deletedCourseAccess(user, courseId)) !== "manage") throw new AccessError("Only the course's owner (or an organization owner) can delete it.");
  const c = await prisma.course.delete({ where: { id: courseId } });
  await audit(user, "course.purged", { type: "course", id: courseId, label: c.title });
}
