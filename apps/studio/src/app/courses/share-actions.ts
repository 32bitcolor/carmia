"use server";

import { requireCourse } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { publishLivePackage, revokeLivePackage, setLivePackageOptions } from "@/lib/live-packages";
import { createShareLink, deleteShareLink, listShareLinks, updateShareLink, type ShareOptions } from "@/lib/share-links";
import { prisma } from "@/lib/db";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

/** Publish, turn off and update options are the live-package ones; this makes sure the id is a share link. */
async function assertShare(id: string) {
  const row = await prisma.livePackage.findUnique({ where: { id }, select: { standard: true } });
  if (row?.standard !== "web") throw new Error("That share link doesn't exist.");
}

export async function shareLinksAction(courseId: string): Promise<Result<Awaited<ReturnType<typeof listShareLinks>>>> {
  const user = await requireUser();
  try {
    await requireCourse(user, courseId, "view");
    return { ok: true, data: await listShareLinks(courseId) };
  } catch (e) {
    return fail(e);
  }
}

export async function createShareLinkAction(courseId: string, opts: ShareOptions & { languages?: string[] }): Promise<Result<{ id: string; url: string }>> {
  const user = await requireUser();
  try {
    return { ok: true, data: await createShareLink(user, courseId, opts) };
  } catch (e) {
    return fail(e);
  }
}

export async function updateShareLinkAction(id: string, opts: ShareOptions & { notifyUpdates?: boolean; resetOnUpdate?: boolean }): Promise<Result> {
  const user = await requireUser();
  try {
    const { notifyUpdates, resetOnUpdate, ...rest } = opts;
    await updateShareLink(user, id, rest);
    if (notifyUpdates !== undefined || resetOnUpdate !== undefined) await setLivePackageOptions(user, id, { notifyUpdates, resetOnUpdate });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** `languages`: change the translations published with the link (omit to keep them). */
export async function publishShareLinkAction(id: string, languages?: string[]): Promise<Result<{ version: number }>> {
  const user = await requireUser();
  try {
    await assertShare(id);
    return { ok: true, data: await publishLivePackage(user, id, languages) };
  } catch (e) {
    return fail(e);
  }
}

export async function turnOffShareLinkAction(id: string): Promise<Result> {
  const user = await requireUser();
  try {
    await assertShare(id);
    await revokeLivePackage(user, id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteShareLinkAction(id: string): Promise<Result> {
  const user = await requireUser();
  try {
    await deleteShareLink(user, id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
