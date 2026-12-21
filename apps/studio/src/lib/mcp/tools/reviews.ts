import { readCourse } from "@carmia/collab";
import { z } from "zod";
import { type ToolContext, ok } from "../shared";

export function registerReviewTools({ user, agent, tool, live, assertCourse }: ToolContext) {
  /* -------------------------------------------------------------- reviews */

  tool(
    "create_review_link",
    { title: "Create review link", description: "Share a snapshot of the course with reviewers (no account needed). They pin comments to blocks; read them with list_review_comments.", inputSchema: { course_id: z.string(), title: z.string().optional(), password: z.string().optional(), expires_days: z.number().int().min(1).max(365).optional() } },
    async ({ course_id, title, password, expires_days }: { course_id: string; title?: string; password?: string; expires_days?: number }) => {
      await assertCourse(course_id, "edit");
      const { createReviewLink } = await import("../../reviews");
      const r = await createReviewLink(user, course_id, { title, password, expiresDays: expires_days });
      return ok({ url: r.url, id: r.id, version: 1 }, "Send this link to reviewers. If you change the course, the link keeps showing this version until you publish the changes to it (update_review_link, or Share → Publish latest changes in the editor).");
    },
  );

  tool(
    "list_review_comments",
    { title: "List review comments", description: "Comment threads on a course (from review links and the team), with the block each is pinned to. Use them to revise the course, then resolve_comment. A reviewer's suggested wording comes as suggestion (text_id, current, suggested): apply it with apply_review_suggestion. format 'csv' returns every comment and reply as CSV text instead (Rise's Export comments), e.g. to hand to someone as a spreadsheet.", inputSchema: { course_id: z.string(), status: z.enum(["OPEN", "RESOLVED", "ALL"]).default("OPEN"), format: z.enum(["json", "csv"]).default("json") }, annotations: { readOnlyHint: true } },
    async ({ course_id, status, format }: { course_id: string; status: "OPEN" | "RESOLVED" | "ALL"; format?: "json" | "csv" }) => {
      await assertCourse(course_id);
      const { listComments, commentsCsv } = await import("../../reviews");
      if (format === "csv") return { content: [{ type: "text" as const, text: await commentsCsv(course_id, await live(course_id, (doc) => readCourse(doc)), status === "ALL" ? undefined : status) }] };
      const list = await listComments({ courseId: course_id, ...(status !== "ALL" && { status }) });
      return ok(list.map((c) => ({ id: c.id, status: c.status, block_id: c.blockId, lesson_id: c.lessonId, on: c.context, author: c.authorName, from_team: c.fromStudio, version: c.version, body: c.body, ...(c.suggestion && { suggestion: { text_id: c.suggestion.unit, current: c.suggestion.from, suggested: c.suggestion.to, applied: !!c.appliedAt } }), replies: c.replies.map((r) => ({ author: r.authorName, body: r.body })), via: c.link })));
    },
  );

  tool(
    "apply_review_suggestion",
    {
      title: "Apply review suggestion",
      description:
        "Apply a reviewer's suggested text (a comment with suggestion, from list_review_comments) to the course, the same as the Apply button in the editor's comments. On a translation it updates the translated text; on any other course it replaces the text in the block. The comment is resolved with a reply. If the text changed since the suggestion, the call fails unless force is true.",
      inputSchema: { comment_id: z.string(), force: z.boolean().default(false) },
    },
    async ({ comment_id, force }: { comment_id: string; force: boolean }) => {
      const { applySuggestion } = await import("../../reviews");
      const r = await applySuggestion(user, comment_id, { force });
      return ok({ applied: true, text_id: r.unit, text: r.text }, "Publish the change to the review link (update_review_link) so reviewers see it.");
    },
  );

  tool(
    "list_review_links",
    { title: "List review links", description: "The course's review links: title, URL, the version reviewers see, password or not, expiry, whether turned off, whether reviewers can comment, and how many comments each has.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listReviewLinks } = await import("../../reviews");
      return ok((await listReviewLinks(course_id)).map((l) => ({ id: l.id, title: l.title, url: l.revoked ? null : l.url, has_password: l.hasPassword, expires_at: l.expiresAt, turned_off: l.revoked, comments_off: l.commentsOff, version: l.version, updated_at: l.updatedAt, comments: l.comments })));
    },
  );

  tool(
    "update_review_link",
    { title: "Publish changes to a review link", description: "Publish the course as it is now to a review link as a new version (Review 360's versions). Reviewers see the new version straight away; earlier versions stay readable, and each comment records the version it was made on. Use it after revising the course from review comments.", inputSchema: { course_id: z.string(), link_id: z.string() } },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks, refreshReviewLink } = await import("../../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id && !l.revoked)) throw new Error("That review link doesn't belong to this course, or it's turned off. Use list_review_links.");
      const r = await refreshReviewLink(user, link_id);
      return ok({ link_id, version: r.version });
    },
  );

  tool(
    "list_source_content",
    {
      title: "List source content",
      description: "The course's source content (Rise's Source content): reference files the team attached for building the course from — policies, slide decks, transcripts, spreadsheets. Each has its name, size, how many characters of text were extracted, a note if some couldn't be read, and a short preview. Read one with get_source_content. Check this before writing a course that already has sources.",
      inputSchema: { course_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id: string }) => {
      const { listSources } = await import("../../source-content");
      const rows = await listSources(user, course_id);
      return ok(rows.map((r) => ({ id: r.id, name: r.name, size: r.size, chars: r.chars, ...(r.note && { note: r.note }), has_file: r.file, added_at: r.createdAt, preview: r.preview })));
    },
  );

  tool(
    "get_source_content",
    {
      title: "Get source content",
      description: "Read the text of one source file. Long documents come a slice at a time: pass next_offset back as offset to continue (null means you have it all). Build the course from this material and keep its facts; it's reference for you, not something to paste in verbatim.",
      inputSchema: { course_id: z.string(), source_id: z.string(), offset: z.number().int().min(0).optional(), max_chars: z.number().int().min(1000).max(100_000).optional().describe("Default 30000") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, source_id, offset, max_chars }: { course_id: string; source_id: string; offset?: number; max_chars?: number }) => {
      const { readSource } = await import("../../source-content");
      return ok(await readSource(user, course_id, source_id, { offset, maxChars: max_chars }));
    },
  );

  tool(
    "add_source_content",
    {
      title: "Add source content",
      description: "Attach text to the course as source content (for example the person's notes, a transcript, or a summary of a meeting they pasted), so it's kept with the course for the team and later sessions. Files are added in the editor (Source content).",
      inputSchema: { course_id: z.string(), name: z.string().min(1).max(200), text: z.string().min(1).max(1_000_000) },
    },
    async ({ course_id, name, text }: { course_id: string; name: string; text: string }) => {
      await assertCourse(course_id, "edit");
      const { addSourceText } = await import("../../source-content");
      const r = await addSourceText(user, course_id, name, text);
      return ok({ id: r.id, name: r.name, chars: r.chars });
    },
  );

  tool(
    "request_review",
    {
      title: "Request review",
      description: "Ask people to review a review link (Review 360's Request review): each email address gets its own invite link, emailed with your message and due date when the server can send email. They're reminded the day before the due date; you hear when each finishes and if the date passes. Returns each person's invite link (share it yourself if emailed is false). Confirm the addresses with the user first.",
      inputSchema: { course_id: z.string(), link_id: z.string(), emails: z.array(z.string()).min(1).max(50), message: z.string().max(2000).optional(), due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD") },
    },
    async ({ course_id, link_id, emails, message, due_date }: { course_id: string; link_id: string; emails: string[]; message?: string; due_date?: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks } = await import("../../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id && !l.revoked)) throw new Error("That review link doesn't belong to this course, or it's turned off. Use list_review_links.");
      const { requestReview } = await import("../../review-requests");
      const r = await requestReview(user, link_id, { emails, message, due: due_date });
      return ok({ email_configured: r.emailConfigured, invites: r.invites.map((i) => ({ email: i.email, url: i.url, emailed: i.emailed, ...(i.error && { error: i.error }) })) });
    },
  );

  tool(
    "list_review_requests",
    { title: "List review requests", description: "The people asked to review a link: status (invited, opened = reviewing, done, overdue), due date, how many comments each has left, and their invite link.", inputSchema: { course_id: z.string(), link_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks } = await import("../../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id)) throw new Error("That review link doesn't belong to this course. Use list_review_links.");
      const { listReviewRequests } = await import("../../review-requests");
      return ok((await listReviewRequests(link_id)).map((r) => ({ id: r.id, email: r.email, status: r.status, due_at: r.dueAt, emailed: !!r.emailedAt, opened_at: r.openedAt, done_at: r.doneAt, comments: r.comments, url: r.url })));
    },
  );

  tool(
    "set_review_comments",
    { title: "Turn review comments on or off", description: "Let reviewers on a review link add comments, or stop them (Rise's Disable comments). With comments off they can still open the link and read the existing conversation.", inputSchema: { course_id: z.string(), link_id: z.string(), on: z.boolean() } },
    async ({ course_id, link_id, on }: { course_id: string; link_id: string; on: boolean }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks, setReviewComments } = await import("../../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id)) throw new Error("That review link doesn't belong to this course. Use list_review_links.");
      await setReviewComments(user, link_id, on);
      return ok({ link_id, comments_off: !on });
    },
  );

  tool(
    "revoke_review_link",
    { title: "Turn off review link", description: "Stop a review link working (its comments stay). Confirm with the user first.", inputSchema: { course_id: z.string(), link_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks, revokeReviewLink } = await import("../../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id)) throw new Error("That review link doesn't belong to this course. Use list_review_links.");
      await revokeReviewLink(user, link_id);
      return ok({ link_id, turned_off: true });
    },
  );

  tool(
    "add_comment",
    {
      title: "Add comment",
      description: "Leave a team comment on the course, pinned to a block (or a lesson), or reply to a thread. Use it to flag issues for the team to look at rather than changing content yourself. It appears in the editor's Comments panel, marked as from an AI assistant.",
      inputSchema: { course_id: z.string(), body: z.string().min(1).max(4000).describe("Plain text"), block_id: z.string().optional(), lesson_id: z.string().optional(), reply_to: z.string().optional().describe("A comment id from list_review_comments, to reply in its thread") },
    },
    async ({ course_id, body, block_id, lesson_id, reply_to }: { course_id: string; body: string; block_id?: string; lesson_id?: string; reply_to?: string }) => {
      if (user.role === "VIEWER" && !reply_to) throw new Error("Viewers can reply to comments but not start them.");
      await assertCourse(course_id, "view");
      const course = await live(course_id, (doc) => readCourse(doc));
      let lessonId = lesson_id;
      if (block_id) {
        const l = course.lessons.find((x) => x.blocks.some((b) => b.id === block_id));
        if (!l) throw new Error(`No block ${block_id} in this course.`);
        lessonId = l.id;
      } else if (lesson_id && !course.lessons.some((l) => l.id === lesson_id)) throw new Error(`No lesson ${lesson_id} in this course.`);
      const { addComment } = await import("../../reviews");
      const c = await addComment({ courseId: course_id, lessonId, blockId: block_id, parentId: reply_to, body, author: { name: `${agent} (AI) for ${user.name}`, userId: user.id }, snapshot: block_id ? course : undefined });
      return ok({ comment_id: c });
    },
  );

  tool(
    "resolve_comment",
    { title: "Resolve comment", description: "Mark a comment thread resolved (or reopen it), optionally replying first to say what changed.", inputSchema: { course_id: z.string(), comment_id: z.string(), reply: z.string().optional(), reopen: z.boolean().optional() } },
    async ({ course_id, comment_id, reply, reopen }: { course_id: string; comment_id: string; reply?: string; reopen?: boolean }) => {
      await assertCourse(course_id, "edit");
      const { addComment, setCommentStatus } = await import("../../reviews");
      if (reply) await addComment({ courseId: course_id, parentId: comment_id, body: reply, author: { name: `${agent} (AI) for ${user.name}`, userId: user.id } });
      await setCommentStatus(user, comment_id, reopen ? "OPEN" : "RESOLVED");
      return ok({ comment_id, status: reopen ? "OPEN" : "RESOLVED" });
    },
  );

}
