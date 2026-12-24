import { readCourse } from "@carmia/collab";
import { z } from "zod";
import { OffsetArg, type ToolContext, fail, ok, okList, page } from "../shared";

export function registerReviewTools({ user, agent, tool, live, assertCourse }: ToolContext) {
  /* -------------------------------------------------------------- reviews */

  tool(
    "create_review_link",
    { title: "Create review link", description: "Share a snapshot of the course with reviewers (no account needed). They pin comments to blocks; read them with list_review_comments.", inputSchema: { course_id: z.string(), title: z.string().optional(), password: z.string().min(8).max(200).optional(), expires_days: z.number().int().min(1).max(365).optional() } },
    async ({ course_id, title, password, expires_days }: { course_id: string; title?: string; password?: string; expires_days?: number }) => {
      await assertCourse(course_id, "edit");
      const { createReviewLink } = await import("../../reviews");
      const r = await createReviewLink(user, course_id, { title, password, expiresDays: expires_days });
      return ok({ url: r.url, id: r.id, version: 1 }, "Send this link to reviewers. If you change the course, the link keeps showing this version until you publish the changes to it (update_review_link, or Share → Publish latest changes in the editor).");
    },
  );

  tool(
    "list_review_comments",
    { title: "List review comments", description: "Comment threads on a course (from review links and the team), with the block each is pinned to. Use them to revise the course, then resolve_comment. A reviewer's suggested wording comes as suggestion (text_id, current, suggested): apply it with apply_review_suggestion. format 'csv' returns every comment and reply as CSV text instead, e.g. to hand to someone as a spreadsheet.", inputSchema: { course_id: z.string(), status: z.enum(["OPEN", "RESOLVED", "ALL"]).default("OPEN"), format: z.enum(["json", "csv"]).default("json"), limit: z.number().int().min(1).max(500).default(200).describe("Threads (json only)"), offset: OffsetArg }, annotations: { readOnlyHint: true } },
    async ({ course_id, status, format, limit, offset }: { course_id: string; status: "OPEN" | "RESOLVED" | "ALL"; format?: "json" | "csv"; limit: number; offset: number }) => {
      await assertCourse(course_id);
      const { listComments, commentsCsv } = await import("../../reviews");
      if (format === "csv") return { content: [{ type: "text" as const, text: await commentsCsv(course_id, await live(course_id, (doc) => readCourse(doc)), status === "ALL" ? undefined : status) }] };
      const list = await listComments({ courseId: course_id, ...(status !== "ALL" && { status }) });
      const p = page(list, offset, limit);
      return okList(p.items.map((c) => ({ id: c.id, status: c.status, block_id: c.blockId, lesson_id: c.lessonId, on: c.context, author: c.authorName, from_team: c.fromStudio, version: c.version, body: c.body, ...(c.suggestion && { suggestion: { text_id: c.suggestion.unit, current: c.suggestion.from, suggested: c.suggestion.to, applied: !!c.appliedAt } }), replies: c.replies.map((r) => ({ author: r.authorName, body: r.body })), via: c.link })), p.note);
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
    { title: "List review links", description: "The course's review links: title, URL (for people who can edit the course), the version reviewers see, password or not, expiry, whether turned off, whether reviewers can comment, and how many comments each has.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      const canEdit = await assertCourse(course_id, "edit").then(() => true, () => false);
      if (!canEdit) await assertCourse(course_id);
      const { listReviewLinks } = await import("../../reviews");
      return ok((await listReviewLinks(course_id)).map((l) => ({ id: l.id, title: l.title, url: l.revoked || !canEdit ? null : l.url, has_password: l.hasPassword, expires_at: l.expiresAt, turned_off: l.revoked, comments_off: l.commentsOff, version: l.version, updated_at: l.updatedAt, comments: l.comments })));
    },
  );

  tool(
    "update_review_link",
    { title: "Publish changes to a review link", description: "Publish the course as it is now to a review link as a new version. Reviewers see the new version straight away; earlier versions stay readable, and each comment records the version it was made on. Use it after revising the course from review comments.", inputSchema: { course_id: z.string(), link_id: z.string() } },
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
      description: "The course's source content: reference files the team attached for building the course from — policies, slide decks, transcripts, spreadsheets. Each has its name, size, how many characters of text were extracted, a note if some couldn't be read, and a short preview. Read one with get_source_content. Check this before writing a course that already has sources.",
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
    "check_against_source",
    {
      title: "Check a course against its source",
      description:
        "Finds what a source document requires (duties, prohibitions, deadlines, limits, who to tell, exceptions, consequences) and shows which of it the course leaves out, or gives a different figure, address or deadline for. Use it after writing or changing a course built from a policy, procedure or other source, and fix the course until everything left is something the person agreed to leave out. It compares words, not meaning: read each item yourself (it may be in the course in other words; and 'covered' doesn't prove it's put right). Checks every attached source, or one (source_id), or text you pass (source_text). Duties are recognized in English; figures and addresses in any language.",
      inputSchema: {
        course_id: z.string(),
        source_id: z.string().optional().describe("One attached source (list_source_content); default: all of them"),
        source_text: z.string().max(1_000_000).optional().describe("Check against this text instead of attached sources"),
        show: z.enum(["gaps", "all"]).default("gaps").describe("gaps: what's missing or only partly there. all: also what was found, and where"),
        offset: z.number().int().min(0).default(0),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, source_id, source_text, show, offset }: { course_id: string; source_id?: string; source_text?: string; show: "gaps" | "all"; offset: number }) => {
      const { checkCoverage, coursePieces } = await import("@carmia/quality");
      const { listSources, readSource } = await import("../../source-content");
      const course = await live(course_id, (doc) => readCourse(doc));
      const sources: { name: string; text: string; note?: string }[] = [];
      if (source_text) sources.push({ name: "The text you passed", text: source_text });
      else {
        const rows = (await listSources(user, course_id)).filter((r) => !source_id || r.id === source_id);
        if (!rows.length) return fail(source_id ? "This course has no source with that id. Use list_source_content." : "This course has no source content. Attach it (add_source_content), or pass source_text.");
        for (const r of rows) {
          // All of it: long documents come in slices.
          let text = "";
          for (let next: number | null = r.chars ? 0 : null; next !== null; ) {
            const part = await readSource(user, course_id, r.id, { offset: next, maxChars: 100_000 });
            text += part.text;
            next = part.next_offset;
          }
          sources.push({ name: r.name, text, note: r.note ?? undefined });
        }
      }
      const pieces = coursePieces(course);
      const LIMIT = 60;
      let left = LIMIT;
      let skip = offset;
      let more = false;
      const out = sources.map((s) => {
        const r = checkCoverage(s.text, pieces);
        const items = r.items.filter((i) => show === "all" || i.status !== "covered");
        const from = Math.min(skip, items.length);
        skip -= from;
        const page = items.slice(from, from + left);
        left -= page.length;
        if (from + page.length < items.length) more = true;
        return {
          source: s.name,
          ...(s.note ? { note: s.note } : {}),
          ...(!s.text ? { unreadable: "No text could be read from this file, so nothing in it was checked." } : {}),
          requirements: r.total,
          covered: r.covered,
          partly: r.partly,
          missing: r.missing,
          items: page.map((i) => ({ status: i.status, statement: i.statement, kinds: i.kinds, ...(i.section && { section: i.section }), ...(i.reason && { reason: i.reason }), ...(i.closest && { closest: { lesson: i.closest.lessonTitle, lesson_id: i.closest.lessonId, block_id: i.closest.blockId, says: i.closest.text } }) })),
        };
      });
      const [missing, partly, total] = [out.reduce((n, s) => n + s.missing, 0), out.reduce((n, s) => n + s.partly, 0), out.reduce((n, s) => n + s.requirements, 0)];
      return ok(
        { sources: out, ...(more ? { next_offset: offset + LIMIT } : {}) },
        !total ? "No requirements were recognized in the source. That can mean it has none, or that it isn't in English: read it yourself." : missing + partly ? `${missing} of ${total} requirements aren't in the course and ${partly} are only partly there or differ. Go through each: fix the course, or ask the person before leaving it out.` : `All ${total} requirements were found. The words match; read them once to check they're put right.`,
      );
    },
  );

  tool(
    "add_source_content",
    {
      title: "Add source content",
      description: "Attach source material to the course, so it's kept with it for the team and later sessions: text (the person's notes, a transcript, a meeting summary they pasted), or a file from a public https address (file_url: PDF, Word, PowerPoint, Excel, text, captions…; its text is extracted). People attach files of their own in the editor (Source content).",
      inputSchema: { course_id: z.string(), name: z.string().min(1).max(200).describe("With file_url: the file's name, with its extension"), text: z.string().min(1).max(1_000_000).optional(), file_url: z.string().url().optional() },
    },
    async ({ course_id, name, text, file_url }: { course_id: string; name: string; text?: string; file_url?: string }) => {
      await assertCourse(course_id, "edit");
      if (!text === !file_url) return fail("Give text or file_url, one of them.");
      const { addSourceFromUrl, addSourceText } = await import("../../source-content");
      const r = file_url ? await addSourceFromUrl(user, course_id, name, file_url) : await addSourceText(user, course_id, name, text!);
      return ok({ id: r.id, name: r.name, chars: r.chars, ...(r.note && { note: r.note }) });
    },
  );

  tool(
    "delete_source_content",
    { title: "Remove source content", description: "Remove a source file from the course, for everyone. The course itself doesn't change. It can't be undone: confirm with the user first.", inputSchema: { course_id: z.string(), source_id: z.string(), confirm_name: z.string().describe("The source's exact name, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ course_id, source_id, confirm_name }: { course_id: string; source_id: string; confirm_name: string }) => {
      await assertCourse(course_id, "edit");
      const { deleteSource, listSources } = await import("../../source-content");
      const s = (await listSources(user, course_id)).find((x) => x.id === source_id);
      if (!s) return fail("This course has no source with that id. Use list_source_content.");
      if (s.name !== confirm_name) return fail(`confirm_name doesn't match. The source is named "${s.name}".`);
      await deleteSource(user, course_id, source_id);
      return ok({ deleted: source_id });
    },
  );

  tool(
    "request_review",
    {
      title: "Request review",
      description: "Ask people to review a review link: each email address gets its own invite link, emailed with your message and due date when the server can send email. They're reminded the day before the due date; you hear when each finishes and if the date passes. Returns each person's invite link (share it yourself if emailed is false). Confirm the addresses with the user first.",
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
    "cancel_review_request",
    { title: "Cancel a review request", description: "Withdraw one person's request to review: they get no more reminders and their invite stops identifying them. The review link itself still works for anyone who has it (revoke_review_link turns it off), and their comments stay. Confirm with the user first.", inputSchema: { course_id: z.string(), link_id: z.string(), request_id: z.string().describe("From list_review_requests") }, annotations: { destructiveHint: true } },
    async ({ course_id, link_id, request_id }: { course_id: string; link_id: string; request_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks } = await import("../../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id)) throw new Error("That review link doesn't belong to this course. Use list_review_links.");
      const { cancelReviewRequest, listReviewRequests } = await import("../../review-requests");
      const r = (await listReviewRequests(link_id)).find((x) => x.id === request_id);
      if (!r) throw new Error("There's no such request on this link. Use list_review_requests.");
      await cancelReviewRequest(user, request_id);
      return ok({ canceled: request_id, email: r.email });
    },
  );

  tool(
    "set_review_comments",
    { title: "Turn review comments on or off", description: "Let reviewers on a review link add comments, or stop them. With comments off they can still open the link and read the existing conversation.", inputSchema: { course_id: z.string(), link_id: z.string(), on: z.boolean() } },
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
