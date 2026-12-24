import "server-only";
import { audit } from "./audit";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { findImageUsage } from "./image-usage";
import { courseNamer, type NamedCourses } from "./named-courses";

/**
 * Deleted captures: a screen or a whole collection goes to Deleted, as courses do, and can be restored for 30 days.
 * Everything else that reads captures leaves them out by itself (lib/org-scope-map.ts); only the queries here ask for
 * them. Pictures saved from a screen are files of their own: courses keep them whatever happens to the screen.
 */
export const CAPTURE_TRASH_DAYS = 30;
type Actor = { id: string; name: string; role: string };
export class CaptureTrashError extends Error {}

const may = (user: Actor, createdById: string) => user.role === "OWNER" || (user.role !== "VIEWER" && createdById === user.id);
const NOT_YOURS = "Only an owner or the person who made this can do that.";
const IN_TRASH = { deletedAt: { not: null } } as const;

/** What deleting these would touch: how many screens, and the courses showing pictures taken from them (those this person can't open are only counted). */
export async function captureUses(user: Pick<SessionUser, "id" | "role">, where: { collectionId: string } | { id: string }): Promise<{ screens: number } & NamedCourses<{ id: string; title: string }>> {
  const caps = await prisma.webCapture.findMany({ where, select: { id: true } });
  const assets = await prisma.asset.findMany({ where: { captureId: { in: caps.map((c) => c.id) } }, select: { key: true } });
  const usage = await findImageUsage(assets.map((a) => `/assets/${a.key}`));
  const courses = new Map([...usage.values()].flat().map((u) => [u.courseId, u.courseTitle]));
  return { screens: caps.length, ...(await courseNamer(user))([...courses].map(([id, title]) => ({ id, title }))) };
}

export async function deleteCollection(user: Actor, id: string, via?: string): Promise<{ name: string; screens: number }> {
  const col = await prisma.webCaptureCollection.findUnique({ where: { id }, select: { name: true, createdById: true, _count: { select: { captures: { where: { deletedAt: null } } } } } });
  if (!col) throw new CaptureTrashError("That collection isn't there any more.");
  if (!may(user, col.createdById)) throw new CaptureTrashError(NOT_YOURS);
  await prisma.webCaptureCollection.update({ where: { id }, data: { deletedAt: new Date(), deletedById: user.id } });
  // The server may be going through its screens right now.
  await prisma.serverRecaptureRun.updateMany({ where: { collectionId: id, status: "running" }, data: { status: "canceled", note: `${user.name} deleted the collection.`, finishedAt: new Date() } });
  await audit(user, "webcapture.collection-deleted", { type: "capture-collection", id, label: col.name }, { screens: col._count.captures, ...(via && { via }) });
  return { name: col.name, screens: col._count.captures };
}

export async function deleteCapture(user: Actor, id: string, via?: string): Promise<{ name: string; position: number; collectionId: string }> {
  const cap = await prisma.webCapture.findUnique({ where: { id }, select: { name: true, position: true, collectionId: true, createdById: true } });
  if (!cap) throw new CaptureTrashError("That screen isn't there any more.");
  if (!may(user, cap.createdById)) throw new CaptureTrashError(NOT_YOURS);
  // The screens after it move up. It keeps its number, to go back to.
  await prisma.$transaction([
    prisma.webCapture.update({ where: { id }, data: { deletedAt: new Date(), deletedById: user.id } }),
    prisma.webCapture.updateMany({ where: { collectionId: cap.collectionId, position: { gt: cap.position } }, data: { position: { decrement: 1 } } }),
  ]);
  await audit(user, "webcapture.deleted", { type: "capture", id, label: cap.name }, via ? { via } : undefined);
  return cap;
}

export async function restoreCollection(user: Actor, id: string, via?: string): Promise<{ name: string }> {
  const col = await prisma.webCaptureCollection.findFirst({ where: { id, ...IN_TRASH }, select: { name: true, createdById: true, serverSchedule: true } });
  if (!col) throw new CaptureTrashError("That collection isn't in Deleted any more.");
  if (!may(user, col.createdById)) throw new CaptureTrashError(NOT_YOURS);
  // A schedule starts afresh: it doesn't make up for the time in Deleted the moment it's back.
  await prisma.webCaptureCollection.update({ where: { id, ...IN_TRASH }, data: { deletedAt: null, deletedById: null, ...(col.serverSchedule !== "off" && { serverScheduledAt: new Date() }) } });
  await audit(user, "webcapture.collection-undeleted", { type: "capture-collection", id, label: col.name }, via ? { via } : undefined);
  return { name: col.name };
}

export async function restoreCapture(user: Actor, id: string, via?: string): Promise<{ name: string; position: number; collectionId: string }> {
  const cap = await prisma.webCapture.findFirst({ where: { id, ...IN_TRASH }, select: { name: true, position: true, collectionId: true, createdById: true, collection: { select: { name: true, deletedAt: true } } } });
  if (!cap) throw new CaptureTrashError("That screen isn't in Deleted any more.");
  if (!may(user, cap.createdById)) throw new CaptureTrashError(NOT_YOURS);
  if (cap.collection.deletedAt) throw new CaptureTrashError(`Its collection, “${cap.collection.name}”, is deleted too. Restore that first.`);
  // Back in its own place (the end, if there are fewer screens now), and those after it move down again.
  const position = await prisma.$transaction(async (tx) => {
    const last = await tx.webCapture.findFirst({ where: { collectionId: cap.collectionId }, orderBy: { position: "desc" }, select: { position: true } });
    const at = Math.min(cap.position, (last?.position ?? 0) + 1);
    await tx.webCapture.updateMany({ where: { collectionId: cap.collectionId, position: { gte: at } }, data: { position: { increment: 1 } } });
    await tx.webCapture.update({ where: { id, ...IN_TRASH }, data: { deletedAt: null, deletedById: null, position: at } });
    return at;
  });
  await audit(user, "webcapture.undeleted", { type: "capture", id, label: cap.name }, via ? { via } : undefined);
  return { name: cap.name, position, collectionId: cap.collectionId };
}

/** For good, from Deleted. Not offered to assistants. */
export async function purgeCaptures(user: Actor, kind: "collection" | "screen", id: string): Promise<void> {
  const where = { id, ...IN_TRASH };
  const row = kind === "collection" ? await prisma.webCaptureCollection.findFirst({ where, select: { name: true, createdById: true } }) : await prisma.webCapture.findFirst({ where, select: { name: true, createdById: true } });
  if (!row) return;
  if (!may(user, row.createdById)) throw new CaptureTrashError(NOT_YOURS);
  if (kind === "collection") await prisma.webCaptureCollection.delete({ where });
  else await prisma.webCapture.delete({ where });
  await audit(user, "webcapture.purged", { type: kind === "collection" ? "capture-collection" : "capture", id, label: row.name });
}

export interface DeletedCaptures {
  kind: "collection" | "screen";
  id: string;
  name: string;
  /** A collection's screens, or the collection a screen was in. */
  detail: string;
  deletedAt: Date;
  /** Days until it's removed for good. */
  left: number;
  by: string;
}
/** What this person can restore, newest first. Empties what's been there for more than 30 days on the way. */
export async function listDeletedCaptures(user: Actor, now = new Date()): Promise<DeletedCaptures[]> {
  if (user.role === "VIEWER") return [];
  const old = { deletedAt: { lt: new Date(now.getTime() - CAPTURE_TRASH_DAYS * 86_400_000) } };
  await prisma.webCaptureCollection.deleteMany({ where: old });
  await prisma.webCapture.deleteMany({ where: old });
  const mine = user.role === "OWNER" ? {} : { createdById: user.id };
  const [cols, caps] = await Promise.all([
    prisma.webCaptureCollection.findMany({ where: { ...IN_TRASH, ...mine }, select: { id: true, name: true, deletedAt: true, deletedById: true, _count: { select: { captures: { where: { deletedAt: null } } } } } }),
    // Screens deleted by themselves; those of a deleted collection come back with it.
    prisma.webCapture.findMany({ where: { ...IN_TRASH, ...mine, collection: { deletedAt: null } }, select: { id: true, name: true, deletedAt: true, deletedById: true, collection: { select: { name: true } } } }),
  ]);
  const people = new Map((await prisma.user.findMany({ where: { id: { in: [...cols, ...caps].flatMap((r) => r.deletedById ?? []) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const base = (r: { id: string; name: string; deletedAt: Date | null; deletedById: string | null }) => ({ id: r.id, name: r.name, deletedAt: r.deletedAt!, left: Math.max(0, Math.ceil((+r.deletedAt! + CAPTURE_TRASH_DAYS * 86_400_000 - +now) / 86_400_000)), by: (r.deletedById && people.get(r.deletedById)) || "" });
  return [
    ...cols.map((c) => ({ kind: "collection" as const, detail: `${c._count.captures} screen${c._count.captures === 1 ? "" : "s"}`, ...base(c) })),
    ...caps.map((c) => ({ kind: "screen" as const, detail: `In “${c.collection.name}”`, ...base(c) })),
  ].sort((a, b) => +b.deletedAt - +a.deletedAt);
}
