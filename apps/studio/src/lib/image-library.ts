import "server-only";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { activeOrgId } from "./org-context";
import { imageUsageIndex } from "./image-usage";
import { cleanLabels, type FolderView, type LibraryFilters, type LibraryItem } from "./image-library-types";

/**
 * The image library (docs/help/media.md): screenshots and uploaded or imported images in one
 * list, organized in folders and with labels, with how fresh each one is. Organization-wide.
 */

const DAY = 86_400_000;

/** Every library item (filters applied in memory: the library is thousands of items, not millions). */
async function allItems(staleAfterDays: number): Promise<LibraryItem[]> {
  const now = Date.now();
  const [recipes, versionKeys, usage] = await Promise.all([
    prisma.captureRecipe.findMany({ include: { versions: { orderBy: { version: "desc" }, select: { assetKey: true, createdAt: true } }, profile: { select: { id: true, name: true } }, createdBy: { select: { name: true } } } }),
    prisma.captureVersion.findMany({ select: { assetKey: true } }),
    imageUsageIndex(),
  ]);
  const captured = new Set(versionKeys.map((v) => v.assetKey));
  const assets = await prisma.asset.findMany({ where: { mime: { startsWith: "image/" } }, select: { key: true, name: true, width: true, height: true, bytes: true, alt: true, labels: true, folderId: true, archivedAt: true, createdAt: true, uploader: { select: { name: true } }, captureVersion: true, capture: { select: { id: true, name: true, position: true, version: true, collection: { select: { id: true, name: true } } } } } });
  const meta = new Map(assets.map((a) => [a.key, a]));
  const items: LibraryItem[] = [];
  for (const r of recipes) {
    const cur = r.versions[0];
    if (!cur) continue;
    const a = meta.get(cur.assetKey);
    const checked = r.checkedAt ?? cur.createdAt;
    const courses = new Set<string>();
    for (const v of r.versions) for (const c of usage.get(`/assets/${v.assetKey}`) ?? []) courses.add(c);
    const ageDays = (now - checked.getTime()) / DAY;
    items.push({
      id: `s:${r.id}`,
      kind: "screenshot",
      name: r.name,
      src: `/assets/${cur.assetKey}`,
      width: a?.width ?? 0,
      height: a?.height ?? 0,
      bytes: a?.bytes ?? 0,
      alt: r.alt,
      labels: r.labels,
      folderId: r.folderId,
      archived: !!r.archivedAt,
      addedAt: r.createdAt.toISOString(),
      addedBy: r.createdBy.name,
      updatedAt: cur.createdAt.toISOString(),
      checkedAt: checked.toISOString(),
      ageDays,
      stale: ageDays > staleAfterDays,
      courses: courses.size,
      app: { id: r.profile.id, name: r.profile.name },
      recipeId: r.id,
      versions: r.versions.length,
      url: r.url,
    });
  }
  for (const a of assets) {
    if (captured.has(a.key)) continue;
    const ageDays = (now - a.createdAt.getTime()) / DAY;
    items.push({
      id: `i:${a.key}`,
      kind: "image",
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
      updatedAt: a.createdAt.toISOString(),
      checkedAt: a.createdAt.toISOString(),
      ageDays,
      stale: ageDays > staleAfterDays,
      courses: usage.get(`/assets/${a.key}`)?.size ?? 0,
      ...(a.capture && {
        capture: { href: `/captures/${a.capture.collection.id}/${a.capture.id}`, name: `${a.capture.collection.name} · Screen ${a.capture.position}: ${a.capture.name}`, version: a.captureVersion ?? a.capture.version, latest: a.capture.version },
      }),
    });
  }
  return items;
}

function matches(it: LibraryItem, f: LibraryFilters, now: number): boolean {
  if (f.folder === "archived" ? !it.archived : it.archived) return false;
  if (f.folder === "unfiled" && it.folderId) return false;
  if (f.folder !== "all" && f.folder !== "unfiled" && f.folder !== "archived" && it.folderId !== f.folder) return false;
  if (f.type === "screenshots" && it.kind !== "screenshot") return false;
  if (f.type === "images" && it.kind !== "image") return false;
  if (f.app && it.app?.id !== f.app) return false;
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
    const hay = [it.name, it.alt, ...it.labels, it.url ?? "", it.app?.name ?? "", it.addedBy].join(" \u0000 ").toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

const SORT: Record<LibraryFilters["sort"], (a: LibraryItem, b: LibraryItem) => number> = {
  added: (a, b) => b.addedAt.localeCompare(a.addedAt),
  "added-asc": (a, b) => a.addedAt.localeCompare(b.addedAt),
  updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  stalest: (a, b) => b.ageDays - a.ageDays,
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
  size: (a, b) => b.bytes - a.bytes,
};

export async function loadLibrary(f: LibraryFilters) {
  const org = await prisma.orgSettings.findUnique({ where: { id: await activeOrgId() }, select: { staleAfterDays: true } });
  const staleAfterDays = org?.staleAfterDays ?? 90;
  const [items, folders, apps] = await Promise.all([allItems(staleAfterDays), prisma.imageFolder.findMany({ orderBy: { name: "asc" } }), prisma.captureProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })]);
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
    apps,
  };
}

/* ------------------------------------------------------------ organizing */

/** Split item ids into screenshot recipe ids and image asset keys. */
export function splitIds(ids: string[]) {
  const recipes: string[] = [];
  const assets: string[] = [];
  for (const id of ids.slice(0, 1000)) {
    if (id.startsWith("s:")) recipes.push(id.slice(2));
    else if (id.startsWith("i:")) assets.push(id.slice(2));
  }
  return { recipes, assets };
}

export type Organize = { folderId?: string | null; addLabels?: string[]; removeLabels?: string[]; archived?: boolean };

/** Move, label, archive or restore items. */
export async function organize(ids: string[], o: Organize) {
  const { recipes, assets } = splitIds(ids);
  if (o.folderId) await prisma.imageFolder.findUniqueOrThrow({ where: { id: o.folderId } }).catch(() => Promise.reject(new Error("That folder doesn't exist any more.")));
  const data = { ...(o.folderId !== undefined && { folderId: o.folderId }), ...(o.archived !== undefined && { archivedAt: o.archived ? new Date() : null }) };
  if (Object.keys(data).length) {
    await prisma.captureRecipe.updateMany({ where: { id: { in: recipes } }, data });
    await prisma.asset.updateMany({ where: { key: { in: assets } }, data });
  }
  if (o.addLabels?.length || o.removeLabels?.length) {
    const add = cleanLabels(o.addLabels ?? []);
    const remove = new Set((o.removeLabels ?? []).map((l) => l.toLowerCase()));
    const next = (cur: string[]) => cleanLabels([...cur.filter((l) => !remove.has(l.toLowerCase())), ...add]);
    for (const r of await prisma.captureRecipe.findMany({ where: { id: { in: recipes } }, select: { id: true, labels: true } })) await prisma.captureRecipe.update({ where: { id: r.id }, data: { labels: next(r.labels) } });
    for (const a of await prisma.asset.findMany({ where: { key: { in: assets } }, select: { key: true, labels: true } })) await prisma.asset.update({ where: { key: a.key }, data: { labels: next(a.labels) } });
  }
  return recipes.length + assets.length;
}

/** Rename an item, set its alt text, labels and folder. */
export async function updateItem(id: string, p: { name?: string; alt?: string; labels?: string[]; folderId?: string | null }) {
  const data = {
    ...(p.name !== undefined && { name: p.name.trim().slice(0, 180) || "Image" }),
    ...(p.alt !== undefined && { alt: p.alt.trim().slice(0, 500) }),
    ...(p.labels !== undefined && { labels: cleanLabels(p.labels) }),
    ...(p.folderId !== undefined && { folderId: p.folderId }),
  };
  if (id.startsWith("s:")) await prisma.captureRecipe.update({ where: { id: id.slice(2) }, data });
  else if (id.startsWith("i:")) {
    const a = await prisma.asset.findUniqueOrThrow({ where: { key: id.slice(2) }, select: { name: true } });
    // Keep the file extension on uploads' names.
    const ext = /\.[a-z0-9]+$/i.exec(a.name)?.[0] ?? "";
    await prisma.asset.update({ where: { key: id.slice(2) }, data: { ...data, ...(data.name && { name: data.name + ext }) } });
  } else throw new Error("Unknown image.");
}

/** Delete images that no course uses (screenshots: their recipe; the image files stay for history). Returns what was deleted and what was kept because it's in use. */
export async function deleteUnused(ids: string[]) {
  const { recipes, assets } = splitIds(ids);
  const usage = await imageUsageIndex();
  const keepAssets = assets.filter((k) => usage.has(`/assets/${k}`));
  const delAssets = assets.filter((k) => !usage.has(`/assets/${k}`));
  const rs = await prisma.captureRecipe.findMany({ where: { id: { in: recipes } }, include: { versions: { select: { assetKey: true } } } });
  const inUse = (r: (typeof rs)[number]) => r.versions.some((v) => usage.has(`/assets/${v.assetKey}`));
  const delRecipes = rs.filter((r) => !inUse(r));
  await prisma.asset.deleteMany({ where: { key: { in: delAssets } } });
  // A deleted screenshot's versions would otherwise reappear as plain images: archive them.
  await prisma.asset.updateMany({ where: { key: { in: delRecipes.flatMap((r) => r.versions.map((v) => v.assetKey)) } }, data: { archivedAt: new Date() } });
  await prisma.captureRecipe.deleteMany({ where: { id: { in: delRecipes.map((r) => r.id) } } });
  return { deleted: delAssets.length + delRecipes.length, inUse: keepAssets.length + (rs.length - delRecipes.length) };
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
    prisma.captureRecipe.updateMany({ where: { folderId: id }, data: { folderId: f.parentId } }),
    prisma.imageFolder.delete({ where: { id } }),
  ]);
  return f;
}
