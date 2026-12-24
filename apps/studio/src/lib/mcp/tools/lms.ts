import { z } from "zod";
import { LanguagesArg, OffsetArg, type ToolContext, ok } from "../shared";

export function registerLmsTools({ user, tool, assertCourse }: ToolContext) {
  /* LMS links (LTI 1.3): the course offered to connected LMSs; instructors add it from the LMS, grades go back. */
  const lmsOf = async (course_id: string, link_id: string) => {
    const { listLtiLinks } = await import("../../lti");
    const l = (await listLtiLinks(course_id)).find((x) => x.id === link_id);
    if (!l) throw new Error("That LMS link doesn't belong to this course.");
    return l;
  };
  const lmsOut = (l: Awaited<ReturnType<typeof import("../../lti").listLtiLinks>>[number]) => ({
    id: l.id,
    title: l.title,
    status: l.off ? "off" : "live",
    version: l.version,
    published_at: l.publishedAt,
    launches: l.launches,
    last_launch_at: l.lastLaunchAt,
    languages: l.languages,
    results: l.stats ? { learners: l.stats.sessions, finished: l.stats.completed + l.stats.passed + l.stats.failed, passed: l.stats.passed, failed: l.stats.failed, average_score: l.stats.avgScore } : null,
  });
  const checkLanguages = async (course_id: string, languages: string[]) => (await import("../../multilang")).checkLanguages(course_id, languages, (id) => assertCourse(id));
  const lmsConnections = async () => (await import("../../lti")).listPlatforms().then((ps) => ps.filter((p) => !p.disconnectedAt).map((p) => ({ name: p.name, issuer: p.issuer, launches: p.launches, last_launch_at: p.lastLaunchAt })));

  tool(
    "list_lms_links",
    {
      title: "List LMS links (LTI)",
      description:
        "The course's LMS links (LTI 1.3) and the LMSs connected to this Carmia. An LMS link offers the course to every connected LMS (Moodle, Canvas, Blackboard, Brightspace and others): instructors add it from inside the LMS with no package, learners launch it there and grades go to the LMS gradebook. Returns each link's status (live, off), published version, launches and summary results, plus connected_lms (an owner connects one in Admin → LMS connections).",
      inputSchema: { course_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listLtiLinks } = await import("../../lti");
      const connected = await lmsConnections();
      return ok({ links: (await listLtiLinks(course_id)).map(lmsOut), connected_lms: connected }, connected.length ? undefined : "No LMS is connected yet: an owner connects one in Admin → LMS connections (a one-time registration link the LMS admin pastes in).");
    },
  );

  tool(
    "offer_course_to_lms",
    {
      title: "Offer course to LMSs (LTI)",
      description:
        "Offer the course, as it is now, to every connected LMS over LTI 1.3. Instructors then add it from the LMS (an external tool activity, then Select content); learners open it there, their progress is kept here and their grade (score out of 100) goes to the LMS gradebook. Later changes reach every LMS at once with publish_lms_link. A course needs only one live LMS link. Confirm with the user before offering a course.",
      inputSchema: { course_id: z.string(), title: z.string().max(120).optional(), languages: LanguagesArg },
    },
    async ({ course_id, title, languages }: { course_id: string; title?: string; languages?: string[] }) => {
      await assertCourse(course_id, "edit");
      const { createLtiLink, listLtiLinks } = await import("../../lti");
      const live = (await listLtiLinks(course_id)).find((l) => !l.off);
      if (live) return ok(lmsOut(live), "This course is already offered to LMSs. Call publish_lms_link to send them your latest changes (its languages argument changes the languages).");
      const l = await createLtiLink(user, course_id, title, languages?.length ? await checkLanguages(course_id, languages) : undefined);
      const connected = await lmsConnections();
      return ok(
        lmsOut(await lmsOf(course_id, l.id)),
        connected.length
          ? `Offered to ${connected.map((c) => c.name).join(", ")}. Instructors add it from the LMS: add the Carmia external tool, choose Select content, pick "${l.title}".`
          : "Offered, but no LMS is connected yet: an owner connects one in Admin → LMS connections.",
      );
    },
  );

  tool(
    "get_lms_link_results",
    {
      title: "Get LMS link results",
      description:
        "An LMS link's results for analysis: launches, learners, completion rate, average score, and one row per learner (name and email as the LMS sent them, status, progress 0..1, best score, started and last active). The same grade also went to the LMS gradebook. Survey answers are in get_survey_results.",
      inputSchema: { course_id: z.string(), link_id: z.string(), limit: z.number().int().min(1).max(1000).default(200), offset: OffsetArg },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, link_id, limit, offset }: { course_id: string; link_id: string; limit: number; offset: number }) => {
      await assertCourse(course_id);
      await lmsOf(course_id, link_id);
      const { shareResults } = await import("../../share-links");
      const r = await shareResults(user, link_id);
      return ok({
        status: r.status,
        launches: r.views,
        learners: r.learners,
        finished: r.finished,
        passed: r.passed,
        failed: r.failed,
        average_score: r.avgScore,
        average_progress: r.avgProgress,
        learner_rows: r.rows.slice(offset, offset + limit).map((x) => ({ name: x.name, ...(r.showsEmails && { email: x.email }), status: x.status, progress: x.progress, score: x.score, version: x.version, started_at: x.startedAt, last_active_at: x.lastActiveAt })),
        truncated: r.rows.length > offset + limit,
        ...(r.rows.length > offset + limit && { next_offset: offset + limit }),
      });
    },
  );

  tool(
    "publish_lms_link",
    { title: "Publish LMS link update", description: "Publish the course as it is now to an LMS link: learners in every connected LMS get it at their next launch, keeping their progress. Translations published with it are updated from their current text too; languages changes which ones ([] for this course's language only). Validate the course first.", inputSchema: { course_id: z.string(), link_id: z.string(), languages: LanguagesArg } },
    async ({ course_id, link_id, languages }: { course_id: string; link_id: string; languages?: string[] }) => {
      await assertCourse(course_id, "edit");
      if ((await lmsOf(course_id, link_id)).off) throw new Error("That LMS link is turned off. Offer the course again with offer_course_to_lms.");
      const { publishLivePackage } = await import("../../live-packages");
      const r = await publishLivePackage(user, link_id, languages ? await checkLanguages(course_id, languages) : undefined);
      return ok({ version: r.version, languages: r.languages }, `Published version ${r.version}.`);
    },
  );

  tool(
    "turn_off_lms_link",
    {
      title: "Turn off LMS link",
      description: "Withdraw an LMS link: LMS activities that use it no longer open the course (learners are told it was withdrawn) and it leaves the instructors' picker. Results and grades already sent stay. Cannot be undone; offer the course again for a new link. Confirm with the user first.",
      inputSchema: { course_id: z.string(), link_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      await lmsOf(course_id, link_id);
      const { revokeLivePackage } = await import("../../live-packages");
      await revokeLivePackage(user, link_id);
      return ok({ link_id, turned_off: true });
    },
  );

  tool(
    "get_survey_results",
    {
      title: "Get survey results",
      description: "Anonymous responses to the course's Survey blocks, from its share links, live packages and LMS links: per question, a tally (scale points, faces or options), the average for scale and sentiment, and written answers.",
      inputSchema: { course_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { surveyResults } = await import("../../surveys");
      const r = await surveyResults(course_id);
      return ok(r, r.length ? undefined : "No survey responses yet. Responses arrive through live packages, share links and LMS links once learners submit a Survey block.");
    },
  );

  tool(
    "get_question_results",
    {
      title: "Get question results",
      description:
        "How learners did on each knowledge check and quiz question, from the course's share links, live packages and LMS links, anonymous. Per question: learners, answers, the share right on the first try and eventually, the most-picked wrong answer, and how many were certain but wrong. Sorted most-missed first. Use it to recommend improvements: a low first-try rate with one dominant wrong answer usually means the content or the question is misleading. link_id narrows it to one share link or package (ids from list_live_packages / list_share_links).",
      inputSchema: { course_id: z.string(), link_id: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, link_id }: { course_id: string; link_id?: string }) => {
      await assertCourse(course_id);
      const { questionResults } = await import("../../question-results");
      const r = await questionResults(course_id, link_id);
      const pct = (n: number) => Math.round(n * 100);
      const questions = r.questions.map((q) => ({ ...q, firstTry: pct(q.firstTry), eventually: pct(q.eventually), ...(q.topWrong && { topWrong: { ...q.topWrong, ofWrong: pct(q.topWrong.ofWrong) } }) }));
      return ok({ ...r, questions, note: "firstTry, eventually and topWrong.ofWrong are percentages." }, r.questions.length ? undefined : "No answers yet. They arrive through share links, live packages and LMS links once learners answer knowledge checks or quiz questions.");
    },
  );

}
