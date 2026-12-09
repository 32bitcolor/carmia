"use server";

import { requireCourse } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { readLiveCourse } from "@/lib/live-docs";
import { addComment, createReviewLink, listReviewLinks, refreshReviewLink, revokeReviewLink, setCommentStatus, setReviewComments } from "@/lib/reviews";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

export async function reviewLinksAction(courseId: string): Promise<Result<Awaited<ReturnType<typeof listReviewLinks>>>> {
  const user = await requireUser();
  try {
    await requireCourse(user, courseId, "edit"); // the links' URLs are secrets
    return { ok: true, data: await listReviewLinks(courseId) };
  } catch (e) {
    return fail(e);
  }
}

export async function createReviewLinkAction(courseId: string, opts: { title?: string; password?: string; expiresDays?: number }): Promise<Result<{ url: string }>> {
  const user = await requireUser();
  try {
    return { ok: true, data: await createReviewLink(user, courseId, opts) };
  } catch (e) {
    return fail(e);
  }
}

export async function reviewCommentsAction(linkId: string, on: boolean): Promise<Result> {
  const user = await requireUser();
  try {
    await setReviewComments(user, linkId, on);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function refreshReviewLinkAction(linkId: string): Promise<Result> {
  const user = await requireUser();
  try {
    await refreshReviewLink(user, linkId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function revokeReviewLinkAction(linkId: string): Promise<Result> {
  const user = await requireUser();
  try {
    await revokeReviewLink(user, linkId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** A team comment (new thread on a block, or a reply). */
export async function teamCommentAction(courseId: string, input: { body: string; parentId?: string; blockId?: string; lessonId?: string }): Promise<Result> {
  const user = await requireUser();
  if (user.role === "VIEWER" && !input.parentId) return { ok: false, error: "Viewers can reply but not start comments." };
  try {
    await requireCourse(user, courseId, "view");
    const course = input.blockId ? ((await readLiveCourse(courseId, user)) ?? undefined) : undefined;
    await addComment({ courseId, ...input, author: { name: user.name, email: user.email, userId: user.id }, snapshot: course });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function commentStatusAction(commentId: string, status: "OPEN" | "RESOLVED"): Promise<Result> {
  const user = await requireUser();
  try {
    await setCommentStatus(user, commentId, status);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
