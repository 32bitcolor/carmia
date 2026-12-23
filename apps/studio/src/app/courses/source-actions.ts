"use server";

import { requireUser } from "@/lib/auth";
import { deleteSource, listSources, readSource } from "@/lib/source-content";
import { errorText } from "@/lib/error-text";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const run = async <T,>(fn: () => Promise<T>): Promise<Result<T>> => {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    return { ok: false, error: errorText(e) };
  }
};

export async function listSourcesAction(courseId: string) {
  const user = await requireUser();
  return run(() => listSources(user, courseId));
}
export async function readSourceAction(courseId: string, id: string) {
  const user = await requireUser();
  return run(() => readSource(user, courseId, id, { maxChars: 100_000 }));
}
export async function deleteSourceAction(courseId: string, id: string) {
  const user = await requireUser();
  return run(() => deleteSource(user, courseId, id));
}
