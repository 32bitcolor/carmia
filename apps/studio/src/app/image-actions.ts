"use server";

import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import * as lib from "@/lib/image-library";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

/** Editors and owners organize the library; viewers only look. */
async function organizer() {
  const user = await requireUser();
  if (user.role === "VIEWER") throw new Error("Viewers can't change the image library.");
  return user;
}
const done = () => revalidatePath("/images");

export async function organizeImagesAction(ids: string[], o: lib.Organize): Promise<Result<{ count: number }>> {
  try {
    await organizer();
    const count = await lib.organize(ids, o);
    done();
    return { ok: true, data: { count } };
  } catch (e) {
    return fail(e);
  }
}

export async function updateImageAction(id: string, p: { name?: string; alt?: string; labels?: string[]; folderId?: string | null }): Promise<Result> {
  try {
    await organizer();
    await lib.updateItem(id, p);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteImagesAction(ids: string[]): Promise<Result<{ deleted: number; inUse: number }>> {
  try {
    const user = await organizer();
    const r = await lib.deleteUnused(ids);
    if (r.deleted) await audit(user, "images.deleted", { type: "images", label: `${r.deleted} image${r.deleted === 1 ? "" : "s"}` }, r);
    done();
    return { ok: true, data: r };
  } catch (e) {
    return fail(e);
  }
}

export async function createFolderAction(name: string, parentId?: string | null): Promise<Result<{ id: string }>> {
  try {
    const user = await organizer();
    const f = await lib.createFolder(user, name, parentId);
    done();
    return { ok: true, data: { id: f.id } };
  } catch (e) {
    return fail(e);
  }
}

export async function renameFolderAction(id: string, name: string): Promise<Result> {
  try {
    await organizer();
    await lib.renameFolder(id, name);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function moveFolderAction(id: string, parentId: string | null): Promise<Result> {
  try {
    await organizer();
    await lib.moveFolder(id, parentId);
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteFolderAction(id: string): Promise<Result> {
  try {
    const user = await organizer();
    const f = await lib.deleteFolder(id);
    await audit(user, "images.folder-deleted", { type: "image-folder", id, label: f.name });
    done();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** For the editor's image picker: library images by words, folder, label and type (archived ones never). */
export async function pickLibraryImagesAction(f: { q?: string; folder?: string; label?: string; type?: string; limit?: number }): Promise<Result<{ items: import("@/lib/image-library-types").LibraryItem[]; total: number; folders: import("@/lib/image-library-types").FolderView[]; labels: { label: string; count: number }[] }>> {
  try {
    await requireUser();
    const { parseFilters } = await import("@/lib/image-library-types");
    const filters = parseFilters({ q: f.q, folder: f.folder === "archived" ? "all" : f.folder, label: f.label ? [f.label] : undefined, type: f.type, limit: String(f.limit ?? 60) });
    const r = await lib.loadLibrary(filters);
    return { ok: true, data: { items: r.items, total: r.total, folders: r.folders, labels: r.labels } };
  } catch (e) {
    return fail(e);
  }
}

/** Where an image is used, in courses the person can open. */
export async function imageUsageAction(src: string): Promise<Result<{ courseId: string; courseTitle: string; lessonTitle?: string; blockId?: string }[]>> {
  try {
    const user = await requireUser();
    const { accessibleCourses } = await import("@/lib/access");
    const { findImageUsage } = await import("@/lib/image-usage");
    const ids = [...(await accessibleCourses(user)).keys()];
    const uses = (await findImageUsage([src], ids)).get(src) ?? [];
    return { ok: true, data: uses.map(({ courseId, courseTitle, lessonTitle, blockId }) => ({ courseId, courseTitle, lessonTitle, blockId })) };
  } catch (e) {
    return fail(e);
  }
}
