/**
 * Who can do what with a course: the pure rules (no database), shared by
 * every check in the studio and unit-tested on their own.
 *
 *   none < view < edit < manage
 *
 * - Organization owners (role OWNER) manage every course.
 * - A course's owner manages it.
 * - Otherwise the best of: the organization (visibility ORG: Editors edit,
 *   Viewers view), a share with this person, and the course's team folder
 *   (its members, its "everyone" level, its owner).
 * - Nobody gets more than their role allows: Viewers at most view.
 * - Private folders give access only to their owner.
 */
export type Level = "none" | "view" | "edit" | "manage";
/** Organization roles, most to least access. */
export const ROLES = ["OWNER", "EDITOR", "VIEWER"] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (v: unknown): v is Role => (ROLES as readonly unknown[]).includes(v);
export type AccessLevel = "EDIT" | "VIEW";

const RANK: Record<Level, number> = { none: 0, view: 1, edit: 2, manage: 3 };
export const atLeast = (have: Level, need: Level) => RANK[have] >= RANK[need];
const best = (...ls: Level[]) => ls.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), "none" as Level);
const fromGrant = (g?: AccessLevel | null): Level => (g === "EDIT" ? "edit" : g === "VIEW" ? "view" : "none");
const roleCap = (role: Role): Level => (role === "VIEWER" ? "view" : "manage");
const cap = (l: Level, role: Role): Level => (RANK[l] > RANK[roleCap(role)] ? roleCap(role) : l);

export interface FolderNode {
  id: string;
  kind: "PRIVATE" | "TEAM";
  ownerId: string;
  parentId: string | null;
  everyone: AccessLevel | null;
  members: { userId: string; level: AccessLevel }[];
}

/** The top-level folder above (or at) a folder; sharing is set there. */
export function rootOf(folders: Map<string, FolderNode>, id: string | null | undefined): FolderNode | null {
  let f = id ? folders.get(id) : undefined;
  for (let i = 0; f && f.parentId && i < 32; i++) {
    const up = folders.get(f.parentId);
    if (!up) break;
    f = up;
  }
  return f ?? null;
}

/** A person's level on a folder (and so on the courses directly or indirectly inside it). */
export function folderLevel(user: { id: string; role: Role }, folders: Map<string, FolderNode>, id: string | null | undefined): Level {
  const root = rootOf(folders, id);
  if (!root) return "none";
  if (user.role === "OWNER") return "manage";
  if (root.ownerId === user.id) return cap("manage", user.role);
  if (root.kind === "PRIVATE") return "none";
  const member = root.members.find((m) => m.userId === user.id);
  return cap(best(fromGrant(member?.level), fromGrant(root.everyone)), user.role);
}

export interface CourseFacts {
  ownerId: string;
  visibility: "PRIVATE" | "ORG";
  folderId: string | null;
  /** This person's share on the course, if any. */
  share?: AccessLevel | null;
}

export function courseLevel(user: { id: string; role: Role }, c: CourseFacts, folders: Map<string, FolderNode>): Level {
  if (user.role === "OWNER") return "manage";
  if (c.ownerId === user.id) return cap("manage", user.role);
  const org: Level = c.visibility === "ORG" ? (user.role === "VIEWER" ? "view" : "edit") : "none";
  const root = rootOf(folders, c.folderId);
  // A team folder's managers edit the courses in it; managing a course (sharing, moving, deleting) stays with its owner.
  const folder = root?.kind === "TEAM" ? folderLevel(user, folders, c.folderId) : "none";
  return cap(best(org, fromGrant(c.share), folder === "manage" ? "edit" : folder), user.role);
}
