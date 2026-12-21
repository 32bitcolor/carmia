"use server";

import { requireCourse } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import type { LmsStandard } from "@/lib/lms-export";
import { createLivePackage, listLivePackages, publishLivePackage, revokeLivePackage, setLivePackageOptions } from "@/lib/live-packages";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

export async function livePackagesAction(courseId: string): Promise<Result<Awaited<ReturnType<typeof listLivePackages>>>> {
  const user = await requireUser();
  try {
    await requireCourse(user, courseId, "view");
    return { ok: true, data: await listLivePackages(courseId) };
  } catch (e) {
    return fail(e);
  }
}

export async function createLivePackageAction(courseId: string, standard: LmsStandard, languages?: string[]): Promise<Result<{ id: string }>> {
  const user = await requireUser();
  try {
    return { ok: true, data: await createLivePackage(user, courseId, standard, undefined, languages) };
  } catch (e) {
    return fail(e);
  }
}

/** `languages`: change the translations published with the package (omit to keep them). */
export async function publishLivePackageAction(id: string, languages?: string[]): Promise<Result<{ version: number }>> {
  const user = await requireUser();
  try {
    return { ok: true, data: await publishLivePackage(user, id, languages) };
  } catch (e) {
    return fail(e);
  }
}

export async function revokeLivePackageAction(id: string): Promise<Result> {
  const user = await requireUser();
  try {
    await revokeLivePackage(user, id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function setLivePackageOptionsAction(id: string, opts: { notifyUpdates?: boolean; resetOnUpdate?: boolean }): Promise<Result> {
  const user = await requireUser();
  try {
    await setLivePackageOptions(user, id, opts);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
