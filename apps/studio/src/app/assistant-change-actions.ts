"use server";

import type { CourseChange } from "@carmia/collab";
import { requireCourse } from "@/lib/access";
import { fail, type Result } from "@/lib/action-result";
import { type AssistantChangeInfo, claimChange, releaseChange, undoableChanges } from "@/lib/assistant-changes";
import { audit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";

/** What AI assistants changed in this course that can be undone, newest first. Editors only. */
export async function assistantChangesAction(courseId: string): Promise<Result<{ changes: AssistantChangeInfo[]; total: number }>> {
  try {
    await requireCourse(await requireUser(), courseId, "edit");
    return { ok: true, data: await undoableChanges(courseId) };
  } catch (e) {
    return fail(e);
  }
}

/** Take a change to undo it in the open editor. `null`: someone else just did. */
export async function claimAssistantChangeAction(courseId: string, id: string): Promise<Result<{ change: CourseChange } | null>> {
  try {
    const user = await requireUser();
    await requireCourse(user, courseId, "edit");
    const got = await claimChange(courseId, id, user.id);
    if (got) await audit(user, "course.assistant-change-undone", { type: "course", id: courseId }, { change: id, summary: got.summary });
    return { ok: true, data: got && { change: got.change } };
  } catch (e) {
    return fail(e);
  }
}

/** The editor couldn't undo it: offer it again. */
export async function releaseAssistantChangeAction(courseId: string, id: string): Promise<Result> {
  try {
    const user = await requireUser();
    await requireCourse(user, courseId, "edit");
    await releaseChange(courseId, id, user.id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
