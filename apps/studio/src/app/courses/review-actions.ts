"use server";

import { requireCourse } from "@/lib/access";
import { requireUser } from "@/lib/auth";
import { readLiveCourse } from "@/lib/live-docs";
import { cancelReviewRequest, listReviewRequests, requestReview } from "@/lib/review-requests";
import { prisma } from "@/lib/db";
import { addComment, createReviewLink, listReviewLinks, refreshReviewLink, revokeReviewLink, setCommentStatus, setReviewComments, applySuggestion } from "@/lib/reviews";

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

/** Apply a reviewer's suggested text (force: even though the text changed since). */
export async function applySuggestionAction(commentId: string, force = false): Promise<Result> {
  const user = await requireUser();
  try {
    await applySuggestion(user, commentId, { force });
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function requestReviewAction(linkId: string, input: { emails: string; message?: string; due?: string }): Promise<Result<Awaited<ReturnType<typeof requestReview>>>> {
  const user = await requireUser();
  try {
    return { ok: true, data: await requestReview(user, linkId, input) };
  } catch (e) {
    return fail(e);
  }
}

export async function reviewRequestsAction(linkId: string): Promise<Result<Awaited<ReturnType<typeof listReviewRequests>>>> {
  const user = await requireUser();
  try {
    const link = await prisma.reviewLink.findUniqueOrThrow({ where: { id: linkId }, select: { courseId: true } });
    await requireCourse(user, link.courseId, "edit"); // invite links are secrets
    return { ok: true, data: await listReviewRequests(linkId) };
  } catch (e) {
    return fail(e);
  }
}

export async function cancelReviewRequestAction(requestId: string): Promise<Result> {
  const user = await requireUser();
  try {
    await cancelReviewRequest(user, requestId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
