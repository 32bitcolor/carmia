import { readCourse, setCourseFields, setBlockDefaults } from "@carmia/collab";
import { lockViolations } from "@carmia/brand";
import { BlockDefaults, Course, FORMATS, FormatPreset, type CourseInput, type Format } from "@carmia/schema";
import { z } from "zod";
import { importCourse } from "../../course-import";
import { canonicalTag } from "../../glossary-terms";
import { safeFetch } from "../../net";
import { prisma } from "../../db";
import { getKit, withFontFiles } from "../../brand-kits";
import { assertCanAddTo, deleteCourse } from "../../library-ops";
import { readLiveCourse } from "../../live-docs";
import { APP_MIME, PREVIEW_URI, previewAppHtml, previewCsp, previewPayload } from "../preview-app";
import { PUBLIC_URL } from "../../public-url";
import { fitPatch, saidIgnored } from "../given";
import { ThemeArg, type ToolContext, defined, editorUrl, explain, fail, missingFonts, ok, outline } from "../shared";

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
        "Create a course from a document or another tool's export: Markdown, HTML, Word (.docx), PowerPoint (.pptx), PDF, or a Rise 360 export (.zip). Headings become lessons and text-block headings; pictures, tables, lists, code, quotes and callouts come along (Markdown: > [!TIP] becomes a note; a question ending in '?' followed by a task list '- [x] right / - [ ] wrong' becomes a knowledge check). Give exactly one of text (Markdown or HTML), file_base64 or file_url. Returns the outline, an editor link and a report of anything that didn't convert. Afterwards, improve it: vary the blocks, write alt text (get_alt_text), add a quiz.",
      inputSchema: {
        file_name: z.string().min(1).describe("File name with extension (e.g. onboarding.docx, notes.md); used to detect the format and as the title if the document has none"),
        text: z.string().optional().describe("Markdown or HTML source"),
        file_base64: z.string().optional().describe("The file's bytes, base64-encoded (up to about 20 MB)"),
        file_url: z.string().optional().describe("A public https URL to download the file from"),
        include_speaker_notes: z.boolean().default(false).describe("PowerPoint: add each slide's speaker notes as text"),
        folder_id: z.string().optional().describe("Put the course in this folder (list_folders)"),
        brand_kit_id: z.string().optional().describe("Apply this brand kit. Default: documents get the organization's default kit, a Rise export keeps its colors"),
        as_deck: z.boolean().default(false).describe("PowerPoint: import as a Training Deck (format 'deck'): each slide becomes one slide and its speaker notes become the slide's notes (shown in presenter view)"),
      },
    },
    async (a: { file_name: string; text?: string; file_base64?: string; file_url?: string; include_speaker_notes: boolean; folder_id?: string; brand_kit_id?: string; as_deck: boolean }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't create courses.");
      if (a.folder_id) await assertCanAddTo(user, a.folder_id);
      if (a.brand_kit_id && !(await getKit(a.brand_kit_id))) return fail(`No brand kit with id ${a.brand_kit_id}. Use list_brand_kits.`);
      const given = [a.text, a.file_base64, a.file_url].filter((x) => x !== undefined && x !== "").length;
      if (given !== 1) return fail("Give exactly one of text, file_base64 or file_url.");
      let data: Uint8Array;
      try {
        if (a.text !== undefined && a.text !== "") data = new TextEncoder().encode(a.text);
        else if (a.file_base64) data = new Uint8Array(Buffer.from(a.file_base64.replace(/^data:[^,]*,/, ""), "base64"));
        else data = new Uint8Array((await safeFetch(a.file_url!, { maxBytes: 100 * 1024 * 1024, timeoutMs: 60_000 })).body);
      } catch (e) {
        return fail(`Couldn't read the file: ${explain(e)}`);
      }
      try {
        const r = await importCourse(user, a.file_name, data, { notes: a.include_speaker_notes, deck: a.as_deck, folderId: a.folder_id, kitId: a.brand_kit_id });
        const course = await live(r.courseId, (doc) => readCourse(doc));
        const skipped = r.report.skipped.map((x) => `- ${x.kind}${x.count > 1 ? ` (${x.count})` : ""}: ${x.reason}`).join("\n");
        const notes = r.report.notes.map((n) => `- ${n}`).join("\n");
        return ok(
          { ...outline(course), import: { format: r.report.format, lessons: r.lessons, blocks: r.blocks, pictures: r.images, skipped: r.report.skipped, notes: r.report.notes }, ...(r.duplicateOf && { same_title_as: r.duplicateOf }) },
          `Imported "${r.title}" (${r.lessons} lessons, ${r.blocks} blocks, ${r.images} pictures). Open it in the editor: ${editorUrl(r.courseId)}${skipped ? `\n\nNot imported:\n${skipped}` : ""}${notes ? `\n\nWorth checking:\n${notes}` : ""}`,
        );
      } catch (e) {
        return fail(explain(e));
      }
    },
  );

  tool(
    "update_course",
    {
      title: "Update course details",
      description:
        "Change a course's own settings: title, cover, format, menu, headers, LMS tracking, language. Give only what changes; objects are merged, null removes a field, and glossary, footnotes, phrases and authors replace the whole list (update_glossary changes single entries). Colors and fonts: set_theme. Anything that isn't a setting comes back as ignored_fields.",
      inputSchema: {
        course_id: z.string(),
        title: z.string().optional(),
        description: z.string().optional().describe("Rich text on the cover"),
        format: z.enum(["course", "microlearning", "deck"]).optional().describe("microlearning: one focused page, the first lesson's blocks under the course title, no cover or menu. deck: a Training Deck: a title slide from the cover, then one 16:9 slide per block (style.joinNext puts a block on the same slide as the next), lessons are sections, each block's notes are the speaker notes"),
        cover: z.record(z.string(), z.unknown()).optional().describe("{ enabled, layout: split|two-thirds|full-bleed|minimal|card, imageSide: left|right, align: start|center, overlay: { tone: dark|light, opacity 0-1 }, image, logo, logoSize: S|M|L, eyebrow, showLessonCount, showStartButton, showAuthor, estimatedMinutes }"),
        navigation: z.record(z.string(), z.unknown()).optional().describe("{ type: sidebar|compact|topbar|overlay|none, restricted, showLessonNumbers, search, learnerMarkComplete, videoSpeed, progressStyle: ring|check|none, blocks: scroll|step (step: one block per screen; style.joinNext shares a screen), stepIndicator: dots|numbers|none, overlayImage (with type overlay: a picture behind the full-screen menu), overlayWash: { tone: dark|light, opacity 0.75-1 }, lessonButtons: { show, style: card|bar, surface } }"),
        lessonHeader: z.record(z.string(), z.unknown()).optional().describe("{ show, surface: page|subtle|brand-tint|brand|inverse|black|custom|image, color (custom), image, overlay: { tone, opacity }, size: S|M|L|full, showLessonCount, showAuthor }"),
        animateBlocks: z.boolean().optional().describe("Block entrance animations"),
        author: z.record(z.string(), z.unknown()).optional().describe("The main author: { name, avatar? }"),
        authors: z.array(z.object({ id: z.string(), name: z.string(), avatar: z.record(z.string(), z.unknown()).optional() })).max(12).optional().describe("More authors (the whole list). A lesson can name one with update_lesson author_id"),
        tracking: z.record(z.string(), z.unknown()).optional().describe("LMS packages: { completeBy: lessons|quiz|storyline, lessonThreshold (percent), quizLessonId, storylineBlockId, report: completed-incomplete|passed-incomplete|passed-failed|completed-failed, resetOnRelaunch, resetOnUpdate, exitButton, hideCover (open on the first lesson), lmsOnly (refuse to run outside an LMS), scormEdition: 4th|3rd|2nd (for SCORM 2004) }"),
        glossary: z.array(z.object({ id: z.string(), term: z.string(), definition: z.string() })).optional().describe("The whole list. Linked from rich text with <a href=\"#term:ID\">word</a>: a definition popover, and a glossary page"),
        footnotes: z.array(z.object({ id: z.string(), text: z.string() })).optional().describe("The whole list. Cited with <a href=\"#fn:ID\">*</a>"),
        phrases: z.array(z.object({ id: z.string(), text: z.string(), lang: z.string() })).optional().describe("The whole list of words in another language used in titles, headings and labels, with their BCP 47 code. Body text uses <span lang> instead"),
        locale: z.string().optional().describe("The course's BCP 47 language (en, fr-CA, ar): the player's own text, number formats and direction"),
        labels: z.record(z.string(), z.string()).optional().describe("The player's own words by key, e.g. { startCourse: \"Let's go\" }. get_translation_units lists every key"),
      },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, ...given }: { course_id: string; locale?: string } & Record<string, unknown>) => {
      const patch = defined(given);
      if (!Object.keys(patch).length) return fail("Nothing to change: give at least one setting.");
      const { locale, ...rest } = patch;
      if (locale && !canonicalTag(locale)) return fail(`"${locale}" isn't a language tag (en, fr-CA, ar…).`);
      const ignored = await live(
        course_id,
        (doc) => {
          const fit = fitPatch(Course, doc.getMap("course").toJSON(), rest);
          setCourseFields(doc, fit.patch as never);
          return fit.ignored;
        },
        true,
      );
      // The language is also kept with the course's listing.
      if (locale) await (await import("../../translations")).setCourseLocale(user, course_id, locale);
      return ok({ updated: Object.keys(patch), ...saidIgnored(ignored) });
    },
  );

  tool(
    "get_format_presets",
    {
      title: "Get format presets",
      description:
        "The organization's format presets: per format (course, microlearning, deck), the settings new content starts with: theme choices (preset, mode, motion, textSize), cover, navigation, lessonHeader, animateBlocks and blockDefaults. create_course and the studio's New course apply them; imports and duplicates don't. Also says who may change them and whether you can.",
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
      annotations: { destructiveHint: true },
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
        "Replace a course's block defaults: { <block type>: { variant?, surface?, background?, width?, paddingTop?, paddingBottom?, headingSpacing?, corners?, entrance? } }. New blocks of that type start with them (add_blocks fills them in where your block doesn't say). apply_to_existing: block types whose blocks already in the course take the new defaults too. {} clears them.",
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
    { title: "Set theme", description: "Change the theme preset, light/dark mode, motion, text size and brand (colors, fonts, shape); what you leave out stays. Fonts can be the organization's own, built in or from Google Fonts (list_fonts); their files are stored with the course. Text and accent colors are solved for WCAG AA contrast automatically. Parts a locked brand kit holds can't change.", inputSchema: { course_id: z.string(), theme: ThemeArg } },
    async ({ course_id, theme }: { course_id: string; theme: NonNullable<CourseInput["theme"]> }) => {
      await assertCourse(course_id, "edit");
      const check = (now: Course["theme"]) => {
        const blocked = lockViolations(now, theme as Record<string, unknown>);
        if (blocked.length) throw new Error(`This course uses a locked brand kit, so these can't change: ${blocked.join(", ")}. An owner can unlock the kit, or apply a different kit with apply_brand_kit.`);
      };
      const before = (await live(course_id, (doc) => readCourse(doc))).theme;
      check(before);
      const missing: string[] = [];
      const next = await withFontFiles(theme, before, user.id, missing);
      await live(
        course_id,
        (doc) => {
          check(readCourse(doc).theme);
          setCourseFields(doc, { theme: defined(next as Record<string, unknown>) as typeof theme });
        },
        true,
      );
      return ok({ theme }, ["Theme updated. Use render_preview to see it.", missingFonts(missing)].filter(Boolean).join(" "));
    },
  );

  tool(
    "delete_course",
    { title: "Delete course", description: "Move a course to Deleted (restore_course brings it back within 30 days; after that it's gone). Only its owner or an organization owner can delete. Confirm with the user first.", inputSchema: { course_id: z.string(), confirm_title: z.string().describe("The course's exact title, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ course_id, confirm_title }: { course_id: string; confirm_title: string }) => {
      await assertCourse(course_id, "manage");
      const row = await prisma.course.findUniqueOrThrow({ where: { id: course_id }, select: { title: true } });
      if (row.title !== confirm_title) return fail(`confirm_title doesn't match. The course is titled "${row.title}".`);
      await deleteCourse(user, course_id, agent);
      return ok({ deleted: course_id, restorable_days: 30 }, "Moved to Deleted. The owner can restore it from the Courses page (Deleted tab) for 30 days.");
    },
  );

}
