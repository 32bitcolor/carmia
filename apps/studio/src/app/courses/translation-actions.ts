"use server";

import { requireCourse } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { listTranslations, setCourseLocale } from "@/lib/translations";
import { fail, type Result } from "@/lib/action-result";


export async function translationsAction(courseId: string): Promise<Result<NonNullable<Awaited<ReturnType<typeof listTranslations>>>>> {
  const user = await requireUser();
  try {
    await requireCourse(user, courseId, "view");
    const r = await listTranslations(user, courseId);
    return r ? { ok: true, data: r } : { ok: false, error: "That course doesn't exist." };
  } catch (e) {
    return fail(e);
  }
}

export async function setLocaleAction(courseId: string, locale: string): Promise<Result<string>> {
  const user = await requireUser();
  if (user.role === "VIEWER") return { ok: false, error: "Viewers can't change courses." };
  try {
    return { ok: true, data: await setCourseLocale(user, courseId, locale) };
  } catch (e) {
    return fail(e);
  }
}
