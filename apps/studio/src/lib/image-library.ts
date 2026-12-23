import "server-only";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { activeOrgId } from "./org-context";
import { imageUsageIndex } from "./image-usage";
import { cleanLabels, type FolderView, type LibraryFilters, type LibraryItem } from "./image-library-types";

/**
 * The image library (docs/help/media.md): pictures saved from Carmia Capture screens and uploaded or imported
 * images in one list, organized in folders and with labels, with how fresh each one is. Organization-wide.
 */

const DAY = 86_400_000;

/** Every library item (filters applied in memory: the library is thousands of items, not millions). */
async function allItems(staleAfterDays: number): Promise<LibraryItem[]> {
  const now = Date.now();
  const [assets, usage] = await Promise.all([
    prisma.asset.findMany({ where: { mime: { startsWith: "image/" } }, select: { key: true, name: true, width: true, height: true, bytes: true, alt: true, labels: true, folderId: true, archivedAt: true, createdAt: true, uploader: { select: { name: true } }, captureVersion: true, capture: { select: { id: true, name: true, position: true, version: true, checkedAt: true, deletedAt: true, collection: { select: { id: true, name: true, deletedAt: true } } } } } }),
    imageUsageIndex(),
  ]);
  return assets.map((a) => {
    // A deleted screen has no page to link to (until it's restored).
    const c = a.capture && !a.capture.deletedAt && !a.capture.collection.deletedAt ? a.capture : null;
    // A picture of a screen's latest version is as fresh as the last time the screen was compared with the app.
    const latest = !!c && (a.captureVersion ?? c.version) === c.version;
    const checked = latest && c.checkedAt && c.checkedAt > a.createdAt ? c.checkedAt : a.createdAt;
    const ageDays = (now - checked.getTime()) / DAY;
    return {
      id: `i:${a.key}`,
      kind: a.capture ? "screenshot" : "image",
      name: a.name.replace(/\.(webp|png|jpe?g|gif|svg)$/i, ""),
      src: `/assets/${a.key}`,
      width: a.width ?? 0,
      height: a.height ?? 0,
      bytes: a.bytes,
      alt: a.alt,
      labels: a.labels,
      folderId: a.folderId,
      archived: !!a.archivedAt,
      addedAt: a.createdAt.toISOString(),
      addedBy: a.uploader.name,
      checkedAt: checked.toISOString(),
      ageDays,
      stale: ageDays > staleAfterDays,
      courses: usage.get(`/assets/${a.key}`)?.size ?? 0,
      ...(c && { capture: { id: c.id, href: `/captures/${c.collection.id}/${c.id}`, name: `${c.collection.name} · Screen ${c.position}: ${c.name}`, collection: c.collection.name, version: a.captureVersion ?? c.version, latest: c.version } }),
    };
  });
}

function matches(it: LibraryItem, f: LibraryFilters, now: number): boolean {
  if (f.folder === "archived" ? !it.archived : it.archived) return false;
  if (f.folder === "unfiled" && it.folderId) return false;
  if (f.folder !== "all" && f.folder !== "unfiled" && f.folder !== "archived" && it.folderId !== f.folder) return false;
  if (f.type === "screenshots" && it.kind !== "screenshot") return false;
  if (f.type === "images" && it.kind !== "image") return false;
  for (const l of f.labels) if (!it.labels.some((x) => x.toLowerCase() === l.toLowerCase())) return false;
  if (f.added) {
    const days = (now - Date.parse(it.addedAt)) / DAY;
    if (f.added === "older" ? days < 365 : days > Number(f.added)) return false;
  }
  if (f.fresh === "stale" && !it.stale) return false;
  if (f.fresh === "fresh" && it.stale) return false;
  if (f.usage === "used" && !it.courses) return false;
  if (f.usage === "unused" && it.courses) return false;
  if (f.q) {
    const hay = [it.name, it.alt, ...it.labels, it.capture?.name ?? "", it.addedBy].join(" \u0000 ").toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

const SORT: Record<LibraryFilters["sort"], (a: LibraryItem, b: LibraryItem) => number> = {
  added: (a, b) => b.addedAt.localeCompare(a.addedAt),
  "added-asc": (a, b) => a.addedAt.localeCompare(b.addedAt),
  stalest: (a, b) => b.ageDays - a.ageDays,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  size: (a, b) => b.bytes - a.bytes,
};

export async function loadLibrary(f: LibraryFilters) {
  const org = await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { staleAfterDays: true } });
  const staleAfterDays = org?.staleAfterDays ?? 90;
  const [items, folders] = await Promise.all([allItems(staleAfterDays), prisma.imageFolder.findMany({ orderBy: { name: "asc" } })]);
  const now = Date.now();
  const live = items.filter((i) => !i.archived);
  const counts = new Map<string, number>();
  for (const i of live) if (i.folderId) counts.set(i.folderId, (counts.get(i.folderId) ?? 0) + 1);
  const labelCounts = new Map<string, { label: string; count: number }>();
  for (const i of live)
    for (const l of i.labels) {
      const k = l.toLowerCase();
      const e = labelCounts.get(k) ?? { label: l, count: 0 };
      e.count++;
      labelCounts.set(k, e);
    }
  const hits = items.filter((i) => matches(i, f, now)).sort(SORT[f.sort]);
  return {
    items: hits.slice(0, f.limit),
    total: hits.length,
    staleAfterDays,
    totals: { all: live.length, unfiled: live.filter((i) => !i.folderId).length, archived: items.length - live.length, stale: live.filter((i) => i.stale).length, unused: live.filter((i) => !i.courses).length },
    folders: folders.map<FolderView>((x) => ({ id: x.id, name: x.name, parentId: x.parentId, count: counts.get(x.id) ?? 0 })),
    labels: [...labelCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
  };
}

/* ------------------------------------------------------------ organizing */

/** Image ids ("i:<asset key>") → asset keys. */
const assetKeys = (ids: string[]) => ids.slice(0, 1000).flatMap((id) => (id.startsWith("i:") ? [id.slice(2)] : []));

export type Organize = { folderId?: string | null; addLabels?: string[]; removeLabels?: string[]; archived?: boolean };

/** Move, label, archive or restore items. */
export async function organize(ids: string[], o: Organize) {
  const assets = assetKeys(ids);
  if (o.folderId) await prisma.imageFolder.findUniqueOrThrow({ where: { id: o.folderId } }).catch(() => Promise.reject(new Error("That folder doesn't exist any more.")));
  const data = { ...(o.folderId !== undefined && { folderId: o.folderId }), ...(o.archived !== undefined && { archivedAt: o.archived ? new Date() : null }) };
  if (Object.keys(data).length) await prisma.asset.updateMany({ where: { key: { in: assets } }, data });
  if (o.addLabels?.length || o.removeLabels?.length) {
    const add = cleanLabels(o.addLabels ?? []);
    const remove = new Set((o.removeLabels ?? []).map((l) => l.toLowerCase()));
    const next = (cur: string[]) => cleanLabels([...cur.filter((l) => !remove.has(l.toLowerCase())), ...add]);
    for (const a of await prisma.asset.findMany({ where: { key: { in: assets } }, select: { key: true, labels: true } })) await prisma.asset.update({ where: { key: a.key }, data: { labels: next(a.labels) } });
  }
  return assets.length;
}

/** Rename an item, set its alt text, labels and folder. */
export async function updateItem(id: string, p: { name?: string; alt?: string; labels?: string[]; folderId?: string | null }) {
  const data = {
    ...(p.name !== undefined && { name: p.name.trim().slice(0, 180) || "Image" }),
    ...(p.alt !== undefined && { alt: p.alt.trim().slice(0, 500) }),
    ...(p.labels !== undefined && { labels: cleanLabels(p.labels) }),
    ...(p.folderId !== undefined && { folderId: p.folderId }),
  };
  const [key] = assetKeys([id]);
  if (!key) throw new Error("Unknown image.");
  const a = await prisma.asset.findUniqueOrThrow({ where: { key }, select: { name: true } });
  // Keep the file extension on uploads' names.
  const ext = /\.[a-z0-9]+$/i.exec(a.name)?.[0] ?? "";
  await prisma.asset.update({ where: { key }, data: { ...data, ...(data.name && { name: data.name + ext }) } });
}

/** Delete images that no course uses. Returns how many were deleted, and how many were kept because they're in use. */
export async function deleteUnused(ids: string[]) {
  const assets = assetKeys(ids);
  const usage = await imageUsageIndex();
  const unused = assets.filter((k) => !usage.has(`/assets/${k}`));
  await prisma.asset.deleteMany({ where: { key: { in: unused } } });
  return { deleted: unused.length, inUse: assets.length - unused.length };
}

/* --------------------------------------------------------------- folders */

export async function createFolder(user: SessionUser, name: string, parentId?: string | null) {
  const n = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!n) throw new Error("Give the folder a name.");
  if (parentId) await prisma.imageFolder.findUniqueOrThrow({ where: { id: parentId } });
  if (await prisma.imageFolder.findFirst({ where: { parentId: parentId ?? null, name: { equals: n, mode: "insensitive" } } })) throw new Error(`There's already a folder called “${n}” here.`);
  return prisma.imageFolder.create({ data: { name: n, parentId: parentId ?? null, createdById: user.id } });
}

export async function renameFolder(id: string, name: string) {
  const n = name.replace(/\s+/g, " ").trim().slice(0, 80);
  if (!n) throw new Error("Give the folder a name.");
  return prisma.imageFolder.update({ where: { id }, data: { name: n } });
}

/** Move a folder under another (or to the top); never into itself or its own subfolders. */
export async function moveFolder(id: string, parentId: string | null) {
  for (let p = parentId; p; ) {
    if (p === id) throw new Error("A folder can't go inside itself.");
    p = (await prisma.imageFolder.findUnique({ where: { id: p }, select: { parentId: true } }))?.parentId ?? null;
  }
  return prisma.imageFolder.update({ where: { id }, data: { parentId } });
}

/** Delete a folder: its images and subfolders move up to its parent (nothing is deleted). */
export async function deleteFolder(id: string) {
  const f = await prisma.imageFolder.findUniqueOrThrow({ where: { id } });
  await prisma.$transaction([
    prisma.imageFolder.updateMany({ where: { parentId: id }, data: { parentId: f.parentId } }),
    prisma.asset.updateMany({ where: { folderId: id }, data: { folderId: f.parentId } }),
    prisma.imageFolder.delete({ where: { id } }),
  ]);
  return f;
}
