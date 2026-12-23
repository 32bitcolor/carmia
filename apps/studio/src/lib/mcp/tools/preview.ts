import { readCourse, setCourseFields, setBlockDefaults } from "@carmia/collab";
import { lockViolations } from "@carmia/brand";
import { BlockDefaults, FORMATS, FormatPreset, type CourseInput, type Format } from "@carmia/schema";
import { z } from "zod";
import { importCourse } from "../../course-import";
import { safeFetch } from "../../net";
import { prisma } from "../../db";
import { audit } from "../../audit";
import { readLiveCourse } from "../../live-docs";
import { APP_MIME, PREVIEW_URI, previewAppHtml, previewCsp, previewPayload } from "../preview-app";
import { PUBLIC_URL } from "../../public-url";
import { ThemeArg, type ToolContext, defined, editorUrl, explain, fail, ok, outline } from "../shared";

export function registerPreviewTools({ user, agent, server, tool, live, assertCourse }: ToolContext) {
  /* ------------------------------------------------------------ inline preview (MCP Apps) */

  server.registerResource(
    "course-preview",
    PREVIEW_URI,
    { title: "Course preview", description: "Plays a Carmia course inline, for hosts that support MCP Apps.", mimeType: APP_MIME, _meta: { ui: { csp: previewCsp(PUBLIC_URL), prefersBorder: true } } },
    async () => ({ contents: [{ uri: PREVIEW_URI, mimeType: APP_MIME, text: previewAppHtml(), _meta: { ui: { csp: previewCsp(PUBLIC_URL), prefersBorder: true } } }] }),
  );

  tool(
    "preview_course",
    {
      title: "Preview course",
      description:
        "Show the course to the person as learners will see it, playable right in the conversation (in apps that support MCP Apps, such as Claude). Use it after building or changing a course so the person can try it. Optionally open at a lesson. In apps without MCP Apps this only returns the editor link: use render_preview for screenshots there, or to check the design yourself.",
      inputSchema: { course_id: z.string(), lesson_id: z.string().optional().describe("Open at this lesson (ids from get_course outline)") },
      annotations: { readOnlyHint: true },
      _meta: { ui: { resourceUri: PREVIEW_URI, visibility: ["model", "app"] }, "ui/resourceUri": PREVIEW_URI },
    },
    async ({ course_id, lesson_id }: { course_id: string; lesson_id?: string }) => {
      await assertCourse(course_id);
      const course = await readLiveCourse(course_id, user);
      if (!course) return fail(`No course with id ${course_id}.`);
      if (lesson_id && !course.lessons.some((l) => l.id === lesson_id)) return fail(`No lesson ${lesson_id} in this course. Use get_course(detail="outline") for lesson ids.`);
      const lesson = lesson_id ? course.lessons.find((l) => l.id === lesson_id)!.title : null;
      return {
        content: [{ type: "text", text: `Showing "${course.title}" (${course.lessons.length} lesson${course.lessons.length === 1 ? "" : "s"})${lesson ? `, opened at "${lesson}"` : ""} as a playable preview. Editor: ${editorUrl(course_id)}` }],
        structuredContent: { course_id, ...(lesson_id && { lesson_id }), title: course.title, editor_url: editorUrl(course_id) },
      };
    },
  );

  tool(
    "get_course_preview",
    {
      title: "Course data for the preview",
      description: "Used by the inline course preview app to load the course it plays. Not for direct use: call preview_course instead.",
      inputSchema: { course_id: z.string() },
      annotations: { readOnlyHint: true },
      _meta: { ui: { visibility: ["app"] } },
    },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const course = await readLiveCourse(course_id, user);
      if (!course) return fail(`No course with id ${course_id}.`);
      return { content: [{ type: "text", text: `Course data for "${course.title}" (loaded by the preview app).` }], structuredContent: await previewPayload(course, PUBLIC_URL) };
    },
  );

  tool(
    "import_course",
    {
      title: "Import course from a file",
      description:
        "Create a course from a document or another tool's export: Markdown, HTML, Word (.docx), PowerPoint (.pptx), PDF, or a Rise 360 export (.zip). Headings become lessons and text-block headings; pictures, tables, lists, code, quotes and callouts come along (Markdown: > [!TIP] becomes a note; a question ending in '?' followed by a task list '- [x] right / - [ ] wrong' becomes a knowledge check). Give exactly one of text (Markdown or HTML), file_base64 or file_url. Returns the outline, an editor link and a report of anything that didn't convert. Afterwards, improve the course with the usual tools: vary the blocks, add alt text, add a quiz.",
      inputSchema: {
        file_name: z.string().min(1).describe("File name with extension (e.g. onboarding.docx, notes.md); used to detect the format and as the title if the document has none"),
        text: z.string().optional().describe("Markdown or HTML source"),
        file_base64: z.string().optional().describe("The file's bytes, base64-encoded (up to about 20 MB)"),
        file_url: z.string().optional().describe("A public https URL to download the file from"),
        include_speaker_notes: z.boolean().default(false).describe("PowerPoint: add each slide's speaker notes as text"),
        as_deck: z.boolean().default(false).describe("PowerPoint: import as a Training Deck (format 'deck'): each slide becomes one slide and its speaker notes become the slide's notes (shown in presenter view)"),
      },
    },
    async (a: { file_name: string; text?: string; file_base64?: string; file_url?: string; include_speaker_notes: boolean; as_deck: boolean }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't create courses.");
      const given = [a.text, a.file_base64, a.file_url].filter((x) => x !== undefined && x !== "").length;
      if (given !== 1) return fail("Give exactly one of text, file_base64 or file_url.");
      let data: Uint8Array;
      try {
        if (a.text !== undefined && a.text !== "") data = new TextEncoder().encode(a.text);
        else if (a.file_base64) data = new Uint8Array(Buffer.from(a.file_base64.replace(/^data:[^,]*,/, ""), "base64"));
        else data = new Uint8Array((await safeFetch(a.file_url!, { maxBytes: 100 * 1024 * 1024, timeoutMs: 60_000 })).body);
      } catch (e) {
        return fail(`Couldn't read the file: ${e instanceof Error ? e.message : String(e)}`);
      }
      try {
        const r = await importCourse(user, a.file_name, data, { notes: a.include_speaker_notes, deck: a.as_deck });
        const course = await live(r.courseId, (doc) => readCourse(doc));
        const skipped = r.report.skipped.map((x) => `- ${x.kind}${x.count > 1 ? ` (${x.count})` : ""}: ${x.reason}`).join("\n");
        const notes = r.report.notes.map((n) => `- ${n}`).join("\n");
        return ok(
          { ...outline(course), import: { format: r.report.format, lessons: r.lessons, blocks: r.blocks, pictures: r.images, skipped: r.report.skipped, notes: r.report.notes } },
          `Imported "${r.title}" (${r.lessons} lessons, ${r.blocks} blocks, ${r.images} pictures). Open it in the editor: ${editorUrl(r.courseId)}${skipped ? `\n\nNot imported:\n${skipped}` : ""}${notes ? `\n\nWorth checking:\n${notes}` : ""}`,
        );
      } catch (e) {
        return fail(e instanceof Error ? e.message : String(e));
      }
    },
  );

  tool(
    "update_course",
    {
      title: "Update course details",
      description:
        "Change the course title, description, author ({ name, avatar? }: the main author), authors (more authors, the whole list: [{ id, name, avatar? }]; everyone shows wherever the author shows, and a lesson can name one with update_lesson author_id), cover ({ enabled, layout: split|two-thirds|full-bleed|minimal|card, imageSide: left|right, align: start|center, overlay?: { tone: dark|light, opacity 0-1 }, image, logo, eyebrow, showLessonCount, showStartButton, showAuthor, estimatedMinutes }), format (course | microlearning: one focused page, the first lesson's blocks under the course title, no cover or menu | deck: a Training Deck, presented live or browsed: a title slide from the cover, then one 16:9 slide per block, style.joinNext puts a block on the same slide as the next, lessons are sections, each block's notes are the speaker notes), navigation ({ type: sidebar|compact|topbar|overlay|none, restricted, showLessonNumbers, search, learnerMarkComplete, videoSpeed, progressStyle: ring|check|none (lesson progress in the menu), blocks: scroll|step (step = one block per screen, Rise's Stepped; style.joinNext shares a screen), stepIndicator: dots|numbers|none, overlayImage (with type overlay: a picture behind the full-screen menu, Media), overlayWash: { tone: dark|light, opacity 0.75-1 }, lessonButtons: { show, style: card|bar, surface: raised|subtle|inverse|brand-tint|brand } }), lessonHeader ({ show, surface: page|subtle|brand-tint|brand|inverse|black|custom|image, color (custom), image, overlay: { tone, opacity }, size: S|M|L, showLessonCount, showAuthor }), animateBlocks (block entrance animations on/off), LMS tracking ({ completeBy: lessons|quiz|storyline (the result a Storyline block reports; its upload must be an LMS publish), lessonThreshold, quizLessonId, storylineBlockId, report: completed-incomplete|passed-incomplete|passed-failed|completed-failed, resetOnRelaunch, exitButton, hideCover (LMS packages open on the first lesson), lmsOnly (the package refuses to run outside an LMS), scormEdition: 4th|3rd|2nd (the edition SCORM 2004 packages declare; 3rd/2nd for older LMSs) }), glossary, footnotes, locale or labels. locale is the course's BCP 47 language (en, fr-CA, ar…): it sets the player's language, number formats and text direction (right to left for Arabic, Hebrew, Persian, Urdu). labels overrides the player's own text by key (see get_translation_units for every key and its English default), e.g. { startCourse: \"Let's go\" }. glossary and footnotes replace the whole list: glossary [{ id, term, definition }] (link a term from any rich text with <a href=\"#term:ID\">word</a>: learners get a definition popover and a glossary page); footnotes [{ id, text }] (cite with <a href=\"#fn:ID\">*</a>: numbered per lesson, listed at the lesson's end). Choose short readable ids, e.g. \"sbi\".",
      inputSchema: {
        course_id: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        format: z.enum(["course", "microlearning", "deck"]).optional(),
        cover: z.record(z.string(), z.unknown()).optional(),
        navigation: z.record(z.string(), z.unknown()).optional(),
        lessonHeader: z.record(z.string(), z.unknown()).optional(),
        animateBlocks: z.boolean().optional(),
        author: z.record(z.string(), z.unknown()).optional(),
        authors: z.array(z.object({ id: z.string(), name: z.string(), avatar: z.record(z.string(), z.unknown()).optional() })).max(12).optional(),
        tracking: z.record(z.string(), z.unknown()).optional(),
        glossary: z.array(z.object({ id: z.string(), term: z.string(), definition: z.string() })).optional(),
        footnotes: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
        phrases: z.array(z.object({ id: z.string(), text: z.string(), lang: z.string() })).optional().describe("Words in another language used in titles, headings and labels, with their BCP 47 code (the whole list). Body text uses <span lang> instead"),
        locale: z.string().optional(),
        labels: z.record(z.string(), z.string()).optional(),
      },
    },
    async ({ course_id, ...patch }: { course_id: string; title?: string; description?: string; format?: "course" | "microlearning" | "deck"; cover?: Record<string, unknown>; navigation?: Record<string, unknown>; lessonHeader?: Record<string, unknown>; animateBlocks?: boolean; author?: Record<string, unknown>; authors?: { id: string; name: string; avatar?: Record<string, unknown> }[]; tracking?: Record<string, unknown>; glossary?: unknown[]; footnotes?: unknown[]; phrases?: unknown[]; locale?: string; labels?: Record<string, string> }) => {
      await assertCourse(course_id);
      if (patch.locale) {
        const { setCourseLocale } = await import("../../translations");
        patch.locale = await setCourseLocale(user, course_id, patch.locale);
      }
      await live(course_id, (doc) => setCourseFields(doc, defined(patch) as never), true);
      return ok({ updated: Object.keys(defined(patch)) });
    },
  );

  tool(
    "get_format_presets",
    {
      title: "Get format presets",
      description:
        "The organization's format presets (Rise's format presets): per format (course, microlearning, deck), the settings new content starts with: theme choices (preset, mode, motion, textSize), cover, navigation, lessonHeader, animateBlocks and blockDefaults. create_course and the studio's New course apply them; imports and duplicates don't. Also says who may change them and whether you can.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const { getFormatPresets, presetEditors, canEditPresets } = await import("../../format-presets");
      return ok({ presets: await getFormatPresets(), editors: await presetEditors(), can_edit: await canEditPresets(user) });
    },
  );

  tool(
    "update_format_preset",
    {
      title: "Update format preset",
      description:
        "Replace one format's preset (the whole preset for that format; get_format_presets first to keep what's there). Only fields you set apply to new content; the brand kit still supplies colors, fonts and logo. preset: null clears it. Example: { theme: { textSize: 'compact' }, navigation: { type: 'topbar', blocks: 'step' }, blockDefaults: { quote: { variant: 'centered' } } }. Confirm with the user first: it changes how everyone's new content starts.",
      inputSchema: { format: z.enum(FORMATS), preset: z.record(z.string(), z.unknown()).nullable() },
    },
    async ({ format, preset }: { format: Format; preset: Record<string, unknown> | null }) => {
      const { saveFormatPreset } = await import("../../format-presets");
      const r = FormatPreset.safeParse(preset ?? {});
      if (!r.success) return fail(explain(r.error));
      return ok({ presets: await saveFormatPreset(user, format, preset) });
    },
  );

  tool(
    "get_block_defaults",
    { title: "Get block defaults", description: "A course's block defaults: per block type, the variant and style (surface, background, width, paddingTop/Bottom, headingSpacing, corners, entrance) new blocks start with.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      return ok({ block_defaults: (await live(course_id, (doc) => readCourse(doc))).blockDefaults ?? {} });
    },
  );

  tool(
    "set_block_defaults",
    {
      title: "Set block defaults",
      description:
        "Replace a course's block defaults (Rise's block defaults): { <block type>: { variant?, surface?, background?, width?, paddingTop?, paddingBottom?, headingSpacing?, corners?, entrance? } }. New blocks of that type start with them (add_blocks fills them in where your block doesn't say). apply_to_existing: block types whose blocks already in the course take the new defaults too (one undoable change). {} clears them.",
      inputSchema: { course_id: z.string(), block_defaults: z.record(z.string(), z.record(z.string(), z.unknown())), apply_to_existing: z.array(z.string()).default([]) },
    },
    async ({ course_id, block_defaults, apply_to_existing }: { course_id: string; block_defaults: Record<string, unknown>; apply_to_existing: string[] }) => {
      await assertCourse(course_id, "edit");
      const r = BlockDefaults.safeParse(block_defaults);
      if (!r.success) return fail(explain(r.error));
      const changed = await live(course_id, (doc) => setBlockDefaults(doc, r.data, apply_to_existing), true);
      return ok({ block_defaults: r.data, restyled_blocks: changed });
    },
  );

  tool(
    "set_theme",
    { title: "Set theme", description: "Change the theme preset, light/dark mode, motion personality and brand (colors, fonts, shape). Text and accent colors are re-solved for WCAG AA contrast automatically.", inputSchema: { course_id: z.string(), theme: ThemeArg } },
    async ({ course_id, theme }: { course_id: string; theme: CourseInput["theme"] }) => {
      await assertCourse(course_id, "edit");
      await live(
        course_id,
        (doc) => {
          const blocked = lockViolations(readCourse(doc).theme, theme as Record<string, unknown>);
          if (blocked.length) throw new Error(`This course uses a locked brand kit, so these can't change: ${blocked.join(", ")}. An owner can unlock the kit, or apply a different kit with apply_brand_kit.`);
          setCourseFields(doc, { theme: defined(theme as Record<string, unknown>) as typeof theme });
        },
        true,
      );
      return ok({ theme }, "Theme updated. Use render_preview to see it.");
    },
  );

  tool(
    "delete_course",
    { title: "Delete course", description: "Move a course to Deleted (the owner can restore it from the Courses page for 30 days; after that it's gone). Only its owner or an organization owner can delete. Confirm with the user first.", inputSchema: { course_id: z.string(), confirm_title: z.string().describe("The course's exact title, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ course_id, confirm_title }: { course_id: string; confirm_title: string }) => {
      await assertCourse(course_id, "manage");
      const row = await prisma.course.findUnique({ where: { id: course_id } });
      if (!row) return fail("No such course.");
      if (row.title !== confirm_title) return fail(`confirm_title doesn't match. The course is titled "${row.title}".`);
      await prisma.course.update({ where: { id: course_id }, data: { deletedAt: new Date(), deletedById: user.id } });
      await prisma.shortcut.deleteMany({ where: { courseId: course_id } });
      await audit(user, "course.deleted", { type: "course", id: course_id, label: row.title }, { via: agent });
      return ok({ deleted: course_id, restorable_days: 30 }, "Moved to Deleted. The owner can restore it from the Courses page (Deleted tab) for 30 days.");
    },
  );

}
