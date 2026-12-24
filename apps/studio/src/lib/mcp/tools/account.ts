import { z } from "zod";
import { prisma } from "../../db";
import { PUBLIC_URL } from "../../public-url";
import { OffsetArg, type ToolContext, fail, ok, page } from "../shared";

const pct = (n: number | null) => (n === null ? null : Math.round(n * 100));

/** Who the assistant acts as, what needs their attention, and how their courses are doing. */
export function registerAccountTools({ user, agent, tool, assertCourse }: ToolContext) {
  tool(
    "get_account",
    {
      title: "Who you're acting as",
      description: "The person you act for (name, role, organization) and what this Carmia allows and has switched on: creating and editing, brand kits, format presets, AI voices, review link rules, email, connected LMSs, server recapture. Call it when a step depends on one of these, instead of finding out by trying.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const [{ orgSettings }, { canManageBrands }, { canEditPresets }, { ttsConfig }, { emailConfigured }, { serverRecaptureOn }] = await Promise.all([import("../../org"), import("../../brand-kits"), import("../../format-presets"), import("../../tts"), import("../../notify"), import("../../app-connections")]);
      const org = await orgSettings();
      const editor = user.role !== "VIEWER";
      const voices = ttsConfig();
      return ok({
        name: user.name,
        email: user.email,
        role: user.role.toLowerCase(),
        organization: org.name,
        acting_as: agent,
        can: { create_and_edit: editor, manage_brand_kits: await canManageBrands(user), change_format_presets: await canEditPresets(user), open_every_course: user.role === "OWNER" },
        ai_voices: voices.enabled ? voices.voices : false,
        review_links: org.reviewLinksEnabled ? { password_required: org.reviewLinkRequirePassword, ...(org.reviewLinkMaxDays > 0 && { longest_days: org.reviewLinkMaxDays }) } : false,
        email_works: emailConfigured().ok,
        connected_lms: await prisma.ltiPlatform.count({ where: { disconnectedAt: null } }),
        server_recapture: editor && (await serverRecaptureOn()),
        new_courses_are: org.defaultVisibility === "ORG" ? "open to everyone in the organization" : "private",
        images_stale_after_days: org.staleAfterDays,
        unread_notifications: await prisma.notification.count({ where: { userId: user.id, readAt: null } }),
        studio_url: PUBLIC_URL,
      });
    },
  );

  tool(
    "list_notifications",
    {
      title: "List notifications",
      description: "What needs the person's attention, newest first: review comments, finished or overdue reviews, courses shared with them, images to review, screens to recapture. Each has a link to where it's dealt with. Reading them here doesn't mark them read.",
      inputSchema: { unread_only: z.boolean().default(true), limit: z.number().int().min(1).max(100).default(30), offset: OffsetArg },
      annotations: { readOnlyHint: true },
    },
    async ({ unread_only, limit, offset }: { unread_only: boolean; limit: number; offset: number }) => {
      const rows = await prisma.notification.findMany({ where: { userId: user.id, ...(unread_only && { readAt: null }) }, orderBy: { createdAt: "desc" }, take: 1000 });
      const p = page(rows, offset, limit);
      return ok(
        { notifications: p.items.map((n) => ({ id: n.id, kind: n.kind, title: n.title, ...(n.body && { body: n.body }), ...(n.href && { url: `${PUBLIC_URL}${n.href}` }), at: n.createdAt.toISOString(), ...(!unread_only && { read: !!n.readAt }) })), ...(p.next_offset !== undefined && { next_offset: p.next_offset }) },
        rows.length ? p.note : unread_only ? "Nothing new." : "No notifications yet.",
      );
    },
  );

  tool(
    "mark_notifications_read",
    { title: "Mark notifications read", description: "Mark the person's notifications read: the ones given, or all. Do it when they ask, or once you've dealt with one for them.", inputSchema: { notification_ids: z.array(z.string()).min(1).max(1000).optional().describe("Default: all of them") } },
    async ({ notification_ids }: { notification_ids?: string[] }) => {
      const r = await prisma.notification.updateMany({ where: { userId: user.id, readAt: null, ...(notification_ids && { id: { in: notification_ids } }) }, data: { readAt: new Date() } });
      return ok({ marked_read: r.count });
    },
  );

  tool(
    "get_analytics",
    {
      title: "Get analytics",
      description:
        "How courses are doing across everything the person can open: totals, and each share link, live package and LMS link with its views, learners, completion rate and average score, the latest used first; and Training Decks presented live. Then look closer with get_share_results, get_lms_link_results, get_question_results or get_survey_results. presentation_id gives one presentation's live questions and how the room answered. Courses exported as ordinary LMS packages report only to their LMS.",
      inputSchema: { days: z.number().int().min(1).max(365).default(30).describe("The period for the recent figures"), course_id: z.string().optional().describe("Only this course"), presentation_id: z.string().optional(), limit: z.number().int().min(1).max(200).default(50), offset: OffsetArg },
      annotations: { readOnlyHint: true },
    },
    async ({ days, course_id, presentation_id, limit, offset }: { days: number; course_id?: string; presentation_id?: string; limit: number; offset: number }) => {
      if (presentation_id) {
        const p = await prisma.deckPresentation.findUnique({ where: { id: presentation_id }, select: { courseId: true, startedAt: true, course: { select: { title: true } } } });
        if (!p) return fail(`No presentation with id ${presentation_id}. get_analytics lists them.`);
        await assertCourse(p.courseId);
        const { checkpointResults } = await import("../../live-checkpoints");
        const questions = await checkpointResults(presentation_id);
        return ok({ presentation_id, course_id: p.courseId, course: p.course.title, started_at: p.startedAt.toISOString(), questions: questions.map((q) => ({ block_id: q.blockId, question: q.prompt, ...(q.multiple && { choose_all_that_apply: true }), answers: q.total, right: q.correct, choices: q.choices.map((c) => ({ text: c.text, correct: c.correct, picked: c.count })) })) }, questions.length ? undefined : "The room wasn't asked anything in this presentation.");
      }
      if (course_id) await assertCourse(course_id);
      const { analyticsOverview, presentations } = await import("../../analytics");
      const a = await analyticsOverview(user, days);
      const p = page(a.deliveries.filter((d) => !course_id || d.courseId === course_id), offset, limit);
      const shown = (await presentations(user)).filter((x) => !course_id || x.courseId === course_id);
      const t = a.totals;
      return ok(
        {
          ...(!course_id && { totals: { courses: t.courses, learners: t.learners, finished: t.finished, completion_percent: pct(t.completionRate), average_score: t.avgScore, survey_responses: t.surveyResponses }, [`last_${days}_days`]: { learners: t.recentLearners, survey_responses: t.recentSurveyResponses } }),
          deliveries: p.items.map((d) => ({ link_id: d.id, course_id: d.courseId, course: d.courseTitle, how: d.label, status: d.status, views: d.views, learners: d.learners, finished: d.finished, completion_percent: pct(d.completionRate), average_score: d.avgScore, last_active_at: d.lastActiveAt })),
          ...(p.next_offset !== undefined && { next_offset: p.next_offset }),
          presented_live: shown.slice(0, 30).map((x) => ({ presentation_id: x.id, course_id: x.courseId, course: x.courseTitle, presenter: x.presenter, started_at: x.startedAt, minutes: x.minutes, slides_shown: x.seen, slides: x.slides, questions: x.checkpoints, answers: x.answers })),
        },
        p.note,
      );
    },
  );
}
