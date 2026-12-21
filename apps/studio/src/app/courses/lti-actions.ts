"use server";

import { requireCourse } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { publishLivePackage, revokeLivePackage } from "@/lib/live-packages";
import { createLtiLink, listLtiLinks } from "@/lib/lti";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

async function assertLti(id: string) {
  const row = await prisma.livePackage.findUnique({ where: { id }, select: { standard: true } });
  if (row?.standard !== "lti") throw new Error("That LMS link doesn't exist.");
}

export async function ltiLinksAction(courseId: string): Promise<Result<{ links: Awaited<ReturnType<typeof listLtiLinks>>; platforms: number }>> {
  const user = await requireUser();
  try {
    await requireCourse(user, courseId, "view");
    return { ok: true, data: { links: await listLtiLinks(courseId), platforms: await prisma.ltiPlatform.count() } };
  } catch (e) {
    return fail(e);
  }
}

export async function createLtiLinkAction(courseId: string, languages?: string[]): Promise<Result> {
  try {
    await createLtiLink(await requireUser(), courseId, undefined, languages);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function publishLtiLinkAction(id: string, languages?: string[]): Promise<Result> {
  try {
    await assertLti(id);
    await publishLivePackage(await requireUser(), id, languages);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function turnOffLtiLinkAction(id: string): Promise<Result> {
  try {
    await assertLti(id);
    await revokeLivePackage(await requireUser(), id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
