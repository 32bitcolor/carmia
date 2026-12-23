"use client";

/** Server-side review data the editor shows beside the course: screenshot image updates and comments. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { imageReviewsAction, type ImageUpdateView } from "@/app/image-review-actions";
import type { ThreadComment } from "../../review/Thread";

/** Image updates (newer screens or edited images), waiting for review (or recently reviewed). */
export function useImageReview(courseId: string, openPanel: (open: boolean) => void) {
  const [imageReview, setImageReview] = useState<{ canReview: boolean; updates: ImageUpdateView[] } | null>(null);
  const loadImageReview = useCallback(() => {
    void imageReviewsAction(courseId).then((r) => r.ok && setImageReview(r.data!));
  }, [courseId]);
  useEffect(() => {
    loadImageReview();
    // From a notification: open the review straight away.
    if (new URLSearchParams(location.search).get("images") === "review") openPanel(true);
  }, [loadImageReview, openPanel]);
  const pendingImages = imageReview?.updates.filter((u) => u.status === "pending").length ?? 0;
  return { imageReview, loadImageReview, pendingImages };
}

/** The course's review comments, polled every 20 seconds, with open counts (overall and per block). */
export function useCourseComments(courseId: string) {
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const loadComments = useCallback(async () => {
    const r = await fetch(`/api/courses/${courseId}/comments`).catch(() => null);
    if (r?.ok) setComments((await r.json()).comments);
  }, [courseId]);
  useEffect(() => {
    void loadComments();
    const t = setInterval(loadComments, 20_000);
    return () => clearInterval(t);
  }, [loadComments]);
  const openComments = comments.filter((c) => c.status !== "RESOLVED").length;
  const commentCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of comments) if (c.blockId && c.status !== "RESOLVED") m[c.blockId] = (m[c.blockId] ?? 0) + 1;
    return m;
  }, [comments]);
  return { comments, loadComments, openComments, commentCounts };
}
