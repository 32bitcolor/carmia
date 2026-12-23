"use server";

import { requireUser } from "@/lib/auth";
import { createSnapshot, deleteSnapshot, listSnapshots, restoreSnapshot, type SnapshotInfo } from "@/lib/snapshots";
import { fail, type Result } from "@/lib/action-result";

const run = async <T,>(fn: () => Promise<T>): Promise<Result<T>> => {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    return fail(e);
  }
};

export async function listSnapshotsAction(courseId: string): Promise<Result<SnapshotInfo[]>> {
  const user = await requireUser();
  return run(() => listSnapshots(user, courseId));
}
export async function createSnapshotAction(courseId: string, name: string): Promise<Result<string>> {
  const user = await requireUser();
  return run(() => createSnapshot(user, courseId, name));
}
export async function restoreSnapshotAction(id: string): Promise<Result<void>> {
  const user = await requireUser();
  return run(() => restoreSnapshot(user, id));
}
export async function deleteSnapshotAction(id: string): Promise<Result<void>> {
  const user = await requireUser();
  return run(() => deleteSnapshot(user, id));
}
