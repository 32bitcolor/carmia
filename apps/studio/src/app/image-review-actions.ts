"use server";

import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

export interface ImageUpdateView {
  id: string;
  imageName: string;
  fromSrc: string;
  toSrc: string;
  places: { lessonTitle?: string }[];
  status: string;
  createdAt: string;
}

/** A course's image updates (pending first), and whether this person can review them (course owner or organization owner). */
export async function imageReviewsAction(courseId: string): Promise<Result<{ canReview: boolean; updates: ImageUpdateView[] }>> {
  try {
    const user = await requireUser();
    const { courseAccess } = await import("@/lib/access");
    const level = await courseAccess(user, courseId);
    if (level === "none") return { ok: false, error: "Not found." };
    const rows = await prisma.courseImageUpdate.findMany({ where: { courseId, OR: [{ status: "pending" }, { reviewedAt: { gt: new Date(Date.now() - 7 * 86_400_000) } }] }, orderBy: [{ status: "asc" }, { createdAt: "asc" }] });
    return {
      ok: true,
      data: {
        canReview: level === "manage",
        // Pending first ("kept" and "reverted" sort after "pending" alphabetically, so order explicitly).
        updates: [...rows.filter((r) => r.status === "pending"), ...rows.filter((r) => r.status !== "pending")].map((r) => ({ id: r.id, imageName: r.imageName, fromSrc: r.fromSrc, toSrc: r.toSrc, places: r.places as { lessonTitle?: string }[], status: r.status, createdAt: r.createdAt.toISOString() })),
      },
    };
  } catch (e) {
    return fail(e);
  }
}

async function requireReviewer(updateOrCourse: { updateId?: string; courseId?: string }) {
  const user = await requireUser();
  const courseId = updateOrCourse.courseId ?? (await prisma.courseImageUpdate.findUniqueOrThrow({ where: { id: updateOrCourse.updateId! } })).courseId;
  const { courseAccess } = await import("@/lib/access");
  if ((await courseAccess(user, courseId)) !== "manage") throw new Error("Only the course's owner or an organization owner can review its image updates.");
  return user;
}

export async function keepImageAction(updateId: string): Promise<Result> {
  try {
    const user = await requireReviewer({ updateId });
    await (await import("@/lib/image-review")).keepImageUpdate(user, updateId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
export async function revertImageAction(updateId: string): Promise<Result> {
  try {
    const user = await requireReviewer({ updateId });
    await (await import("@/lib/image-review")).revertImageUpdate(user, updateId);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
export async function signOffImagesAction(courseId: string): Promise<Result<{ kept: number }>> {
  try {
    const user = await requireReviewer({ courseId });
    const kept = await (await import("@/lib/image-review")).signOffImages(user, courseId);
    return { ok: true, data: { kept } };
  } catch (e) {
    return fail(e);
  }
}
