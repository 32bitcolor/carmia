import { z } from "zod";
import { PUBLIC_URL } from "../../public-url";
import { type ToolContext, fail, ok } from "../shared";

export function registerFileReviewTools({ user, agent, tool }: ToolContext) {
  /* --------------------------------------------------------- file review */

  const fileReviews = () => import("../../file-reviews");
  const frOut = (f: Awaited<ReturnType<Awaited<ReturnType<typeof fileReviews>>["getFileReview"]>>) =>
    f && { file_review_id: f.id, title: f.title, kind: f.kind, url: f.url, shared_by: f.owner.name, version: f.version, has_password: f.hasPassword, expires_at: f.expiresAt, turned_off: f.revoked, comments_off: f.commentsOff, versions: f.versions.map((v) => ({ number: v.number, name: v.name, bytes: v.bytes, uploaded_at: v.createdAt })), studio_url: `${PUBLIC_URL}/review/files/${f.id}` };
  const withUpload = async <T,>(url: string, fn: (up: import("../../file-reviews").Upload) => Promise<T>) => {
    const { uploadFromUrl } = await fileReviews();
    const up = await uploadFromUrl(url);
    try {
      return await fn(up);
    } finally {
      const { rm } = await import("node:fs/promises");
      await rm(up.tmp, { force: true });
    }
  };

  tool(
    "share_file_for_review",
    {
      title: "Share a file for review",
      description:
        "Share a video (MP4, WebM), a PDF or an image (PNG, JPEG, WebP, GIF, up to 20 MB) for review on its own, outside a course, from a public https URL (up to 95 MB this way; bigger videos, up to 1 GB, can be uploaded in the studio). Returns the review link to send to reviewers: they open it without an account and comment at a moment in the video, or pinned to a spot on a PDF page or the image. The org's review-link rules apply (password required, longest expiry).",
      inputSchema: { url: z.string().url(), title: z.string().max(120).optional(), password: z.string().min(8).max(200).optional(), expires_days: z.number().int().min(1).max(365).optional() },
    },
    async ({ url, title, password, expires_days }: { url: string; title?: string; password?: string; expires_days?: number }) => {
      if (user.role === "VIEWER") return fail("Viewers can't share files for review.");
      const { createFileReview, getFileReview } = await fileReviews();
      const r = await withUpload(url, (up) => createFileReview(user, up, { title, password, expiresDays: expires_days }));
      return ok(frOut(await getFileReview(user, r.id)));
    },
  );

  tool(
    "list_file_reviews",
    { title: "List file reviews", description: "Files shared for review (videos, PDFs, images), newest feedback first: id, title, kind, current version, who shared it, whether the link is off or expired, and the open comment count.", inputSchema: {}, annotations: { readOnlyHint: true } },
    async () => {
      const { listFileReviews } = await fileReviews();
      return ok((await listFileReviews()).map((f) => ({ file_review_id: f.id, title: f.title, kind: f.kind, version: f.version, shared_by: f.owner.name, turned_off: f.revoked, expired: f.expired, open_comments: f.open.length, last_comment_at: f.latest })));
    },
  );

  tool(
    "get_file_review",
    {
      title: "Get file review",
      description:
        "A file review's link, settings, versions and comment threads. Each thread says where it is: `at` (video time, e.g. 1:23, and `timecode` in seconds), `page` (PDF) and `x`/`y` (0–1 across and down the page or image) for pins, plus the version it was made on. Use them to revise the file, then upload a new version with add_file_review_version and resolve_file_comment. format 'csv' returns every comment and reply as CSV text instead.",
      inputSchema: { file_review_id: z.string(), status: z.enum(["OPEN", "RESOLVED", "ALL"]).default("OPEN"), format: z.enum(["json", "csv"]).default("json") },
      annotations: { readOnlyHint: true },
    },
    async ({ file_review_id, status, format }: { file_review_id: string; status: "OPEN" | "RESOLVED" | "ALL"; format: "json" | "csv" }) => {
      const { getFileReview, listFileComments, fileCommentsCsv, timeLabel } = await fileReviews();
      const f = await getFileReview(user, file_review_id);
      if (!f) return fail("That file review doesn't exist. Use list_file_reviews.");
      if (format === "csv") return { content: [{ type: "text" as const, text: await fileCommentsCsv(f.id) }] };
      const threads = (await listFileComments(f.id)).filter((c) => status === "ALL" || c.status === status);
      return ok({
        ...frOut(f),
        comments: threads.map((c) => ({
          comment_id: c.id,
          author: c.authorName,
          from_team: c.fromStudio,
          body: c.body,
          status: c.status,
          version: c.version,
          ...(c.timecode != null && { at: timeLabel(c.timecode), timecode: c.timecode }),
          ...(c.page != null && { page: c.page }),
          ...(c.x != null && { x: Math.round(c.x * 1000) / 1000, y: Math.round(c.y! * 1000) / 1000 }),
          created_at: c.createdAt,
          replies: c.replies.map((r) => ({ comment_id: r.id, author: r.authorName, from_team: r.fromStudio, body: r.body, created_at: r.createdAt })),
        })),
      });
    },
  );

  tool(
    "add_file_review_version",
    { title: "Upload a new version for review", description: "Upload a new version of a file in review to the same link (from a public https URL). It must be the same kind of file. Reviewers see the new version; comments on earlier versions stay, tagged with their version.", inputSchema: { file_review_id: z.string(), url: z.string().url() } },
    async ({ file_review_id, url }: { file_review_id: string; url: string }) => {
      const { addFileReviewVersion } = await fileReviews();
      return ok({ file_review_id, version: await withUpload(url, (up) => addFileReviewVersion(user, file_review_id, up)) });
    },
  );

  tool(
    "add_file_comment",
    {
      title: "Comment on a file in review",
      description: "Leave a team comment on a file in review, or reply to a thread. Anchor it with `timecode` (seconds, videos), `page` (PDFs) and/or `x`/`y` (0–1 across and down the page or image) for a pin. It's marked as from an AI assistant.",
      inputSchema: { file_review_id: z.string(), body: z.string().min(1).max(4000), reply_to: z.string().optional().describe("A comment_id from get_file_review"), timecode: z.number().min(0).optional(), page: z.number().int().min(1).optional(), x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional() },
    },
    async ({ file_review_id, body, reply_to, timecode, page, x, y }: { file_review_id: string; body: string; reply_to?: string; timecode?: number; page?: number; x?: number; y?: number }) => {
      if (user.role === "VIEWER") return fail("Viewers can't comment.");
      const { addFileComment } = await fileReviews();
      const id = await addFileComment({ fileReviewId: file_review_id, parentId: reply_to, anchor: { timecode, page, x, y }, body, author: { name: `${agent} (AI) for ${user.name}`, userId: user.id } });
      return ok({ comment_id: id });
    },
  );

  tool(
    "resolve_file_comment",
    { title: "Resolve file comment", description: "Mark a file review comment thread resolved (or reopen it), optionally replying first to say what changed.", inputSchema: { file_review_id: z.string(), comment_id: z.string(), reply: z.string().optional(), reopen: z.boolean().optional() } },
    async ({ file_review_id, comment_id, reply, reopen }: { file_review_id: string; comment_id: string; reply?: string; reopen?: boolean }) => {
      const { addFileComment, setFileCommentStatus } = await fileReviews();
      if (reply) await addFileComment({ fileReviewId: file_review_id, parentId: comment_id, body: reply, author: { name: `${agent} (AI) for ${user.name}`, userId: user.id } });
      await setFileCommentStatus(user, comment_id, reopen ? "OPEN" : "RESOLVED");
      return ok({ comment_id, status: reopen ? "OPEN" : "RESOLVED" });
    },
  );

  tool(
    "update_file_review",
    {
      title: "Change a file review",
      description: "Change a file review's title, password (null removes it), expiry (expires_days from today; null for never), whether reviewers can comment, or turn the link off or back on. delete: true removes it with its files and comments (only the person who shared it or an organization owner).",
      inputSchema: { file_review_id: z.string(), title: z.string().max(120).optional(), password: z.string().min(8).max(200).nullable().optional(), expires_days: z.number().int().min(1).max(365).nullable().optional(), comments_off: z.boolean().optional(), turned_off: z.boolean().optional(), delete: z.boolean().optional() },
      annotations: { destructiveHint: true },
    },
    async (a: { file_review_id: string; title?: string; password?: string | null; expires_days?: number | null; comments_off?: boolean; turned_off?: boolean; delete?: boolean }) => {
      const { deleteFileReview, updateFileReview, getFileReview } = await fileReviews();
      if (a.delete) return (await deleteFileReview(user, a.file_review_id), ok({ file_review_id: a.file_review_id, deleted: true }));
      await updateFileReview(user, a.file_review_id, { title: a.title, password: a.password, expiresDays: a.expires_days, commentsOff: a.comments_off, on: a.turned_off === undefined ? undefined : !a.turned_off });
      return ok(frOut(await getFileReview(user, a.file_review_id)));
    },
  );

}
