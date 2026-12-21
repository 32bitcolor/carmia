import "server-only";
import { CAPTURE_TOOLS, screenCaptureEnabled } from "../features";
import {
  replaceInCourse, addBank, addBlock, addLesson, deleteBank, deleteBlock, findBlock, editBankArray, editLessonArray, setBankField, setLessonField, deleteLesson, duplicateBlock, moveBlock, moveLesson, readCourse, setBlockField, setCourseFields, updateBlock, updateLesson,
  copyBlocks, deleteBlocks, setBlockDefaults, duplicateBlocks, duplicateLesson, moveBlocks, styleBlocks,
} from "@carmia/collab";
import { PRESETS } from "@carmia/design";
import { validateCourse } from "@carmia/quality";
import { BrandKit, brandSampleCourse, contrastReport, lockViolations, type BrandKitInput } from "@carmia/brand";
import { deleteTemplate, listTemplates, saveTemplate, templateBlocks, templateWithBlocks } from "../block-templates";
import { createLibraryBank, getLibraryBank, listLibraryBanks, updateLibraryBank } from "../library-banks";
import { BLOCK_CATALOG, BLOCK_SCHEMAS, Block, BlockDefaults, Course, FORMATS, FormatPreset, analyzeCanvas, mergeSettings, stackedPhoneLayout, withBlockDefaults, type BlockType, type CourseInput, type Format } from "@carmia/schema";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SignJWT } from "jose";
import { z } from "zod";
import { importUrlImage, importUrlMedia } from "../asset-import";
import { importCourse } from "../course-import";
import { safeFetch } from "../net";
import { importBrand } from "../brand-import";
import { applyKitToCourse, canEditKit, createKit, defaultKit, fontFromGoogle, getKit, kitStart, listKits, saveKit, type KitRow } from "../brand-kits";
import { createCourse } from "../courses";
import * as library from "../library-ops";
import { prisma } from "../db";
import { AccessError, accessibleCourses, requireCourse } from "../access";
import { audit } from "../audit";
import { readLiveCourse, withLiveDoc } from "../live-docs";
import { renderLesson } from "../renderer";
import { contactSheet, importStock, searchStock } from "../stock";
import type { TokenAuth } from "../tokens";
import { DESIGN_GUIDANCE, SERVER_INSTRUCTIONS } from "./guidance";
import { APP_MIME, PREVIEW_URI, previewAppHtml, previewCsp, previewPayload } from "./preview-app";

export const PUBLIC_URL = (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, "");
const BLOCK_TYPES = Object.keys(BLOCK_CATALOG) as [BlockType, ...BlockType[]];

type Result = { content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[]; isError?: boolean; structuredContent?: Record<string, unknown> };
const ok = (data: unknown, note?: string): Result => ({
  content: [{ type: "text", text: (note ? `${note}\n\n` : "") + JSON.stringify(data, null, 1) }],
});
const fail = (message: string): Result => ({ content: [{ type: "text", text: message }], isError: true });

/** Zod errors as "path: message" lines an agent can act on. */
function explain(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
  return e instanceof Error ? e.message : String(e);
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);

/** Agents shouldn't have to invent ids: give every object inside a list one if it lacks it. */
function withIds<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => (v && typeof v === "object" && !Array.isArray(v) && !("id" in v) ? withIds({ id: uid(), ...v }) : withIds(v))) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withIds(v)])) as T;
  return value;
}
/** Drop undefined keys: to the document merge, undefined means "remove this field". */
const defined = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const prepBlock = (b: Record<string, unknown>) => ({ ...b, content: withIds(b.content ?? {}) });
const editorUrl = (id: string) => `${PUBLIC_URL}/courses/${id}`;

/** A block from an agent: any object with type/variant/style/content; validated against the real schema. */
const BlockArg = z
  .object({
    type: z.enum(BLOCK_TYPES),
    variant: z.string().optional(),
    style: z.record(z.string(), z.unknown()).optional(),
    content: z.record(z.string(), z.unknown()).default({}),
    narration: z.record(z.string(), z.unknown()).optional().describe("Audio narration: { src (an uploaded audio file), position: top|bottom, transcript (rich text) }"),
    notes: z.string().max(5000).optional().describe("Training Decks (format 'deck'): speaker notes for this slide, plain text (blank line between paragraphs). Shown in presenter view, never on the slide"),
  })
  .describe("A block: { type, variant?, style?, content, narration?, notes? }. See list_block_types / get_block_schema for each type's content.");
const LessonArg = z.object({
  title: z.string().min(1),
  section: z.string().max(120).optional().describe("Start a section here: a heading shown above this lesson in the course menu (group lessons like Rise's sections, e.g. 'Module 2: Windows')"),
  type: z.enum(["lesson", "quiz"]).default("lesson").describe("'quiz' = a scored assessment lesson"),
  description: z.string().optional().describe("Restricted HTML"),
  blocks: z.array(BlockArg).default([]).describe("For quizzes: optional intro content before the quiz"),
  quiz: z.record(z.string(), z.unknown()).optional().describe("For type 'quiz': settings and questions (see get_question_schema), e.g. { passingScore: 80, questions: [...], draws: [{ bankId, count }] }"),
});
type LessonArgs = { title: string; section?: string; type: "lesson" | "quiz"; description?: string; blocks: Record<string, unknown>[]; quiz?: Record<string, unknown> };
const ThemeArg = z
  .object({
    preset: z.enum(Object.keys(PRESETS) as [string, ...string[]]).optional(),
    mode: z.enum(["light", "dark"]).optional(),
    motion: z.enum(["calm", "crisp", "playful", "cinematic"]).optional(),
    textSize: z.enum(["standard", "compact", "large"]).optional().describe("Text sizes: standard, compact (Rise's sizes) or large"),
    brand: z.object({ primary: z.string().optional(), secondary: z.string().optional(), accent: z.string().optional(), headingFont: z.string().optional(), bodyFont: z.string().optional(), shape: z.enum(["sharp", "soft", "round"]).optional(), contrast: z.enum(["auto", "light", "dark"]).optional().describe("Text on the primary color: auto, or keep light or dark text (the color is adjusted until it passes AA)") }).optional(),
    swatches: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(24).optional().describe("Brand colors offered in every color picker of this course (#rrggbb)"),
  })
  .describe("Look and feel. Brand colors are contrast-checked automatically.");

/** Short structural summary so agents can find ids without pulling the full document. */
function outline(course: Course) {
  return {
    id: course.id,
    title: course.title,
    ...(course.format !== "course" && { format: course.format }),
    theme: course.theme,
    editor_url: editorUrl(course.id),
    banks: course.banks.map((b) => ({ id: b.id, title: b.title, questions: b.questions.length, ...(b.libraryId && { library_bank_id: b.libraryId, library_version: b.libraryVersion }) })),
    lessons: course.lessons.map((l) => ({
      id: l.id,
      title: l.title,
      ...(l.section && { section: l.section }),
      ...(l.type === "quiz" && { type: "quiz", quiz: { passingScore: l.quiz?.passingScore, questions: l.quiz?.questions.map((q) => ({ id: q.id, kind: q.kind, summary: q.question.replace(/<[^>]+>/g, "").slice(0, 80) })), draws: l.quiz?.draws } }),
      blocks: l.blocks.map((b) => ({ id: b.id, type: b.type, variant: b.variant, summary: summarize(b), ...(course.format === "deck" && b.style.joinNext && { same_slide_as_next: true }), ...(course.format === "deck" && b.notes && { notes: b.notes.length > 120 ? `${b.notes.slice(0, 117)}…` : b.notes }) })),
    })),
  };
}
function summarize(b: Block): string {
  const c = b.content as Record<string, unknown>;
  const text = String(c.heading ?? c.title ?? c.question ?? c.text ?? c.body ?? c.caption ?? c.label ?? "").replace(/<[^>]+>/g, "").trim();
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}


/** Build an MCP server bound to one authenticated user (stateless: one per request). */
export function buildMcpServer(auth: TokenAuth): McpServer {
  const { user, agent } = auth;
  const server = new McpServer({ name: "carmia", title: "Carmia", version: "0.2.0" }, { instructions: SERVER_INSTRUCTIONS, capabilities: { tools: {}, prompts: {} } });
  const live = <T,>(courseId: string, fn: Parameters<typeof withLiveDoc<T>>[3], write = false) => withLiveDoc<T>(courseId, user, agent, fn, { write });
  /** The same access rules as the editor: reading needs view access, changing needs edit, deleting needs manage. */
  const assertCourse = async (id: string, need: "view" | "edit" | "manage" = "view") => {
    try {
      return await requireCourse(user, id, need);
    } catch (e) {
      if (e instanceof AccessError && e.message.startsWith("No course")) throw new Error(`No course with id ${id}. Use list_courses to find ids.`);
      throw e;
    }
  };
  type ToolConfig = { title?: string; description?: string; inputSchema?: Record<string, z.ZodType>; annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean }; _meta?: Record<string, unknown> };
  const tool = (name: string, config: ToolConfig, run: (args: never) => Promise<Result>) =>
    CAPTURE_TOOLS.has(name) && !screenCaptureEnabled()
      ? undefined // screen capture is pulled (lib/features.ts)
      : server.registerTool(name, config as never, (async (args: never) => {
      try {
        return await run(args);
      } catch (e) {
        return fail(explain(e));
      }
    }) as never);

  /* ------------------------------------------------------------ discovery */

  tool("get_design_guidance", { title: "Design guidance", description: "How to design an effective, good-looking Carmia course: structure, block choice, writing style, accessibility and motion. Read this before building a course.", annotations: { readOnlyHint: true } }, async () => ({ content: [{ type: "text", text: DESIGN_GUIDANCE }] }));

  tool(
    "list_block_types",
    { title: "List block types", description: "Every block type with its layout variants and when to use it. Call get_block_schema for the exact content fields of a type.", annotations: { readOnlyHint: true } },
    async () => ok(Object.values(BLOCK_CATALOG).map((m) => ({ type: m.type, label: m.label, category: m.category, use_when: m.useWhen, variants: m.variants }))),
  );

  tool(
    "get_block_schema",
    { title: "Block schema", description: "The JSON Schema of a block type's `content` (and an example), so you can construct valid blocks.", inputSchema: { type: z.enum(BLOCK_TYPES) }, annotations: { readOnlyHint: true } },
    async ({ type }: { type: BlockType }) => {
      const { starterBlock } = await import("@carmia/schema");
      return ok({ type, variants: BLOCK_CATALOG[type].variants, content_schema: z.toJSONSchema(BLOCK_SCHEMAS[type].shape.content, { io: "input", unrepresentable: "any" }), example: starterBlock(type) });
    },
  );

  tool(
    "list_themes",
    { title: "List themes", description: "Starter themes (presets). Any preset can be customized with brand colors and fonts via set_theme.", annotations: { readOnlyHint: true } },
    async () => ok(Object.values(PRESETS).map((p) => ({ id: p.id, name: p.name, description: p.description, mode: p.mode, primary: p.primary, motion: p.motion }))),
  );

  /* -------------------------------------------------------------- courses */

  tool("list_courses", { title: "List courses", description: "Courses in this Carmia, most recently edited first.", annotations: { readOnlyHint: true } }, async () => {
    const access = await accessibleCourses(user);
    const rows = await prisma.course.findMany({ where: { id: { in: [...access.keys()] } }, orderBy: { updatedAt: "desc" }, take: 100, include: { owner: { select: { name: true } } } });
    return ok(rows.map((r) => ({ id: r.id, title: r.title, owner: r.owner.name, access: access.get(r.id), visibility: r.visibility === "ORG" ? "everyone" : "private", folder_id: r.folderId, updated_at: r.updatedAt.toISOString(), editor_url: editorUrl(r.id) })));
  });

  tool(
    "get_course",
    {
      title: "Get course",
      description: "Read a course. detail='outline' (default) returns lessons and block ids/summaries; 'full' returns the complete document including every block's content.",
      inputSchema: { course_id: z.string(), detail: z.enum(["outline", "full"]).default("outline") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, detail }: { course_id: string; detail: "outline" | "full" }) => {
      await assertCourse(course_id);
      const course = await live(course_id, (doc) => readCourse(doc));
      return ok(detail === "full" ? { ...course, editor_url: editorUrl(course.id) } : outline(course));
    },
  );

  tool(
    "create_course",
    {
      title: "Create course",
      description: "Create a course, optionally complete with lessons and blocks in one call. Blocks are validated; errors name the exact field. Returns the outline and an editor link the user can open.",
      inputSchema: {
        title: z.string().min(1),
        description: z.string().optional().describe("Restricted HTML shown on the cover"),
        format: z.enum(["course", "microlearning", "deck"]).default("course").describe("course (lessons, cover, menu); microlearning (one focused page); deck (a Training Deck: one 16:9 slide per block, lessons are sections, put the talk track in each block's notes)"),
        brand_kit_id: z.string().optional().describe("Brand the course with this kit (see list_brand_kits). Without theme or brand_kit_id, the organization's default kit is used if there is one"),
        theme: ThemeArg.optional(),
        cover: z.record(z.string(), z.unknown()).optional().describe("{ layout: split|full-bleed|minimal|card, image?: Media, eyebrow?, estimatedMinutes? }"),
        lessons: z.array(LessonArg).min(1).default([{ title: "Introduction", type: "lesson", blocks: [] }]),
        banks: z.array(z.object({ id: z.string().optional().describe("Your own id, to reference in quiz draws"), title: z.string(), questions: z.array(z.record(z.string(), z.unknown())).default([]) })).optional().describe("Question banks that quizzes can draw from (give each an id to reference it in quiz draws)"),
      },
    },
    async (a: { title: string; description?: string; format: "course" | "microlearning" | "deck"; brand_kit_id?: string; theme?: CourseInput["theme"]; cover?: Record<string, unknown>; lessons: LessonArgs[]; banks?: Record<string, unknown>[] }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't create courses.");
      const kit = a.brand_kit_id ? await getKit(a.brand_kit_id) : a.theme ? null : await defaultKit();
      if (a.brand_kit_id && !kit) return fail(`No brand kit with id ${a.brand_kit_id}. Use list_brand_kits.`);
      // The format's preset, then the brand kit; then what the assistant asked for wins.
      const { startingCourse } = await import("../format-presets");
      const base = await startingCourse({ title: a.title, ...(a.format !== "course" && { format: a.format }), theme: { preset: "meridian" }, lessons: [] } as Omit<CourseInput, "id">, { kit });
      const theme = !kit && a.theme ? mergeSettings(base.theme, a.theme) : base.theme;
      const cover = a.cover ? mergeSettings(base.cover ?? {}, a.cover) : base.cover;
      const input = {
        ...base,
        description: a.description,
        theme,
        ...(cover && { cover }),
        lessons: a.lessons.map((l) => ({ id: uid(), type: l.type, title: l.title, ...(l.section && { section: l.section }), description: l.description, blocks: l.blocks.map((b) => ({ ...withBlockDefaults(prepBlock(b) as unknown as { type: string; variant?: string; style?: Record<string, unknown> }, base.blockDefaults, "fill"), id: uid() })), ...(l.type === "quiz" && { quiz: withIds(l.quiz ?? {}) }) })),
        banks: withIds(a.banks ?? []),
      } as Omit<CourseInput, "id">;
      const id = await createCourse(user.id, input);
      const course = await live(id, (doc) => readCourse(doc));
      return ok(outline(course), `Created "${course.title}"${kit ? ` in the ${kit.name} brand` : ""}. Open it in the editor: ${editorUrl(id)}${kit?.kit.guidance.voice ? `\n\nWrite in the brand voice: ${kit.kit.guidance.voice.slice(0, 600)}` : ""}`);
    },
  );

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
        locale: z.string().optional(),
        labels: z.record(z.string(), z.string()).optional(),
      },
    },
    async ({ course_id, ...patch }: { course_id: string; title?: string; description?: string; format?: "course" | "microlearning" | "deck"; cover?: Record<string, unknown>; navigation?: Record<string, unknown>; lessonHeader?: Record<string, unknown>; animateBlocks?: boolean; author?: Record<string, unknown>; authors?: { id: string; name: string; avatar?: Record<string, unknown> }[]; tracking?: Record<string, unknown>; glossary?: unknown[]; footnotes?: unknown[]; locale?: string; labels?: Record<string, string> }) => {
      await assertCourse(course_id);
      if (patch.locale) {
        const { setCourseLocale } = await import("../translations");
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
      const { getFormatPresets, presetEditors, canEditPresets } = await import("../format-presets");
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
      const { saveFormatPreset } = await import("../format-presets");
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

  /* ------------------------------------------------- folders, sharing, library */

  // The same operations as the Courses page (lib/library-ops), so the same rules apply.
  const GrantArg = z.enum(["edit", "view"]);
  const grant = (l: "edit" | "view") => (l === "edit" ? ("EDIT" as const) : ("VIEW" as const));
  const lower = (l: string | null | undefined) => (l ? l.toLowerCase() : null);

  tool("list_folders", { title: "List folders", description: "Folders you can see: your private folders and the team folders you belong to, with your level on each, how many courses and subfolders each holds, and its parent. Use the ids with create_folder, move_course and set_folder_sharing.", annotations: { readOnlyHint: true } }, async () => ok(await library.listFolders(user)));

  tool(
    "create_folder",
    { title: "Create folder", description: "Create a folder. kind 'private' is yours alone; 'team' can be shared with colleagues (set_folder_sharing). Pass parent_id for a subfolder (it takes its parent's kind).", inputSchema: { name: z.string().min(1).max(80), kind: z.enum(["private", "team"]).default("private"), parent_id: z.string().optional() } },
    async ({ name, kind, parent_id }: { name: string; kind: "private" | "team"; parent_id?: string }) => {
      const f = await library.createFolder(user, { name, kind: kind === "team" ? "TEAM" : "PRIVATE", parentId: parent_id });
      return ok({ id: f.id, name: f.name, kind: f.kind.toLowerCase() });
    },
  );

  tool(
    "rename_folder",
    { title: "Rename folder", description: "Rename a folder. Only its owner (or an organization owner) can.", inputSchema: { folder_id: z.string(), name: z.string().min(1).max(80) } },
    async ({ folder_id, name }: { folder_id: string; name: string }) => ok(await library.renameFolder(user, folder_id, name)),
  );

  tool(
    "delete_folder",
    { title: "Delete folder", description: "Delete a folder. Nothing inside is lost: its courses and subfolders move up to the folder above (at the top, courses return to their owners' My courses). Only the folder's owner (or an organization owner) can. Confirm with the user first.", inputSchema: { folder_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ folder_id }: { folder_id: string }) => ok(await library.deleteFolder(user, folder_id), "Folder deleted; its contents moved up."),
  );

  tool(
    "move_course",
    { title: "Move course", description: "Move a course into a folder, or to 'My courses' with folder_id omitted/null. A course can only go in its owner's private folders or a team folder you can add to. Needs manage access (the owner, or an organization owner). list_folders gives the ids.", inputSchema: { course_id: z.string(), folder_id: z.string().nullable().optional() } },
    async ({ course_id, folder_id }: { course_id: string; folder_id?: string | null }) => {
      await assertCourse(course_id, "manage");
      return ok(await library.moveCourse(user, course_id, folder_id ?? null), folder_id ? "Moved." : "Moved to My courses.");
    },
  );

  tool("list_members", { title: "List members", description: "Active members of the organization (id, name, email, role): who a course or folder can be shared with.", annotations: { readOnlyHint: true } }, async () => ok(await library.listMembers()));

  tool(
    "get_course_sharing",
    { title: "Get course sharing", description: "Who can open a course: its owner, whether everyone in the organization can, the people it is shared with (edit or view), and any team folder that grants access.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const s = await library.courseSharing(user, course_id);
      return ok({ title: s.title, owner: s.owner, visibility: s.visibility === "ORG" ? "everyone" : "private", shared_with: s.shares.map((x) => ({ user_id: x.userId, name: x.name, email: x.email, level: lower(x.level) })), team_folder: s.folder && { id: s.folder.id, name: s.folder.name, members: s.folder.members, everyone: lower(s.folder.everyone) }, can_manage: s.canManage });
    },
  );

  tool(
    "share_course",
    { title: "Share course", description: "Share a course with one person at 'edit' or 'view', or stop sharing it with 'none'. They are notified. Needs manage access. list_members gives user ids.", inputSchema: { course_id: z.string(), user_id: z.string(), level: z.enum(["edit", "view", "none"]) } },
    async ({ course_id, user_id, level }: { course_id: string; user_id: string; level: "edit" | "view" | "none" }) => {
      await assertCourse(course_id, "manage");
      const r = await library.shareCourse(user, course_id, user_id, level === "none" ? null : grant(level));
      return ok({ course: r.title, person: r.person, level }, level === "none" ? "No longer shared." : "Shared.");
    },
  );

  tool(
    "set_course_visibility",
    { title: "Set course visibility", description: "'private': only the owner, the people it is shared with and its team folder. 'everyone': everyone in the organization (editors edit, viewers view). Needs manage access. Confirm with the user before making a course visible to everyone.", inputSchema: { course_id: z.string(), visibility: z.enum(["private", "everyone"]) } },
    async ({ course_id, visibility }: { course_id: string; visibility: "private" | "everyone" }) => {
      await assertCourse(course_id, "manage");
      const r = await library.setVisibility(user, course_id, visibility === "everyone" ? "ORG" : "PRIVATE");
      return ok({ course: r.title, visibility });
    },
  );

  tool(
    "get_folder_sharing",
    { title: "Get folder sharing", description: "Who a team folder is shared with (set on the top-level team folder; subfolders inherit it).", inputSchema: { folder_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ folder_id }: { folder_id: string }) => {
      const s = await library.folderSharing(user, folder_id);
      return ok({ name: s.name, owner: { id: s.ownerId, name: s.ownerName }, everyone: lower(s.everyone), members: s.members.map((m) => ({ user_id: m.userId, name: m.name, email: m.email, level: lower(m.level) })), can_manage: s.canManage });
    },
  );

  tool(
    "set_folder_sharing",
    { title: "Set folder sharing", description: "Replace who a team folder is shared with: 'everyone' (edit, view, or null for nobody-by-default) and the full list of people with a level. This REPLACES the existing list, so call get_folder_sharing first and send the whole intended list. Only the folder's owner (or an organization owner) can.", inputSchema: { folder_id: z.string(), everyone: GrantArg.nullable().default(null), members: z.array(z.object({ user_id: z.string(), level: GrantArg })).default([]) } },
    async ({ folder_id, everyone, members }: { folder_id: string; everyone: "edit" | "view" | null; members: { user_id: string; level: "edit" | "view" }[] }) =>
      ok(await library.setFolderSharing(user, folder_id, { everyone: everyone ? grant(everyone) : null, members: members.map((m) => ({ userId: m.user_id, level: grant(m.level) })) })),
  );

  tool(
    "duplicate_course",
    { title: "Duplicate course", description: "Copy a course (lessons, blocks, theme, question banks, glossary). The copy is yours and private, in the same folder when you can add to it. Review links, comments, live packages and sharing aren't copied. Needs view access.", inputSchema: { course_id: z.string() } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const r = await library.duplicateCourse(user, course_id);
      return ok({ id: r.id, title: r.title, editor_url: editorUrl(r.id) });
    },
  );

  tool(
    "restore_course",
    { title: "Restore course", description: "Bring a deleted course back from Deleted (within 30 days of deletion), to the folder it was in. Only its owner or an organization owner can.", inputSchema: { course_id: z.string() } },
    async ({ course_id }: { course_id: string }) => {
      const r = await library.restoreCourse(user, course_id);
      return ok({ restored: course_id, title: r.title, editor_url: editorUrl(course_id) });
    },
  );


  /* ---------------------------------------------------------- brand kits */

  const kitUrl = (id: string) => `${PUBLIC_URL}/brand/${id}`;
  const kitSummary = (r: KitRow) => ({
    id: r.id,
    name: r.name,
    is_default: r.isDefault,
    version: r.version,
    colors: { primary: r.kit.colors.primary, secondary: r.kit.colors.secondary, accent: r.kit.colors.accent, neutral: r.kit.colors.neutral },
    fonts: { heading: r.kit.typography.heading.family, body: r.kit.typography.body.family },
    shape: r.kit.shape,
    mode: r.kit.mode,
    locks: r.kit.locks,
    has_logo: !!(r.kit.logo.primary ?? r.kit.logo.onDark),
    has_voice_guidance: !!(r.kit.guidance.voice || r.kit.guidance.do.length),
    editor_url: kitUrl(r.id),
  });
  const kitDetail = (r: KitRow) => ({ ...kitSummary(r), kit: r.kit, contrast: contrastReport(r.kit) });

  const KitFields = {
    name: z.string().min(1).max(80).optional(),
    description: z.string().max(500).optional(),
    colors: z.object({ primary: z.string().optional(), secondary: z.string().nullable().optional(), accent: z.string().nullable().optional(), neutral: z.string().nullable().optional() }).optional().describe("Any CSS colors. null removes a color"),
    heading_font: z.string().optional().describe("A Google Fonts family (self-hosted automatically) or a bundled one: Inter, Manrope, Fraunces, Space Grotesk, DM Sans"),
    body_font: z.string().optional(),
    heading_weight: z.number().int().min(100).max(900).optional(),
    shape: z.enum(["sharp", "soft", "round"]).optional(),
    mode: z.enum(["light", "dark"]).optional(),
    motion: z.enum(["calm", "crisp", "playful", "cinematic"]).optional(),
    base: z.enum(Object.keys(PRESETS) as [string, ...string[]]).optional().describe("Starter theme whose structure (cards, heading scale) the kit builds on"),
    logo_url: z.string().url().optional().describe("Public image URL of the logo for light backgrounds"),
    logo_on_dark_url: z.string().url().optional(),
    voice: z.string().max(4000).optional().describe("Voice and tone guidance for writing"),
    do: z.array(z.string().max(400)).max(20).optional(),
    dont: z.array(z.string().max(400)).max(20).optional(),
    imagery: z.string().max(2000).optional(),
    locks: z.array(z.enum(["colors", "typography", "shape", "mode", "motion", "logo"])).optional().describe("Owners only: parts courses can't override (people or AI)"),
  };
  type KitFieldArgs = { name?: string; description?: string; colors?: { primary?: string; secondary?: string | null; accent?: string | null; neutral?: string | null }; heading_font?: string; body_font?: string; heading_weight?: number; shape?: "sharp" | "soft" | "round"; mode?: "light" | "dark"; motion?: "calm" | "crisp" | "playful" | "cinematic"; base?: string; logo_url?: string; logo_on_dark_url?: string; voice?: string; do?: string[]; dont?: string[]; imagery?: string; locks?: BrandKit["locks"] };

  /** Fold agent-supplied fields into a kit, sourcing fonts and logos as needed. */
  async function withFields(base: BrandKitInput, a: KitFieldArgs): Promise<BrandKit> {
    const kit = BrandKit.parse(base);
    if (a.name) kit.name = a.name;
    if (a.description !== undefined) kit.description = a.description;
    if (a.colors) {
      const { normalizeColor } = await import("@carmia/brand");
      for (const k of ["primary", "secondary", "accent", "neutral"] as const) {
        const v = a.colors[k];
        if (v === undefined) continue;
        if (v === null) {
          if (k === "primary") throw new Error("A kit needs a primary color.");
          delete kit.colors[k];
          continue;
        }
        const hex = normalizeColor(v);
        if (!hex) throw new Error(`colors.${k}: "${v}" isn't a color.`);
        kit.colors[k] = hex;
      }
    }
    if (a.heading_font) kit.typography.heading = await fontFromGoogle(a.heading_font, "heading", user.id, a.heading_weight ?? kit.typography.heading.weight);
    else if (a.heading_weight) kit.typography.heading.weight = a.heading_weight;
    if (a.body_font) kit.typography.body = await fontFromGoogle(a.body_font, "body", user.id);
    for (const k of ["shape", "mode", "motion", "base"] as const) if (a[k]) (kit as Record<string, unknown>)[k] = a[k];
    for (const [field, url] of [["primary", a.logo_url], ["onDark", a.logo_on_dark_url]] as const) {
      if (!url) continue;
      const img = await importUrlImage(url, user.id);
      kit.logo[field] = { src: img.src, alt: `${kit.name} logo`, decorative: false, focal: { x: 0.5, y: 0.5 }, width: img.width, height: img.height };
    }
    if (a.voice !== undefined) kit.guidance.voice = a.voice;
    if (a.do) kit.guidance.do = a.do;
    if (a.dont) kit.guidance.dont = a.dont;
    if (a.imagery !== undefined) kit.guidance.imagery = a.imagery;
    if (a.locks) {
      if (user.role !== "OWNER") throw new Error("Only an owner can lock or unlock a brand kit.");
      kit.locks = a.locks;
    }
    return kit;
  }

  tool(
    "list_brand_kits",
    { title: "List brand kits", description: "The organization's brand kits (colors, fonts, logo, voice). Apply one to a course with apply_brand_kit, or pass brand_kit_id to create_course.", annotations: { readOnlyHint: true } },
    async () => ok((await listKits()).map(kitSummary)),
  );

  tool(
    "get_brand_kit",
    { title: "Get brand kit", description: "A brand kit in full, including voice and tone, do/don't rules and imagery guidance. Follow the guidance when writing or choosing images for a course in this brand.", inputSchema: { kit_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ kit_id }: { kit_id: string }) => {
      const r = await getKit(kit_id);
      return r ? ok(kitDetail(r)) : fail(`No brand kit with id ${kit_id}. Use list_brand_kits.`);
    },
  );

  tool(
    "import_brand_kit",
    {
      title: "Import brand kit",
      description:
        "Create a brand kit from a website (url), or from brand documents you have, such as a Claude/ChatGPT design-skill package (files: { 'SKILL.md': '…', 'references/colors.md': '…' }), a design-token JSON, CSS variables or a Tailwind config (text). Color roles, fonts (self-hosted from Google Fonts when possible), logos and voice guidance are extracted, and the theme is checked for WCAG AA. Review the result, fix anything with update_brand_kit, then apply it.",
      inputSchema: {
        url: z.string().optional().describe("A brand's website, e.g. https://example.com"),
        files: z.record(z.string(), z.string()).optional().describe("Text files of a skill package or design-system folder, keyed by path"),
        text: z.string().optional().describe("One pasted document: SKILL.md, tokens JSON, CSS or Tailwind config"),
        filename: z.string().optional().describe("Name of the pasted document, e.g. tokens.json"),
        name: z.string().optional().describe("Name for the kit (default: detected)"),
      },
    },
    async (a: { url?: string; files?: Record<string, string>; text?: string; filename?: string; name?: string }) => {
      const source = a.url ? { url: a.url } : a.files ? { files: a.files, name: a.name } : a.text ? { text: a.text, filename: a.filename } : null;
      if (!source) return fail("Give a url, files or text to import from.");
      const r = await importBrand(source, user, { name: a.name });
      return ok({ ...kitDetail(r.row), notes: r.notes }, `Imported "${r.row.name}". Check the colors and fonts (preview_brand_kit shows a sample), adjust with update_brand_kit, then apply_brand_kit. The owner can review it at ${kitUrl(r.row.id)}`);
    },
  );

  tool(
    "create_brand_kit",
    { title: "Create brand kit", description: "Create a brand kit from fields you specify (for example ones you extracted from brand guidelines). Fonts are self-hosted from Google Fonts automatically.", inputSchema: { ...KitFields, name: z.string().min(1).max(80), colors: KitFields.colors.unwrap().extend({ primary: z.string() }) } },
    async (a: KitFieldArgs & { name: string }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't create brand kits.");
      const kit = await withFields({ name: a.name, colors: { primary: a.colors!.primary! }, provenance: { source: "manual", origin: agent, confidence: {}, notes: [] } }, a);
      const row = await createKit(user, kit);
      return ok(kitDetail(row), `Created the "${row.name}" brand kit. Apply it with apply_brand_kit.`);
    },
  );

  tool(
    "update_brand_kit",
    { title: "Update brand kit", description: "Change a brand kit's colors, fonts, shape, mode, motion, logo or guidance. Courses using the kit keep their snapshot until it's re-applied.", inputSchema: { kit_id: z.string(), ...KitFields } },
    async ({ kit_id, ...a }: KitFieldArgs & { kit_id: string }) => {
      const r = await getKit(kit_id);
      if (!r) return fail(`No brand kit with id ${kit_id}.`);
      if (!canEditKit(user, r.kit)) return fail("This brand kit is locked. Only an owner can change it.");
      const kit = await withFields(r.kit, a);
      const saved = await saveKit(user, kit_id, kit, r.version);
      return ok(kitDetail(saved), "Brand kit updated. Re-apply it to courses with apply_brand_kit to pick up the changes.");
    },
  );

  tool(
    "apply_brand_kit",
    { title: "Apply brand kit", description: "Brand a course in one call: colors, fonts, shape, motion, light/dark mode and the cover logo. Replaces the course's theme. Every text color is solved for WCAG AA.", inputSchema: { course_id: z.string(), kit_id: z.string() } },
    async ({ course_id, kit_id }: { course_id: string; kit_id: string }) => {
      await assertCourse(course_id, "edit");
      const { kit, report } = await applyKitToCourse(course_id, kit_id, user, agent);
      const g = kit.kit.guidance;
      const voice = [g.voice && `Voice: ${g.voice}`, g.do.length && `Do: ${g.do.join("; ")}`, g.dont.length && `Don't: ${g.dont.join("; ")}`, g.imagery && `Imagery: ${g.imagery}`].filter(Boolean).join("\n");
      return ok({ course_id, kit: kitSummary(kit), contrast: { pass: report.pass, adjustments: report.adjustments } }, `Applied "${kit.name}" to the course. Use render_preview to see it.${voice ? `\n\nWrite and choose images in the brand's voice:\n${voice.slice(0, 1500)}` : ""}`);
    },
  );

  tool(
    "preview_brand_kit",
    { title: "Preview brand kit", description: "Screenshot a sample lesson styled with a brand kit, to check its colors, type and logo before applying it.", inputSchema: { kit_id: z.string(), mode: z.enum(["light", "dark"]).optional().describe("Default: the kit's mode") }, annotations: { readOnlyHint: true } },
    async ({ kit_id, mode }: { kit_id: string; mode?: "light" | "dark" }) => {
      const r = await getKit(kit_id);
      if (!r) return fail(`No brand kit with id ${kit_id}.`);
      const course = brandSampleCourse(mode ? { ...r.kit, mode } : r.kit, { id: r.id, version: r.version });
      const shot = await renderLesson(course, course.lessons[0]!.id, "desktop", 1);
      return { content: [{ type: "text", text: `${r.name}: sample lesson (section 1 of ${shot.sections}).` }, { type: "image", data: shot.data, mimeType: "image/jpeg" }] };
    },
  );


  /* -------------------------------------------------------------- quizzes */

  tool(
    "get_question_schema",
    { title: "Question schema", description: "JSON Schema for questions (single, multiple, fill-in, matching, ordering, hotspot, numeric, likert, reflection), quiz settings and question banks, with an example of each kind. Questions are used in knowledge-check blocks, quiz lessons and banks.", annotations: { readOnlyHint: true } },
    async () => {
      const { Question, QuestionKind, QuizSettings, starterQuestion } = await import("@carmia/schema");
      return ok({
        question_schema: z.toJSONSchema(Question, { io: "input", unrepresentable: "any" }),
        quiz_settings_schema: z.toJSONSchema(QuizSettings, { io: "input", unrepresentable: "any" }),
        examples: Object.fromEntries(QuestionKind.options.map((k) => [k, starterQuestion(k)])),
        notes: "single: exactly one choice correct. multiple: one or more correct. fill-in: list every accepted spelling in answers (case-insensitive unless caseSensitive). matching: pairs of prompt→match, shown shuffled. ordering: sequence in the CORRECT order, shown shuffled. hotspot: needs image plus regions (x, y, w, h as 0–1 fractions of the image, a descriptive label each, at least one correct, add distractor regions). numeric: numeric.answer with numeric.tolerance, input 'field' or 'slider' (min/max/step/unit). likert: a statement rated on scale.points (3–7) between scale.low and scale.high; no right answer, never scored. reflection: free text, optional sampleAnswer shown afterwards and minWords; never scored. confidence: true asks How sure are you? before submitting (scored kinds). Quiz skipLessons makes the quiz a pre-test: passing completes those lessons. A knowledge-check block takes the same fields as content (plus bankId to show a random bank question).",
      });
    },
  );

  tool(
    "update_quiz",
    {
      title: "Update quiz",
      description: "Change a quiz lesson: settings (passingScore, attempts, shuffleQuestions, shuffleAnswers, timeLimit, feedback, reveal, retryMissedOnly, requirePass, draws), replace all questions, or append questions.",
      inputSchema: {
        course_id: z.string(),
        lesson_id: z.string(),
        settings: z.record(z.string(), z.unknown()).optional(),
        questions: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces every question"),
        add_questions: z.array(z.record(z.string(), z.unknown())).optional(),
      },
    },
    async ({ course_id, lesson_id, settings, questions, add_questions }: { course_id: string; lesson_id: string; settings?: Record<string, unknown>; questions?: Record<string, unknown>[]; add_questions?: Record<string, unknown>[] }) => {
      await assertCourse(course_id);
      const quiz = await live(
        course_id,
        (doc) => {
          const lesson = readCourse(doc).lessons.find((l) => l.id === lesson_id);
          if (!lesson) throw new Error(`No lesson ${lesson_id}.`);
          if (lesson.type !== "quiz") throw new Error(`"${lesson.title}" isn't a quiz lesson.`);
          for (const [k, v] of Object.entries(settings ?? {})) if (k !== "questions") setLessonField(doc, lesson_id, ["quiz", k], k === "draws" ? withIds(v) : v);
          if (questions) setLessonField(doc, lesson_id, ["quiz", "questions"], withIds(questions));
          for (const q of add_questions ?? []) editLessonArray(doc, lesson_id, ["quiz", "questions"], { insert: withIds([q])[0] });
          return readCourse(doc).lessons.find((l) => l.id === lesson_id)!.quiz;
        },
        true,
      );
      return ok({ passingScore: quiz?.passingScore, questions: quiz?.questions.length, draws: quiz?.draws }, "Quiz updated. validate_course checks every answer key.");
    },
  );

  tool(
    "create_question_bank",
    { title: "Create question bank", description: "Add a pool of questions to a course. Quizzes draw random questions from it (update_quiz settings.draws: [{ bankId, count }]) and knowledge checks can show one at random (content.bankId).", inputSchema: { course_id: z.string(), title: z.string().min(1), questions: z.array(z.record(z.string(), z.unknown())).default([]) } },
    async ({ course_id, title, questions }: { course_id: string; title: string; questions: Record<string, unknown>[] }) => {
      await assertCourse(course_id, "edit");
      const id = await live(course_id, (doc) => addBank(doc, { title, questions: withIds(questions) }), true);
      return ok({ bank_id: id, questions: questions.length });
    },
  );

  tool(
    "update_question_bank",
    { title: "Update question bank", description: "Rename a bank, replace or append its questions, or delete it. A bank linked to the question library (libraryId in get_course) can't be edited here: change it with update_library_bank and refresh the course with use_library_bank, or pass unlink: true to make it this course's own.", inputSchema: { course_id: z.string(), bank_id: z.string(), title: z.string().optional(), questions: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces every question"), add_questions: z.array(z.record(z.string(), z.unknown())).optional(), unlink: z.boolean().optional().describe("Detach from the question library so it can be edited here"), delete: z.boolean().optional() }, annotations: { destructiveHint: true } },
    async ({ course_id, bank_id, title, questions, add_questions, unlink, delete: del }: { course_id: string; bank_id: string; title?: string; questions?: Record<string, unknown>[]; add_questions?: Record<string, unknown>[]; unlink?: boolean; delete?: boolean }) => {
      await assertCourse(course_id, "edit");
      await live(
        course_id,
        (doc) => {
          if (del) return deleteBank(doc, bank_id);
          const current = readCourse(doc).banks.find((b) => b.id === bank_id);
          if (!current) throw new Error(`No question bank ${bank_id}`);
          if (unlink) {
            setBankField(doc, bank_id, ["libraryId"], undefined);
            setBankField(doc, bank_id, ["libraryVersion"], undefined);
          } else if (current.libraryId && (title || questions || add_questions)) throw new Error(`"${current.title}" is linked to the question library. Edit it there (update_library_bank) and refresh this course with use_library_bank, or pass unlink: true to edit it here.`);
          if (title) setBankField(doc, bank_id, ["title"], title);
          if (questions) setBankField(doc, bank_id, ["questions"], withIds(questions));
          for (const q of add_questions ?? []) editBankArray(doc, bank_id, ["questions"], { insert: withIds([q])[0] });
        },
        true,
      );
      return ok({ bank_id, deleted: !!del });
    },
  );

  /* -------------------------------------------------------- question library */

  tool(
    "list_library_banks",
    { title: "List library question banks", description: "The organization's shared question library. Add one to a course with use_library_bank; courses hold a linked copy and update it when they choose.", inputSchema: {}, annotations: { readOnlyHint: true } },
    async () => ok({ banks: (await listLibraryBanks()).map((b) => ({ id: b.id, title: b.title, description: b.description, version: b.version, questions: b.questions, updated: b.updatedAt })) }),
  );

  tool(
    "create_library_bank",
    { title: "Create library question bank", description: "Add a bank of questions to the shared library (see get_question_schema for question shapes). Then use_library_bank puts it in a course.", inputSchema: { title: z.string().min(1), description: z.string().optional(), questions: z.array(z.record(z.string(), z.unknown())).default([]) } },
    async ({ title, description, questions }: { title: string; description?: string; questions: Record<string, unknown>[] }) => {
      const r = await createLibraryBank(user, { title, description, questions: withIds(questions) });
      return ok({ library_bank_id: r.id, version: r.version, questions: questions.length });
    },
  );

  tool(
    "update_library_bank",
    { title: "Update library question bank", description: "Rename a library bank, replace its questions, or append more. This makes a new version; courses using the bank are offered the update and keep their current copy until they take it (use_library_bank).", inputSchema: { library_bank_id: z.string(), title: z.string().optional(), description: z.string().optional(), questions: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces every question"), add_questions: z.array(z.record(z.string(), z.unknown())).optional() } },
    async ({ library_bank_id, title, description, questions, add_questions }: { library_bank_id: string; title?: string; description?: string; questions?: Record<string, unknown>[]; add_questions?: Record<string, unknown>[] }) => {
      const cur = await getLibraryBank(library_bank_id);
      if (!cur) return fail(`No library bank ${library_bank_id}. Use list_library_banks.`);
      const next = questions ? withIds(questions) : add_questions ? [...cur.items, ...withIds(add_questions)] : undefined;
      const r = await updateLibraryBank(user, library_bank_id, { title, description, questions: next }, cur.version);
      return ok({ library_bank_id, version: r.version, questions: (next ?? cur.items).length });
    },
  );

  tool(
    "use_library_bank",
    { title: "Use a library question bank in a course", description: "Add a library bank to a course as a linked copy, or, if the course already has it, update that copy to the latest version. Quizzes then draw from it with settings.draws: [{ bankId, count }] using the returned bank_id.", inputSchema: { course_id: z.string(), library_bank_id: z.string() } },
    async ({ course_id, library_bank_id }: { course_id: string; library_bank_id: string }) => {
      await assertCourse(course_id, "edit");
      const lib = await getLibraryBank(library_bank_id);
      if (!lib) return fail(`No library bank ${library_bank_id}. Use list_library_banks.`);
      const result = await live(
        course_id,
        (doc) => {
          const have = readCourse(doc).banks.find((b) => b.libraryId === library_bank_id);
          if (!have) return { bank_id: addBank(doc, { title: lib.title, questions: lib.items, libraryId: lib.id, libraryVersion: lib.version }), action: "added" };
          setBankField(doc, have.id, ["title"], lib.title);
          setBankField(doc, have.id, ["questions"], lib.items);
          setBankField(doc, have.id, ["libraryVersion"], lib.version);
          return { bank_id: have.id, action: have.libraryVersion === lib.version ? "already current" : "updated" };
        },
        true,
      );
      return ok({ ...result, version: lib.version, questions: lib.items.length });
    },
  );

  tool(
    "save_bank_to_library",
    { title: "Save a course's bank to the library", description: "Share one of a course's question banks with the whole organization. The course's bank becomes linked to the new library bank.", inputSchema: { course_id: z.string(), bank_id: z.string(), description: z.string().optional() } },
    async ({ course_id, bank_id, description }: { course_id: string; bank_id: string; description?: string }) => {
      await assertCourse(course_id, "edit");
      const bank = (await live(course_id, (doc) => readCourse(doc))).banks.find((b) => b.id === bank_id);
      if (!bank) return fail(`No question bank ${bank_id} in that course.`);
      if (bank.libraryId) return fail(`"${bank.title}" is already linked to the library.`);
      const r = await createLibraryBank(user, { title: bank.title, description, questions: bank.questions });
      await live(course_id, (doc) => (setBankField(doc, bank_id, ["libraryId"], r.id), setBankField(doc, bank_id, ["libraryVersion"], r.version)), true);
      return ok({ library_bank_id: r.id, version: r.version, questions: bank.questions.length });
    },
  );

  /* -------------------------------------------------------------- lessons */

  tool(
    "add_lesson",
    {
      title: "Add lesson",
      description:
        "Add a lesson (optionally with blocks) at a position (0-based; default: end). template_id (from list_templates, e.g. builtin:lesson-intro, builtin:lesson-practice, builtin:lesson-summary, or any saved template) fills the lesson with that template's blocks, after any blocks you pass; then edit them with update_block.",
      inputSchema: { course_id: z.string(), lesson: LessonArg, position: z.number().int().min(0).optional(), template_id: z.string().optional() },
    },
    async ({ course_id, lesson, position, template_id }: { course_id: string; lesson: LessonArgs; position?: number; template_id?: string }) => {
      await assertCourse(course_id, "edit");
      if (template_id) {
        const t = await templateWithBlocks(template_id);
        if (!t) throw new Error(`No template ${template_id}. Use list_templates.`);
        if (lesson.type === "quiz") throw new Error("A template fills a lesson, not a quiz.");
        lesson.blocks = [...lesson.blocks, ...(t.blocks as never[])];
      }
      // Validate every block first so a bad one doesn't leave a half-built lesson.
      lesson.blocks = lesson.blocks.map(prepBlock);
      lesson.blocks.forEach((b, i) => {
        const r = Block.safeParse({ ...b, id: "x" });
        if (!r.success) throw new Error(`blocks.${i}: ${explain(r.error).replace(/\n/g, `\nblocks.${i}: `)}`);
      });
      const id = await live(course_id, (doc) => {
        const lid = addLesson(doc, { title: lesson.title, section: lesson.section, description: lesson.description, type: lesson.type, quiz: lesson.type === "quiz" ? withIds(lesson.quiz ?? {}) : undefined }, position);
        for (const b of lesson.blocks) addBlock(doc, lid, b as never, undefined, "fill");
        return lid;
      }, true);
      return ok({ lesson_id: id });
    },
  );

  tool(
    "update_lesson",
    { title: "Update lesson", description: "Rename a lesson, change its description or header ({ style: plain|band|image, image?: Media }), or start a section at it (section: a heading shown above it in the menu; \"\" removes it). author_id credits one person in this lesson's header instead of all the course's authors: \"main\" for course.author, an id from course.authors, or \"\" for everyone.", inputSchema: { course_id: z.string(), lesson_id: z.string(), title: z.string().optional(), section: z.string().max(120).optional(), description: z.string().optional(), header: z.record(z.string(), z.unknown()).optional(), author_id: z.string().optional() } },
    async ({ course_id, lesson_id, section, author_id, ...patch }: { course_id: string; lesson_id: string; title?: string; section?: string; description?: string; header?: Record<string, unknown>; author_id?: string }) => {
      await live(
        course_id,
        (doc) => {
          if (author_id) {
            const c = doc.getMap("course").toJSON() as { author?: unknown; authors?: { id: string }[] };
            const ok = author_id === "main" ? !!c.author : (c.authors ?? []).some((a) => a.id === author_id);
            if (!ok) throw new Error(`No author "${author_id}" in this course: use "main" or an id from course.authors (update_course authors adds people).`);
          }
          updateLesson(doc, lesson_id, { ...(defined(patch) as object), ...(section !== undefined && { section: section.trim() || null }), ...(author_id !== undefined && { authorId: author_id || null }) } as never);
        },
        true,
      );
      return ok({ updated: lesson_id });
    },
  );

  tool(
    "move_lesson",
    { title: "Move lesson", description: "Move a lesson to a new 0-based position.", inputSchema: { course_id: z.string(), lesson_id: z.string(), position: z.number().int().min(0) } },
    async ({ course_id, lesson_id, position }: { course_id: string; lesson_id: string; position: number }) => {
      await live(course_id, (doc) => moveLesson(doc, lesson_id, position), true);
      return ok({ moved: lesson_id, position });
    },
  );

  tool(
    "delete_lesson",
    { title: "Delete lesson", description: "Delete a lesson and its blocks. A course keeps at least one lesson.", inputSchema: { course_id: z.string(), lesson_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ course_id, lesson_id }: { course_id: string; lesson_id: string }) => {
      await live(course_id, (doc) => deleteLesson(doc, lesson_id), true);
      return ok({ deleted: lesson_id });
    },
  );

  tool(
    "duplicate_lesson",
    { title: "Duplicate lesson", description: "Copy a lesson and all its blocks (fresh ids), placed right after it, titled \"… (copy)\".", inputSchema: { course_id: z.string(), lesson_id: z.string() } },
    async ({ course_id, lesson_id }: { course_id: string; lesson_id: string }) => ok({ lesson_id: await live(course_id, (doc) => duplicateLesson(doc, lesson_id), true) }),
  );

  /* --------------------------------------------------------------- blocks */

  tool(
    "add_blocks",
    {
      title: "Add blocks",
      description: "Insert one or more blocks into a lesson at a 0-based position (default: end). All blocks are validated before any is inserted. Ids (for blocks and list items) are generated for you. Rich text fields use a small HTML subset: p, strong, em, u, a[href], code, mark, ul, ol, li.",
      inputSchema: { course_id: z.string(), lesson_id: z.string(), blocks: z.array(BlockArg).min(1), position: z.number().int().min(0).optional() },
    },
    async ({ course_id, lesson_id, blocks: raw, position }: { course_id: string; lesson_id: string; blocks: Record<string, unknown>[]; position?: number }) => {
      const blocks = raw.map(prepBlock);
      blocks.forEach((b, i) => {
        const r = Block.safeParse({ ...b, id: "x" });
        if (!r.success) throw new Error(`blocks.${i}: ${explain(r.error).replace(/\n/g, `\nblocks.${i}: `)}`);
      });
      const ids = await live(course_id, (doc) => blocks.map((b, i) => addBlock(doc, lesson_id, b as never, position === undefined ? undefined : position + i, "fill")), true);
      return ok({ block_ids: ids });
    },
  );

  tool(
    "list_templates",
    { title: "List block templates", description: "Reusable runs of blocks: built-in ones (ids start with builtin:; group 'lesson' = whole-lesson templates, 'canvas' = canvas layouts) and ones your team saved. Insert one into a lesson with insert_template, or start a new lesson from one with add_lesson's template_id.", annotations: { readOnlyHint: true } },
    async () => ok({ templates: await listTemplates() }),
  );

  tool(
    "insert_template",
    {
      title: "Insert block template",
      description: "Insert a template's blocks into a lesson at a 0-based position (default: end). Every block gets fresh ids. Then edit the content with update_block.",
      inputSchema: { course_id: z.string(), lesson_id: z.string(), template_id: z.string(), position: z.number().int().min(0).optional() },
    },
    async ({ course_id, lesson_id, template_id, position }: { course_id: string; lesson_id: string; template_id: string; position?: number }) => {
      await assertCourse(course_id, "edit");
      const blocks = await templateBlocks(template_id);
      if (!blocks) throw new Error(`No template ${template_id}. Use list_templates.`);
      const ids = await live(course_id, (doc) => blocks.map((b, i) => addBlock(doc, lesson_id, b as never, position === undefined ? undefined : position + i)), true);
      return ok({ block_ids: ids });
    },
  );

  tool(
    "save_template",
    {
      title: "Save blocks as a template",
      description: "Save blocks from a lesson (in lesson order) as a template the whole team can insert. Course-specific links (lesson jumps, question banks, glossary and footnote references) are removed.",
      inputSchema: { course_id: z.string(), block_ids: z.array(z.string()).min(1).max(40), name: z.string().min(1).max(80), description: z.string().max(240).optional() },
    },
    async ({ course_id, block_ids, name, description }: { course_id: string; block_ids: string[]; name: string; description?: string }) => {
      const course = await readLiveCourse(course_id, user);
      if (!course) throw new Error("That course doesn't exist.");
      const all = course.lessons.flatMap((l) => l.blocks);
      const blocks = all.filter((b) => block_ids.includes(b.id));
      const missing = block_ids.filter((id) => !all.some((b) => b.id === id));
      if (missing.length) throw new Error(`No block ${missing.join(", ")} in this course.`);
      return ok(await saveTemplate(user, { name, description, blocks }));
    },
  );

  tool(
    "delete_template",
    { title: "Delete template", description: "Delete a saved template for everyone in the organization. Built-in templates can't be deleted; only the person who saved it (or an owner) can. Confirm with the user first.", inputSchema: { template_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ template_id }: { template_id: string }) => {
      await deleteTemplate(user, template_id);
      return ok({ deleted: template_id });
    },
  );

  /* ------------------------------------------------------------ snapshots */

  tool(
    "list_snapshots",
    { title: "List snapshots", description: "The course's version history (newest first): named snapshots and automatic ones saved before each restore. The course keeps its 50 most recent.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      const { listSnapshots } = await import("../snapshots");
      return ok((await listSnapshots(user, course_id)).map((x) => ({ id: x.id, name: x.name, automatic: x.auto, lessons: x.lessons, blocks: x.blocks, created_at: x.createdAt, created_by: x.createdBy })));
    },
  );

  tool(
    "save_snapshot",
    { title: "Save snapshot", description: "Save the course as it is now under a name, to come back to later (good before a big rewrite).", inputSchema: { course_id: z.string(), name: z.string().min(1).max(120) } },
    async ({ course_id, name }: { course_id: string; name: string }) => {
      const { createSnapshot } = await import("../snapshots");
      return ok({ snapshot_id: await createSnapshot(user, course_id, name) });
    },
  );

  tool(
    "restore_snapshot",
    {
      title: "Restore snapshot",
      description: "Put the course back to a snapshot, for everyone editing it. The current version is saved first as an automatic snapshot, so a restore can itself be undone by restoring that. Confirm with the user first.",
      inputSchema: { course_id: z.string(), snapshot_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, snapshot_id }: { course_id: string; snapshot_id: string }) => {
      const { listSnapshots, restoreSnapshot } = await import("../snapshots");
      if (!(await listSnapshots(user, course_id)).some((x) => x.id === snapshot_id)) throw new Error("That snapshot doesn't belong to this course. Use list_snapshots.");
      await restoreSnapshot(user, snapshot_id);
      return ok({ restored: snapshot_id }, "Restored. The previous version was saved as an automatic snapshot.");
    },
  );

  tool(
    "delete_snapshot",
    { title: "Delete snapshot", description: "Delete one snapshot from the course's version history. Confirm with the user first.", inputSchema: { course_id: z.string(), snapshot_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ course_id, snapshot_id }: { course_id: string; snapshot_id: string }) => {
      const { deleteSnapshot, listSnapshots } = await import("../snapshots");
      if (!(await listSnapshots(user, course_id)).some((x) => x.id === snapshot_id)) throw new Error("That snapshot doesn't belong to this course. Use list_snapshots.");
      await deleteSnapshot(user, snapshot_id);
      return ok({ deleted: snapshot_id });
    },
  );

  tool(
    "update_block",
    {
      title: "Update block",
      description:
        "Change a block's variant, style, content, narration or notes (a Training Deck's speaker notes, plain text; null removes them). Objects are merged; arrays (e.g. items) are replaced whole, so send the complete list. narration is the block's audio: { src, transcript (rich text, strongly recommended), position: top|bottom } (null removes it; narrate_block creates one with an AI voice). To change a block's type, add a new block and delete the old one.",
      inputSchema: { course_id: z.string(), block_id: z.string(), variant: z.string().optional(), style: z.record(z.string(), z.unknown()).optional(), content: z.record(z.string(), z.unknown()).optional(), narration: z.union([z.record(z.string(), z.unknown()), z.null()]).optional(), notes: z.union([z.string().max(5000), z.null()]).optional() },
    },
    async ({ course_id, block_id, ...patch }: { course_id: string; block_id: string; variant?: string; style?: Record<string, unknown>; content?: Record<string, unknown>; narration?: Record<string, unknown> | null; notes?: string | null }) => {
      // Only send keys that were provided: an undefined value would mean "remove" to the merge.
      const clean = Object.fromEntries(Object.entries({ ...patch, content: patch.content && withIds(patch.content) }).filter(([, v]) => v !== undefined));
      await live(course_id, (doc) => updateBlock(doc, block_id, clean), true);
      return ok({ updated: block_id });
    },
  );

  tool(
    "narrate_block",
    {
      title: "Narrate a block with an AI voice",
      description:
        "Create audio narration for a block with an AI voice (only when the server has a text-to-speech service: the error says so otherwise). text is the script, read as written and kept as the transcript; leave it out to read the block's own text. voice is one of the voices the server offers (the error lists them if it's unknown). position puts the player above (top) or below (bottom, default) the content.",
      inputSchema: { course_id: z.string(), block_id: z.string(), text: z.string().max(4000).optional(), voice: z.string().optional(), position: z.enum(["top", "bottom"]).optional() },
    },
    async ({ course_id, block_id, text, voice, position }: { course_id: string; block_id: string; text?: string; voice?: string; position?: "top" | "bottom" }) => {
      await assertCourse(course_id, "edit");
      const { ttsConfig, synthesize } = await import("../tts");
      const cfg = ttsConfig();
      if (!cfg.enabled) throw new Error("No text-to-speech service is connected to this Carmia server, so AI narration isn't available. Upload or record narration in the editor instead.");
      if (voice && !cfg.voices.includes(voice)) throw new Error(`Unknown voice "${voice}". Voices: ${cfg.voices.join(", ")}.`);
      const { blockScript } = await import("../narration-script");
      const script = text?.trim() || (await live(course_id, (doc) => blockScript(findBlock(doc, block_id).block.toJSON().content)));
      if (!script) throw new Error("The block has no text to read; pass text.");
      const audio = await synthesize(user.id, script, voice ?? cfg.voices[0]!);
      const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const transcript = script.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
      await live(course_id, (doc) => updateBlock(doc, block_id, { narration: { src: audio.src, transcript, position: position ?? "bottom", source: "ai", voice: audio.voice } }), true);
      return ok({ narrated: block_id, voice: audio.voice, characters: script.length });
    },
  );

  tool(
    "update_canvas",
    {
      title: "Update a custom canvas",
      description:
        "Edit a 'canvas' block piece by piece instead of resending it whole. Operations run in this order: settings, variables, remove, add, update, then device layouts. Elements and triggers you add keep the ids you give them (give elements ids so triggers can point at them). update_* entries are { id, ...fields } and merge shallowly (a nested object such as frame, states, entrance or devices is replaced whole). Device layouts: a canvas can have a tablet layout (screens 560-1024 px) and a phone layout (under 560 px) where each element has its own frame (devices.tablet.frame / devices.phone.frame, in % of that layout's canvas) or is hidden (devices.phone.hide). Use phone_layout: 'auto' to start one as a single stacked column, then adjust frames with update_elements. Returns the canvas's problems (broken references, missing labels, elements nothing shows, elements off a layout's canvas).",
      inputSchema: {
        course_id: z.string(),
        block_id: z.string(),
        settings: z.object({ title: z.string().optional(), aspect: z.enum(["16:9", "3:2", "4:3", "1:1", "4:5"]).optional(), small: z.enum(["stack", "scale"]).optional().describe("Phones without a phone layout: stack or scale") }).optional(),
        tablet_layout: z.union([z.object({ aspect: z.enum(["16:9", "3:2", "4:3", "1:1", "4:5"]) }), z.literal("remove")]).optional().describe("Turn on a tablet layout with this shape (elements start at their desktop frames), or 'remove' it"),
        phone_layout: z
          .union([z.literal("auto"), z.object({ aspect: z.enum(["1:1", "4:5", "3:4", "2:3", "9:16"]) }), z.literal("remove")])
          .optional()
          .describe("'auto': a stacked single-column phone layout (replaces any phone frames); { aspect }: turn one on (or change its shape) keeping element frames; 'remove': phones stack or scale again"),
        variables: z.array(z.record(z.string(), z.unknown())).optional().describe("Replaces the variable list: [{ id, name, initial }]"),
        add_elements: z.array(z.record(z.string(), z.unknown())).optional().describe("New elements, drawn on top of the existing ones (see get_block_schema('canvas'))"),
        update_elements: z.array(z.record(z.string(), z.unknown())).optional(),
        remove_elements: z.array(z.string()).optional().describe("Element ids. Triggers listening to them are removed and actions changing them are dropped"),
        add_triggers: z.array(z.record(z.string(), z.unknown())).optional(),
        update_triggers: z.array(z.record(z.string(), z.unknown())).optional(),
        remove_triggers: z.array(z.string()).optional(),
      },
    },
    async (args: {
      course_id: string; block_id: string; settings?: Record<string, unknown>; variables?: Record<string, unknown>[];
      add_elements?: Record<string, unknown>[]; update_elements?: Record<string, unknown>[]; remove_elements?: string[];
      add_triggers?: Record<string, unknown>[]; update_triggers?: Record<string, unknown>[]; remove_triggers?: string[];
      tablet_layout?: { aspect: string } | "remove"; phone_layout?: "auto" | { aspect: string } | "remove";
    }) => {
      const problems = await live(
        args.course_id,
        (doc) => {
          const block = readCourse(doc).lessons.flatMap((l) => l.blocks).find((b) => b.id === args.block_id);
          if (!block) throw new Error(`No block ${args.block_id}. Use get_course(detail="outline") to find block ids.`);
          if (block.type !== "canvas") throw new Error(`Block ${args.block_id} is a ${block.type}, not a canvas.`);
          const c = structuredClone(block.content) as unknown as Record<string, unknown> & { elements: Record<string, unknown>[]; triggers: Record<string, unknown>[] };
          Object.assign(c, defined(args.settings ?? {}));
          if (args.variables) c.variables = withIds(args.variables);
          const gone = new Set(args.remove_elements ?? []);
          if (gone.size) {
            c.elements = c.elements.filter((e) => !gone.has(e.id as string));
            c.triggers = c.triggers
              .filter((t) => !gone.has(t.element as string))
              .map((t) => ({ ...t, actions: (t.actions as { target?: string }[]).filter((a) => !a.target || !gone.has(a.target)) }))
              .filter((t) => (t.actions as unknown[]).length > 0);
          }
          const dropT = new Set(args.remove_triggers ?? []);
          c.triggers = c.triggers.filter((t) => !dropT.has(t.id as string));
          c.elements.push(...withIds(args.add_elements ?? []));
          c.triggers.push(...withIds(args.add_triggers ?? []));
          const patch = (list: Record<string, unknown>[], updates: Record<string, unknown>[] | undefined, what: string) => {
            for (const u of updates ?? []) {
              const i = list.findIndex((x) => x.id === u.id);
              if (i < 0) throw new Error(`No ${what} with id ${String(u.id)} on this canvas.`);
              list[i] = { ...list[i], ...withIds(u) };
            }
          };
          patch(c.elements, args.update_elements, "element");
          patch(c.triggers, args.update_triggers, "trigger");
          const devices = { ...(c.devices as Record<string, unknown> | undefined) };
          const dropDevice = (d: "tablet" | "phone") => {
            delete devices[d];
            for (const e of c.elements) if (e.devices) e.devices = Object.fromEntries(Object.entries(e.devices as Record<string, unknown>).filter(([k]) => k !== d));
          };
          if (args.tablet_layout === "remove") dropDevice("tablet");
          else if (args.tablet_layout) devices.tablet = { aspect: args.tablet_layout.aspect };
          if (args.phone_layout === "remove") dropDevice("phone");
          else if (args.phone_layout === "auto") {
            const parsed = BLOCK_SCHEMAS.canvas.shape.content.safeParse(c);
            if (!parsed.success) throw new Error(`Fix the canvas first: ${parsed.error.issues[0]?.message}`);
            const auto = stackedPhoneLayout(parsed.data);
            devices.phone = { aspect: auto.aspect };
            for (const e of c.elements) e.devices = { ...(e.devices as Record<string, unknown> | undefined), phone: auto.frames[e.id as string] ?? {} };
          } else if (args.phone_layout) devices.phone = { aspect: args.phone_layout.aspect };
          c.devices = devices;
          setBlockField(doc, args.block_id, ["content"], c);
          const after = readCourse(doc).lessons.flatMap((l) => l.blocks).find((b) => b.id === args.block_id);
          return after?.type === "canvas" ? analyzeCanvas(after.content) : [];
        },
        true,
      );
      return ok({ updated: args.block_id, problems }, problems.length ? "Saved. Fix these problems next:" : "Saved. No problems found.");
    },
  );

  tool(
    "move_block",
    { title: "Move block", description: "Move a block within or across lessons to a 0-based position.", inputSchema: { course_id: z.string(), block_id: z.string(), lesson_id: z.string(), position: z.number().int().min(0) } },
    async ({ course_id, block_id, lesson_id, position }: { course_id: string; block_id: string; lesson_id: string; position: number }) => {
      await live(course_id, (doc) => moveBlock(doc, block_id, lesson_id, position), true);
      return ok({ moved: block_id });
    },
  );

  tool(
    "duplicate_block",
    { title: "Duplicate block", description: "Copy a block (placed right after the original).", inputSchema: { course_id: z.string(), block_id: z.string() } },
    async ({ course_id, block_id }: { course_id: string; block_id: string }) => ok({ block_id: await live(course_id, (doc) => duplicateBlock(doc, block_id), true) }),
  );

  tool(
    "delete_block",
    { title: "Delete block", description: "Delete a block.", inputSchema: { course_id: z.string(), block_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ course_id, block_id }: { course_id: string; block_id: string }) => {
      await live(course_id, (doc) => deleteBlock(doc, block_id), true);
      return ok({ deleted: block_id });
    },
  );

  tool(
    "manage_blocks",
    {
      title: "Manage several blocks",
      description:
        "Act on several blocks at once, always in course order (the editor's Manage blocks): duplicate (copies go after the last one), delete, move (to the end of lesson_id), copy (to the end of lesson_id, fresh ids) or style (the same style fields on each, e.g. { surface: \"subtle\", paddingTop: \"L\" }; background: null clears a custom color). One undo step in the editor.",
      inputSchema: {
        course_id: z.string(),
        action: z.enum(["duplicate", "delete", "move", "copy", "style"]),
        block_ids: z.array(z.string()).min(1).max(100),
        lesson_id: z.string().optional().describe("For move and copy: the lesson the blocks go to"),
        style: z.record(z.string(), z.unknown()).optional().describe("For style: BlockStyle fields (surface, background, width, paddingTop, paddingBottom, corners, entrance…)"),
      },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, action, block_ids, lesson_id, style }: { course_id: string; action: "duplicate" | "delete" | "move" | "copy" | "style"; block_ids: string[]; lesson_id?: string; style?: Record<string, unknown> }) => {
      if ((action === "move" || action === "copy") && !lesson_id) throw new Error(`${action} needs lesson_id.`);
      if (action === "style" && !style) throw new Error("style needs style fields.");
      const r = await live(
        course_id,
        (doc) => {
          const known = new Set(readCourse(doc).lessons.flatMap((l) => l.blocks.map((b) => b.id)));
          const missing = block_ids.filter((id) => !known.has(id));
          if (missing.length) throw new Error(`No block ${missing.join(", ")} in this course. Use get_course(detail="outline").`);
          if (action === "duplicate") return { block_ids: duplicateBlocks(doc, block_ids) };
          if (action === "copy") return { block_ids: copyBlocks(doc, block_ids, lesson_id!) };
          if (action === "delete") return { deleted: deleteBlocks(doc, block_ids) };
          if (action === "move") return { moved: moveBlocks(doc, block_ids, lesson_id!) };
          return { styled: styleBlocks(doc, block_ids, style!) };
        },
        true,
      );
      return ok(r);
    },
  );

  tool(
    "find_replace",
    { title: "Find and replace", description: "Replace text across the whole course: titles, headings, body text, items and captions (never ids, links or file paths). Returns how many replacements were made.", inputSchema: { course_id: z.string(), find: z.string().min(1), replace: z.string(), match_case: z.boolean().default(false), whole_word: z.boolean().default(false) } },
    async ({ course_id, find, replace, match_case, whole_word }: { course_id: string; find: string; replace: string; match_case: boolean; whole_word: boolean }) => {
      const changed = await live(course_id, (doc) => replaceInCourse(doc, find, replace, { matchCase: match_case, wholeWord: whole_word }), true);
      return ok({ replacements: changed });
    },
  );

  /* ---------------------------------------------------------------- media */

  tool(
    "search_images",
    {
      title: "Search free images",
      description:
        "Search openly licensed images (Openverse, falling back to Wikimedia Commons), limited to licenses that allow commercial use and modification. Returns a numbered contact sheet of the images plus their ids: look at the sheet, pick the image that best fits the lesson, then call add_image with its id. If the result says it fell back to Wikimedia Commons, expect more documentary photos: use concrete, visual queries (\"server racks\", \"padlock\") and skip anything off-topic. source forces one library.",
      inputSchema: { query: z.string().min(1), page: z.number().int().min(1).max(10).default(1), source: z.enum(["auto", "openverse", "commons"]).default("auto").describe("auto tries Openverse first, then Wikimedia Commons") },
      annotations: { readOnlyHint: true },
    },
    async ({ query, page, source }: { query: string; page: number; source: "auto" | "openverse" | "commons" }) => {
      const r = await searchStock(query, page, source);
      const results = r.results.slice(0, 12);
      const listing = ok({
        source: r.source,
        ...(r.fellBack && { note: "Openverse didn't respond, so these results come from Wikimedia Commons. Try again later for Openverse, or keep queries concrete and visual." }),
        results: results.map((x, i) => ({ number: i + 1, id: x.id, title: x.title, size: x.width && x.height ? `${x.width}×${x.height}` : undefined, creator: x.creator, license: x.license })),
      });
      // Show the agent the images themselves (numbered to match), so it can choose by looking.
      const sheet = await contactSheet(results).catch(() => null);
      if (sheet) listing.content.unshift({ type: "image", data: sheet, mimeType: "image/jpeg" });
      return listing;
    },
  );

  tool(
    "add_image",
    { title: "Import a free image", description: "Import a search_images result into this Carmia (with credit and license) and return a Media object to put in a block, e.g. content.image. Improve its alt text to describe what matters in the lesson.", inputSchema: { image_id: z.string().describe("An id from search_images, e.g. ov:… or wm:…") } },
    async ({ image_id }: { image_id: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't add images.");
      const m = await importStock(image_id, user.id);
      return ok({ src: m.src, alt: m.alt, credit: m.credit, width: m.width, height: m.height });
    },
  );

  tool(
    "upload_image_from_url",
    { title: "Upload image from URL", description: "Download an image from a public https URL into this Carmia and return a Media object. By default it is optimized (resized to 2400 px at most, metadata stripped, WebP). keep_original: store the file exactly as it is (PNG, JPEG, GIF, WebP or AVIF; for screenshots, diagrams or images that must stay pixel-exact; embedded metadata stays). Only use images you have the right to use.", inputSchema: { url: z.string().url(), alt: z.string().default(""), keep_original: z.boolean().default(false) } },
    async ({ url, alt, keep_original }: { url: string; alt: string; keep_original: boolean }) => {
      if (user.role === "VIEWER") return fail("Viewers can't upload.");
      return ok({ ...(await importUrlImage(url, user.id, keep_original)), alt });
    },
  );
  tool(
    "upload_media_from_url",
    {
      title: "Upload media from URL",
      description:
        "Download an audio file (MP3, M4A, OGG, WAV; for audio blocks, narration and canvas audio), a video (MP4, WebM; video blocks, interactive video, canvas video), WebVTT captions (.vtt) or a document learners download (PDF, Office, CSV, ZIP… for the attachment block) from a public https URL into this Carmia. Returns the src path to put in the block. Only use files you have the right to use.",
      inputSchema: { url: z.string().url() },
    },
    async ({ url }: { url: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't upload.");
      return ok(await importUrlMedia(url, user.id));
    },
  );


  /* -------------------------------------------------------------- quality */

  tool(
    "validate_course",
    { title: "Validate course", description: "Check a course for accessibility problems (missing alt text, captions), broken links and lesson jumps, empty content, and instructional-design issues. Fix errors before sharing; consider warnings and suggestions.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => ok(validateCourse(await live(course_id, (doc) => readCourse(doc)))),
  );

  tool(
    "render_preview",
    {
      title: "Preview lesson",
      description: "Screenshot a lesson exactly as learners see it, so you can check layout and visual quality. Long lessons are captured in sections (use `section`).",
      inputSchema: { course_id: z.string(), lesson_id: z.string().optional().describe("Default: first lesson"), device: z.enum(["desktop", "tablet", "mobile"]).default("desktop"), section: z.number().int().min(1).max(10).default(1) },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, lesson_id, device, section }: { course_id: string; lesson_id?: string; device: "desktop" | "tablet" | "mobile"; section: number }) => {
      const course = await live(course_id, (doc) => readCourse(doc));
      const lesson = course.lessons.find((l) => l.id === lesson_id) ?? course.lessons[0]!;
      const shot = await renderLesson(course, lesson.id, device, section);
      return {
        content: [
          { type: "image", data: shot.data, mimeType: "image/jpeg" },
          { type: "text", text: `Lesson "${lesson.title}" on ${device}, section ${section} of ${shot.sections}.${shot.sections > section ? ` Call again with section=${section + 1} to see more.` : ""}` },
        ],
      };
    },
  );

  /* ------------------------------------------------------- web captures (Carmia Capture) */

  /** Owners, or whoever made it, can delete; anyone but a viewer can rename and reorder (as in the studio). */
  const mayDelete = (createdById: string) => user.role === "OWNER" || createdById === user.id;
  const noViewers = () => (user.role === "VIEWER" ? fail("Your role is Viewer: you can look at captures but not change them.") : null);
  const captureUrl = (collectionId: string, captureId?: string) => `${PUBLIC_URL}/captures/${collectionId}${captureId ? `/${captureId}` : ""}`;
  const CAPTURES_HELP =
    "Screens are captured in the person's own Chrome with the Carmia Capture extension (help: /help/web-captures); this server can't take them. If you can operate their Chrome (Claude in Chrome) and the extension is installed and connected, open the collection's capture_link, select \"Start capturing\" (the tab opens the app with a capture bar at the bottom), then use the app: every click captures the screen before it and marks what was clicked; Ctrl+Shift+C (or Alt+Shift+C) captures without clicking (an open menu), and Shift+click captures and marks an element without clicking it; select Finish on the bar when done (the captures are already saved). If the page is still loading when you click, the bar holds the click until it has loaded, captures, then hands the click on. The first time a site is captured, Chrome may ask the person to grant Carmia Capture access to it (a \"Grant site access\" tab): they must allow it themselves. Otherwise give the person the capture_link. To keep screens current when the app changes, recapture them: open a screen's recapture_link (or the collection's recapture_all_link), select \"Start recapturing\", make the page look the way the screen did, select Recapture on the bar (or Ctrl+Shift+C), then Finish. Each new screen keeps the old one's edits where their elements are found again, and waits to be compared: check it with get_recapture, then keep_recapture or discard_recapture (or let the person compare in Carmia). To use a screen in a course, save_capture_as_image puts it in the image library and returns a Media object for a block's image.";
  const captureLink = (collectionId: string) => `${PUBLIC_URL}/captures/${collectionId}/capture`;

  tool(
    "list_capture_collections",
    { title: "List capture collections", description: `Collections of web captures: screens of a web app captured as real, editable web pages with the Carmia Capture extension, each click marking the element clicked next (one step of a walkthrough). ${CAPTURES_HELP}`, annotations: { readOnlyHint: true } },
    async () => {
      const rows = await prisma.webCaptureCollection.findMany({ orderBy: { updatedAt: "desc" }, take: 200, include: { _count: { select: { captures: true } }, createdBy: { select: { name: true } } } });
      return ok(rows.map((r) => ({ id: r.id, name: r.name, screens: r._count.captures, app_url: r.appUrl || undefined, captured_by: r.createdBy.name, updated_at: r.updatedAt.toISOString(), url: captureUrl(r.id), capture_link: captureLink(r.id) })));
    },
  );

  tool(
    "get_capture_collection",
    { title: "Get capture collection", description: "A collection's screens in order: each screen's page, and what the person clicked next (the walkthrough's steps). Look at a screen with view_capture. capture_link starts capturing more into it.", inputSchema: { collection_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ collection_id }: { collection_id: string }) => {
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, include: { createdBy: { select: { name: true } }, captures: { orderBy: { position: "asc" }, select: { id: true, position: true, name: true, url: true, title: true, click: true, version: true, viewport: true, kind: true, stepText: true, stepType: true, recapture: true } } } });
      if (!col) return fail(`No capture collection with id ${collection_id}. Use list_capture_collections.`);
      const { captureHtml, describeElement } = await import("../web-captures");
      const screens = await Promise.all(
        col.captures.map(async (c) => {
          const click = c.click as { cf: string; x: number; y: number } | null;
          const html = click?.cf ? await captureHtml(c.id) : null;
          const clicked_next = !click ? null : click.cf ? { element: (html && describeElement(html, click.cf)) ?? "an element", cf: click.cf } : { element: "a point on the screenshot", at: [click.x, click.y] };
          return { id: c.id, step: c.position, name: c.name, kind: c.kind === "image" ? "screenshot" : "web", step_text: c.stepText || undefined, step_type: c.stepText ? c.stepType : undefined, page_url: c.url, page_title: c.title || undefined, viewport: c.viewport, clicked_next, version: c.version, url: captureUrl(col.id, c.id), recapture_link: `${captureLink(col.id)}?recapture=${c.id}`, recapture_waiting: c.recapture !== null || undefined };
        }),
      );
      return ok({ id: col.id, name: col.name, app_url: col.appUrl || undefined, captured_by: col.createdBy.name, screens, url: captureUrl(col.id), capture_link: captureLink(col.id), recapture_all_link: `${captureLink(col.id)}?recapture=all` });
    },
  );

  tool(
    "view_capture",
    {
      title: "View capture",
      description: "Look at a captured screen as the person saw it: an image (the element clicked next outlined in coral, unless show_click is false) and an outline of what's visible, one line per element: its data-cf id, kind, text and box [x, y, width, height] in the screen's pixels. The ids name elements exactly, for describing steps and for edits. After editing, look again to check the result: draft true shows the staged (unpublished) edits, version an earlier version. Dates kept up to date show today's dates and scroll settings are applied, as viewers see them.",
      inputSchema: { capture_id: z.string(), show_click: z.boolean().default(true), version: z.number().int().positive().optional().describe("An earlier version (default: the latest)"), draft: z.boolean().default(false).describe("Show the draft: the latest version with the staged edits applied"), recapture: z.boolean().default(false).describe("Show the recapture waiting to be kept (with its carried-over edits)") },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, show_click, version, draft, recapture }: { capture_id: string; show_click: boolean; version?: number; draft: boolean; recapture: boolean }) => {
      const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, include: { collection: { select: { id: true, name: true } } } });
      if (!cap) return fail(`No capture with id ${capture_id}. Use get_capture_collection to find screen ids.`);
      const { captureHtml, describeElement, inlinedCapture } = await import("../web-captures");
      const { snapshotCapture } = await import("../renderer");
      if ([draft, !!version, recapture].filter(Boolean).length > 1) return fail("Pass only one of draft, version and recapture.");
      const waiting = recapture ? (await import("../capture-recapture")).pendingOf(cap.recapture) : null;
      if (recapture && !waiting) return fail("Nothing is waiting for this screen. Recapture it first (its recapture_link from get_capture_collection).");
      const staged = draft ? await (await import("../capture-edits")).draftHtml(capture_id) : null;
      if (draft && !staged?.draft?.ops.length) return fail("This capture has no draft. Stage edits with save_capture_draft.");
      const html = waiting ? await (await import("../web-captures")).getHtml(waiting.key) : staged ? staged.html : await captureHtml(capture_id, version);
      if (!html) return fail(version ? `This capture has no version ${version} (latest is ${cap.version}).` : "This capture's page is missing.");
      const click = (waiting ? waiting.click : cap.click) as { cf: string } | null;
      const vp = (waiting ? waiting.viewport : cap.viewport) as { width: number; height: number };
      const { forSnapshot } = await import("@carmia/capture/server");
      const view = forSnapshot(html);
      const baseScroll = waiting ? waiting.scroll : cap.scroll;
      const scroll = [...(Array.isArray(baseScroll) ? (baseScroll as { cf: string; x: number; y: number }[]) : []), ...view.scroll];
      const shot = await snapshotCapture({ html: await inlinedCapture(view.html), viewport: vp, scroll, mark: show_click && click?.cf ? click.cf : null });
      const lines = shot.outline.slice(0, 300).map((o) => `#${o.cf} ${o.kind} “${o.text}” [${o.box.join(", ")}]`);
      const clicked = click?.cf ? describeElement(html, click.cf) : null;
      const head = [
        `Step ${cap.position} of "${cap.collection.name}": ${cap.name} (${waiting ? `recapture waiting, ${waiting.ops.length} of ${waiting.total} edits carried over` : `version ${version ?? cap.version}`}${staged ? ` + draft of ${staged.draft!.ops.length} edits${staged.skipped.length ? `, ${staged.skipped.length} skipped` : ""}` : ""})`,
        `Page: ${cap.url} (${vp.width}×${vp.height})`,
        clicked ? `Clicked next: ${clicked} (#${click!.cf})${shot.marked ? `, at [${shot.marked.join(", ")}]` : " (not on screen)"}` : "No click recorded for this screen (captured with the Capture button).",
        `Open in Carmia: ${captureUrl(cap.collection.id, cap.id)}`,
      ].join("\n");
      return {
        content: [
          { type: "image", data: shot.image, mimeType: "image/jpeg" },
          { type: "text", text: `${head}\n\nVisible elements (${shot.outline.length}${shot.outline.length > 300 ? ", first 300" : ""}):\n${lines.join("\n")}` },
        ],
      };
    },
  );

  tool(
    "find_captures",
    { title: "Find captures", description: "Search the words on every captured screen (and screen names and page addresses), e.g. to find the screen with an 'Add user' button.", inputSchema: { query: z.string().min(2) }, annotations: { readOnlyHint: true } },
    async ({ query }: { query: string }) => {
      const { captureHtml, captureWords } = await import("../web-captures");
      const q = query.toLowerCase();
      const caps = await prisma.webCapture.findMany({ orderBy: { updatedAt: "desc" }, take: 500, select: { id: true, name: true, url: true, position: true, collection: { select: { id: true, name: true } } } });
      const hits: unknown[] = [];
      for (const c of caps) {
        const meta = `${c.name} ${c.url}`.toLowerCase();
        const words = meta.includes(q) ? "" : captureWords((await captureHtml(c.id)) ?? "", 50_000);
        const at = words.toLowerCase().indexOf(q);
        if (!meta.includes(q) && at < 0) continue;
        hits.push({ capture_id: c.id, collection: c.collection.name, collection_id: c.collection.id, step: c.position, name: c.name, page_url: c.url, ...(at >= 0 && { context: `…${words.slice(Math.max(0, at - 60), at + q.length + 60)}…` }), url: captureUrl(c.collection.id, c.id) });
        if (hits.length >= 30) break;
      }
      return ok(hits, hits.length ? undefined : `Nothing captured mentions "${query}".`);
    },
  );

  tool(
    "create_capture_collection",
    { title: "Create capture collection", description: `Start an empty collection for the person to capture into (they choose it in the Carmia Capture extension). ${CAPTURES_HELP}`, inputSchema: { name: z.string().min(1).max(200), app_url: z.string().url().optional().describe("The app's address, for reference") } },
    async ({ name, app_url }: { name: string; app_url?: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const row = await prisma.webCaptureCollection.create({ data: { name: name.trim(), appUrl: app_url && /^https?:\/\//.test(app_url) ? app_url : "", createdById: user.id } });
      await audit(user, "webcapture.collection-created", { type: "capture-collection", id: row.id, label: row.name }, { via: agent });
      const link = `${captureLink(row.id)}${row.appUrl ? `?url=${encodeURIComponent(row.appUrl)}` : ""}`;
      return ok({ id: row.id, name: row.name, url: captureUrl(row.id), capture_link: link }, `Created "${row.name}". To capture into it, open ${link} in Chrome (with Carmia Capture installed) and select Start capturing.`);
    },
  );

  tool(
    "update_capture_collection",
    { title: "Rename capture collection", description: "Rename a capture collection.", inputSchema: { collection_id: z.string(), name: z.string().min(1).max(200) } },
    async ({ collection_id, name }: { collection_id: string; name: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, select: { id: true } });
      if (!col) return fail(`No capture collection with id ${collection_id}.`);
      await prisma.webCaptureCollection.update({ where: { id: collection_id }, data: { name: name.trim() } });
      return ok({ id: collection_id, name: name.trim() });
    },
  );

  tool(
    "update_capture",
    { title: "Rename or move a captured screen", description: "Give a screen a clearer name (e.g. 'Add user dialog') and/or move it to another step number in its collection.", inputSchema: { capture_id: z.string(), name: z.string().min(1).max(200).optional(), step: z.number().int().positive().optional().describe("New position, 1 = first") } },
    async ({ capture_id, name, step }: { capture_id: string; name?: string; step?: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { id: true, collectionId: true } });
      if (!cap) return fail(`No capture with id ${capture_id}.`);
      if (name) await prisma.webCapture.update({ where: { id: capture_id }, data: { name: name.trim() } });
      if (step) {
        const ids = (await prisma.webCapture.findMany({ where: { collectionId: cap.collectionId }, orderBy: { position: "asc" }, select: { id: true } })).map((r) => r.id).filter((id) => id !== capture_id);
        ids.splice(Math.min(step, ids.length + 1) - 1, 0, capture_id);
        // Two passes so the new numbers never collide mid-way.
        await prisma.$transaction([...ids.map((id, i) => prisma.webCapture.update({ where: { id }, data: { position: 10_000 + i } })), ...ids.map((id, i) => prisma.webCapture.update({ where: { id }, data: { position: i + 1 } }))]);
      }
      const now = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { name: true, position: true } });
      return ok({ id: capture_id, name: now?.name, step: now?.position });
    },
  );

  tool(
    "delete_capture",
    { title: "Delete a captured screen", description: "Delete one screen from its collection (permanently, with its versions). Only an owner or whoever captured it can. Confirm with the person first.", inputSchema: { capture_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { id: true, name: true, createdById: true, collectionId: true, position: true } });
      if (!cap) return fail(`No capture with id ${capture_id}.`);
      if (!mayDelete(cap.createdById)) return fail("Only an owner or the person who captured it can delete this screen.");
      await prisma.webCapture.delete({ where: { id: capture_id } });
      await audit(user, "webcapture.deleted", { type: "capture", id: capture_id, label: cap.name }, { via: agent });
      return ok({ deleted: capture_id }, `Deleted step ${cap.position}, "${cap.name}".`);
    },
  );

  tool(
    "delete_capture_collection",
    { title: "Delete capture collection", description: "Delete a collection and every screen in it, permanently. Only an owner or whoever made it can. Confirm with the person first.", inputSchema: { collection_id: z.string(), confirm_name: z.string().describe("The collection's exact name, as a safety check") }, annotations: { destructiveHint: true } },
    async ({ collection_id, confirm_name }: { collection_id: string; confirm_name: string }) => {
      const col = await prisma.webCaptureCollection.findUnique({ where: { id: collection_id }, select: { name: true, createdById: true, _count: { select: { captures: true } } } });
      if (!col) return fail(`No capture collection with id ${collection_id}.`);
      if (!mayDelete(col.createdById)) return fail("Only an owner or the person who made this collection can delete it.");
      if (col.name !== confirm_name) return fail(`confirm_name doesn't match. The collection is named "${col.name}".`);
      await prisma.webCaptureCollection.delete({ where: { id: collection_id } });
      await audit(user, "webcapture.collection-deleted", { type: "capture-collection", id: collection_id, label: col.name }, { via: agent, screens: col._count.captures });
      return ok({ deleted: collection_id }, `Deleted "${col.name}" and its ${col._count.captures} screen${col._count.captures === 1 ? "" : "s"}.`);
    },
  );

  /* ------------------------------------------------------- editing web captures */

  const editUrl = (collectionId: string, captureId: string) => `${PUBLIC_URL}/captures/${collectionId}/${captureId}/edit`;
  const POS = z.enum(["before", "after", "prepend", "append"]);
  const ID = z.string().min(1).max(80).describe("An element's data-cf id, from get_capture_outline");
  /** The edit ops (packages/capture/src/ops.ts), described for assistants. */
  const CaptureOpArg = z.discriminatedUnion("op", [
    z.object({ op: z.literal("TEXT"), id: ID, text: z.string(), field: z.enum(["value", "placeholder"]).optional() }).describe("Replace an element's own text (its child elements stay). On an input or textarea: its value, or with field 'placeholder' its placeholder"),
    z.object({ op: z.literal("HTML"), id: ID, html: z.string() }).describe("Replace an element's inner HTML (sanitized: no script, frames or handlers). New elements get fresh ids; data-cf ids you keep in the markup stay"),
    z.object({ op: z.literal("STYLE"), id: ID, set: z.array(z.object({ property: z.string().describe("CSS name, e.g. background-color, or a custom property --brand"), value: z.string().nullable().describe("null removes it") })).min(1) }).describe("Set or remove inline CSS properties"),
    z.object({ op: z.literal("ATTR"), id: ID, set: z.array(z.object({ name: z.string(), value: z.string().nullable() })).min(1) }).describe("Set or remove attributes (never on* handlers, data-cf or script URLs)"),
    z.object({ op: z.literal("HIDE"), id: ID, hidden: z.boolean() }).describe("Hide (or show again). Appearance only: the content stays in the capture"),
    z.object({ op: z.literal("BLUR"), id: ID, px: z.number().min(0).max(30) }).describe("Blur in px (0 removes). Appearance only: the text stays in the capture and can be read from it. To remove sensitive data use REDACT or DELETE"),
    z.object({ op: z.literal("REDACT"), id: ID }).describe("Rewrite every character of text, input values and alt/title/aria-label/placeholder below the element to placeholder glyphs (Xxxx 000). Removes the data for good; the layout stays"),
    z.object({ op: z.literal("DELETE"), id: ID }).describe("Remove the element and everything in it, for good"),
    z.object({ op: z.literal("DUPLICATE"), id: ID, newId: z.string().describe("The copy's id, by convention `${id}-d1` (then -d2…)") }).describe("Copy the element right after itself; the copy's descendants get ids `${newId}-1`, `-2`…"),
    z.object({ op: z.literal("IMAGE"), id: ID, sha256: z.string().regex(/^[0-9a-f]{64}$/), mime: z.string() }).describe("Point an image at an uploaded image (from upload_capture_image)"),
    z.object({ op: z.literal("BACKGROUND"), id: ID, sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable().describe("null removes the background image"), position: z.string().optional(), size: z.string().optional(), repeat: z.string().optional() }).describe("Background image (from upload_capture_image) and its CSS position/size/repeat"),
    z.object({ op: z.literal("INSERT"), id: ID, position: POS, html: z.string() }).describe("Insert sanitized markup before/after the element or at the start/end inside it (no script, forms or frames). New elements get ids `${id}-i1`, `-i2`…"),
    z.object({ op: z.literal("EMBED"), id: ID, position: POS, url: z.string().url().describe("A YouTube, Vimeo, Loom, Wistia or Vidyard link") }).describe("Insert a video player next to or inside the element"),
    z.object({ op: z.literal("FIND_REPLACE"), kind: z.enum(["text", "image", "color"]), find: z.string().min(1), replace: z.string(), matchCase: z.boolean().optional(), wholeWord: z.boolean().optional() }).describe("Replace across the whole capture. text: visible text, input values, alt/title/aria-label/placeholder and mailto links. image: every use of asset sha256 `find` becomes `replace`. color: every inline or stylesheet color equal to `find` (#hex or rgb()) becomes `replace`. Preview with preview_find_replace"),
    z.object({ op: z.literal("UP_TO_DATE"), id: ID, dateText: z.string().describe("The date exactly as it appears in the element's text"), format: z.string().describe("Its Day.js format, e.g. 'MMM D, YYYY'"), offset: z.object({ unit: z.enum(["hour", "day", "week", "month", "year"]), count: z.number().int().min(0), direction: z.enum(["past", "future"]) }).optional(), rangeStartText: z.string().optional().describe("For a range: the start date's text (the range keeps its length)"), rangeStartFormat: z.string().optional() }).describe("Keep a date current: shown as the viewer's today plus the offset"),
    z.object({ op: z.literal("FORCE_HOVER"), id: ID, on: z.boolean() }).describe("Show the element in its :hover state (e.g. a highlighted menu row)"),
    z.object({ op: z.literal("SCROLL"), id: ID, axis: z.enum(["x", "y"]), offset: z.number().min(0).optional(), lock: z.boolean().optional() }).describe("A scrollable region's starting position in px and/or lock its scrolling"),
    z.object({ op: z.literal("OVERLAY"), id: ID, on: z.boolean() }).describe("Let clicks pass through a blocking overlay (outline flag 'overlay?') to what's behind; on the page's html/body it restores clicks everywhere"),
    z.object({ op: z.literal("TETHER"), id: ID, to: z.string().nullable(), dx: z.number().optional(), dy: z.number().optional() }).describe("Pin a floating element (dropdown, popover) to another element so it moves with it as the page scrolls. to null removes"),
    z.object({ op: z.literal("SCROLL_SYNC"), id: ID, with: z.string().nullable() }).describe("Scroll two regions together. with null removes"),
    z.object({ op: z.literal("ANIMATE_TEXT"), id: ID, delay: z.number().min(0).max(60).nullable() }).describe("Type the element's text out when it comes into view, after delay seconds. null removes"),
  ]);
  const OPS = z.array(CaptureOpArg).min(1).max(500).describe("Edits, applied in order. Ids come from get_capture_outline (or resolve_capture_anchor)");
  const EDIT_RULES =
    "HIDE and BLUR only change how it looks: the data stays in the capture. REDACT and DELETE remove it for good (use them for personal data). Edits whose id doesn't exist are skipped and reported, not fatal.";
  const findCapture = async (capture_id: string) => {
    const cap = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { id: true, name: true, version: true, collectionId: true, draftBase: true, draftOps: true } });
    if (!cap) throw new Error(`No capture with id ${capture_id}. Use get_capture_collection or find_captures to find screen ids.`);
    return cap;
  };
  const edits = () => import("../capture-edits");
  /** Turn editing errors (conflicts, bad ops) into messages an assistant can act on. */
  const editFail = (e: unknown) => {
    const m = e instanceof Error ? e.message : String(e);
    const v = (e as { data?: { version?: number } })?.data?.version;
    return fail(v !== undefined && v > 0 ? `${m} (current version: ${v})` : m);
  };

  tool(
    "get_capture_outline",
    {
      title: "Get capture outline",
      description:
        "The elements of a captured screen as an indented outline, one line per meaningful element: `#<id> tag(role) \"name\" text \"…\" value \"…\" [flags]`. Ids are the data-cf ids every edit takes. Flags: hidden, blurred, redacted, passthrough, hover, overlay? (looks like an overlay blocking clicks), frame, shadow, date, typing, embed, checked, disabled… Set draft true to see the staged (unpublished) edits, e.g. the ids of inserted elements. Use root to zoom into part of a big page, all to list every element.",
      inputSchema: { capture_id: z.string(), draft: z.boolean().default(false).describe("Outline the draft (staged edits applied) instead of the current version"), root: z.string().optional().describe("Only the subtree under this id"), all: z.boolean().default(false).describe("Every element, not just the meaningful ones"), max_nodes: z.number().int().min(10).max(5000).default(1500) },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, draft, root, all, max_nodes }: { capture_id: string; draft: boolean; root?: string; all: boolean; max_nodes: number }) => {
      const cap = await findCapture(capture_id);
      const { outline, outlineText } = await import("@carmia/capture/server");
      const { captureHtml } = await import("../web-captures");
      const html = draft ? (await (await edits()).draftHtml(capture_id)).html : await captureHtml(capture_id);
      if (!html) return fail("This capture's page is missing.");
      const o = outline(html, { root, all, maxNodes: max_nodes });
      if (root && !o.nodes.length) return fail(`No element with id ${root} in this capture.`);
      const pending = Array.isArray(cap.draftOps) && cap.draftOps.length ? cap.draftOps.length : 0;
      const head = [`Capture "${cap.name}" (${capture_id}), version ${cap.version}${draft ? " + draft" : ""}. ${o.nodes.length} of ${o.total} elements.`, pending && !draft ? `A draft with ${pending} unpublished edit${pending === 1 ? "" : "s"} exists (draft: true shows it).` : ""].filter(Boolean).join(" ");
      return { content: [{ type: "text", text: `${head}\n\n${outlineText(o)}` }], structuredContent: { version: cap.version, draft_edits: pending, total: o.total, truncated: o.truncated } };
    },
  );

  tool(
    "resolve_capture_anchor",
    {
      title: "Find an element in a capture",
      description: "Match a description of an element (\"the Add user button\", \"email field\", 'link \"Devices\"') to ids on a captured screen, best first, with why each matched. Quote the exact text when you know it. Confirm with view_capture when it matters.",
      inputSchema: { capture_id: z.string(), intent: z.string().min(2).max(300), draft: z.boolean().default(false), limit: z.number().int().min(1).max(20).default(5) },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, intent, draft, limit }: { capture_id: string; intent: string; draft: boolean; limit: number }) => {
      const cap = await findCapture(capture_id);
      const { outline, resolveAnchor } = await import("@carmia/capture/server");
      const { captureHtml } = await import("../web-captures");
      const html = draft ? (await (await edits()).draftHtml(capture_id)).html : await captureHtml(capture_id);
      if (!html) return fail("This capture's page is missing.");
      const candidates = resolveAnchor(outline(html, { maxNodes: 20_000 }), intent, limit);
      return ok({ version: cap.version, candidates }, candidates.length ? undefined : "Nothing matched. Try other words, or read get_capture_outline.");
    },
  );

  tool(
    "apply_capture_edits",
    {
      title: "Edit a capture (publish now)",
      description: `Apply edits to a captured screen and publish them at once as a new version (what courses and viewers show). ${EDIT_RULES} Pass expected_version (from get_capture_outline) so you never overwrite someone else's change. To stage edits for a person to review in the editor instead, use save_capture_draft. Check the result with view_capture.`,
      inputSchema: { capture_id: z.string(), ops: OPS, expected_version: z.number().int().positive().optional().describe("Fail if the capture is no longer at this version") },
    },
    async ({ capture_id, ops, expected_version }: { capture_id: string; ops: unknown[]; expected_version?: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const e = await edits();
      try {
        const r = await e.applyAndPublish(user, capture_id, e.checkOps(ops), expected_version);
        await audit(user, "webcapture.edited", { type: "capture", id: capture_id, label: cap.name }, { via: agent, version: r.version, edits: ops.length, skipped: r.skipped.length || undefined });
        return ok(
          { version: r.version, applied: ops.length - r.skipped.length, skipped: r.skipped, ...(r.draftKept && { draft_kept: r.draftKept }), editor_url: editUrl(cap.collectionId, capture_id) },
          `Published version ${r.version}.${r.skipped.length ? ` ${r.skipped.length} edit(s) skipped.` : ""}${r.draftKept ? ` The open draft (${r.draftKept} edits) was kept on top.` : ""} Check it with view_capture.`,
        );
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "save_capture_draft",
    {
      title: "Stage capture edits (draft)",
      description: `Add edits to a captured screen's draft without publishing them: the person sees them in the capture editor (editor_url) and publishes or discards them. ${EDIT_RULES} Returns which edits wouldn't apply. See the result with view_capture (draft: true); publish with publish_capture_draft.`,
      inputSchema: { capture_id: z.string(), ops: OPS, expected_version: z.number().int().positive().optional() },
    },
    async ({ capture_id, ops, expected_version }: { capture_id: string; ops: unknown[]; expected_version?: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const e = await edits();
      try {
        const r = await e.appendToDraft(user, capture_id, e.checkOps(ops), expected_version);
        await audit(user, "webcapture.draft-saved", { type: "capture", id: capture_id, label: cap.name }, { via: agent, edits: ops.length });
        return ok({ base_version: r.version, draft_edits: r.draft.ops.length, skipped: r.skipped, editor_url: editUrl(cap.collectionId, capture_id) }, `Staged ${ops.length - r.skipped.length} edit(s) in the draft (${r.draft.ops.length} in all, not published).`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "get_capture_draft",
    { title: "Get capture draft", description: "A captured screen's unpublished draft: the edits staged on top of its base version (by the editor or save_capture_draft), or null.", inputSchema: { capture_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const cap = await findCapture(capture_id);
      const { version, draft } = await (await edits()).getDraft(capture_id);
      return ok({ version, draft: draft && { base_version: draft.baseVersion, ops: draft.ops, updated_at: draft.updatedAt, stale: draft.baseVersion !== version }, editor_url: editUrl(cap.collectionId, capture_id) });
    },
  );

  tool(
    "discard_capture_draft",
    { title: "Discard capture draft", description: "Throw away a captured screen's unpublished edits (the published versions are untouched). Confirm with the person first if they made the draft.", inputSchema: { capture_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const had = await (await edits()).discardDraft(capture_id);
      if (had) await audit(user, "webcapture.draft-discarded", { type: "capture", id: capture_id, label: cap.name }, { via: agent });
      return ok({ discarded: had }, had ? "Discarded the draft." : "There was no draft.");
    },
  );

  tool(
    "publish_capture_draft",
    { title: "Publish capture draft", description: "Publish a captured screen's draft as a new version (what courses and viewers show), and clear the draft.", inputSchema: { capture_id: z.string() } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      try {
        const r = await (await edits()).publishDraft(user, capture_id);
        if (!r.published) return ok({ version: r.version, published: false }, "There were no edits to publish.");
        await audit(user, "webcapture.edited", { type: "capture", id: capture_id, label: cap.name }, { via: agent, version: r.version, skipped: r.skipped.length || undefined });
        return ok({ version: r.version, published: true, skipped: r.skipped }, `Published version ${r.version}.`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "list_capture_versions",
    { title: "List capture versions", description: "A captured screen's versions, newest first: who made each, when, and how (capture, edit, restore, recapture), with the edits in it.", inputSchema: { capture_id: z.string(), include_ops: z.boolean().default(false).describe("Include each version's edit ops") }, annotations: { readOnlyHint: true } },
    async ({ capture_id, include_ops }: { capture_id: string; include_ops: boolean }) => {
      await findCapture(capture_id);
      const rows = await prisma.webCaptureVersion.findMany({ where: { captureId: capture_id }, orderBy: { n: "desc" }, select: { n: true, source: true, ops: true, createdAt: true, createdBy: { select: { name: true, email: true } } } });
      return ok(rows.map((v) => ({ version: v.n, source: v.source, edits: Array.isArray(v.ops) ? v.ops.length : 0, ...(include_ops && { ops: v.ops }), by: v.createdBy.name || v.createdBy.email, at: v.createdAt.toISOString() })));
    },
  );

  tool(
    "restore_capture_version",
    { title: "Restore capture version", description: "Make an earlier version current again, by creating a new version with its page (history is kept, nothing is deleted). An open draft moves onto the new version.", inputSchema: { capture_id: z.string(), version: z.number().int().positive() } },
    async ({ capture_id, version }: { capture_id: string; version: number }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      try {
        const r = await (await edits()).restoreVersion(user, capture_id, version);
        await audit(user, "webcapture.restored", { type: "capture", id: capture_id, label: cap.name }, { via: agent, from: version, version: r.version });
        return ok({ version: r.version }, `Restored version ${version} as version ${r.version}.`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "get_recapture",
    {
      title: "Get a capture's waiting recapture",
      description: "The recapture waiting on a screen (taken with its recapture_link): when and by whom, how many of its edits carried over to the new screen, and which didn't (their element is gone). Look at it with view_capture(capture_id, recapture: true); compare_url opens the side-by-side compare in Carmia. Then keep_recapture or discard_recapture.",
      inputSchema: { capture_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id }: { capture_id: string }) => {
      const cap = await findCapture(capture_id);
      const { pendingOf, recaptureSummary } = await import("../capture-recapture");
      const row = await prisma.webCapture.findUnique({ where: { id: capture_id }, select: { recapture: true, collectionId: true, version: true } });
      const p = pendingOf(row?.recapture);
      if (!p) return ok({ waiting: false, recapture_link: `${captureLink(cap.collectionId)}?recapture=${capture_id}` }, "Nothing is waiting. Recapture the screen with its recapture_link.");
      return ok({ ...recaptureSummary(p), stale: p.base !== row!.version || undefined, compare_url: `${PUBLIC_URL}/captures/${cap.collectionId}/${capture_id}/recapture` });
    },
  );

  tool(
    "keep_recapture",
    { title: "Keep a recapture", description: "Make the screen's waiting recapture (with its carried-over edits) the current version. The old version stays in the history (restore_capture_version undoes this).", inputSchema: { capture_id: z.string() } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      try {
        const { keepRecapture } = await import("../capture-recapture");
        const r = await keepRecapture(user, capture_id);
        await audit(user, "webcapture.recapture-kept", { type: "capture", id: capture_id, label: cap.name }, { via: agent, version: r.version });
        return ok({ version: r.version }, `Kept the recapture as version ${r.version}.`);
      } catch (err) {
        return editFail(err);
      }
    },
  );

  tool(
    "save_capture_as_image",
    {
      title: "Save a capture as an image",
      description: "Add a captured screen's current (published) version to the image library as a high-resolution image (lossless WebP, edits applied, as people see it), so designers can place it in courses like any image. Returns a Media object (src, alt, width, height) to put in a block, e.g. content.image. It stays linked to the screen; after the screen changes (an edit or a kept recapture), save it again for the latest.",
      inputSchema: {
        capture_id: z.string(),
        name: z.string().max(180).optional().describe("Library name (default: '<collection> – <screen>')"),
        alt: z.string().max(500).optional().describe("Default alt text (default: the page title or screen name)"),
        folder_id: z.string().optional().describe("An image library folder"),
        show_click: z.boolean().default(false).describe("Outline the element clicked next"),
      },
    },
    async ({ capture_id, name, alt, folder_id, show_click }: { capture_id: string; name?: string; alt?: string; folder_id?: string; show_click: boolean }) => {
      const denied = noViewers();
      if (denied) return denied;
      const cap = await findCapture(capture_id);
      const { saveCaptureAsImage, CaptureImageError } = await import("../capture-image");
      try {
        const r = await saveCaptureAsImage(user, capture_id, { name, alt, folderId: folder_id ?? null, showClick: show_click });
        await audit(user, "webcapture.saved-as-image", { type: "capture", id: capture_id, label: cap.name }, { via: agent, key: r.key, version: r.version });
        return ok({ ...r, library_url: `${PUBLIC_URL}/images?open=i:${r.key}` }, `Saved "${r.name}" (${r.width}×${r.height}) to the image library.`);
      } catch (err) {
        return fail(err instanceof CaptureImageError || err instanceof Error ? err.message : String(err));
      }
    },
  );

  tool(
    "discard_recapture",
    { title: "Discard a recapture", description: "Throw away the screen's waiting recapture; the screen stays as it is.", inputSchema: { capture_id: z.string() } },
    async ({ capture_id }: { capture_id: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      await findCapture(capture_id);
      const { discardRecapture } = await import("../capture-recapture");
      const gone = await discardRecapture(capture_id);
      return ok({ discarded: gone }, gone ? "Discarded the recapture." : "Nothing was waiting.");
    },
  );

  tool(
    "preview_find_replace",
    {
      title: "Preview find and replace in a capture",
      description: "What a FIND_REPLACE edit would change, without changing anything: each match with its element id, where it is (text, value, alt, title, placeholder, href, style, stylesheet, src…) and context. kind text finds words; image finds an asset sha256; color finds a color (#hex or rgb()). Then apply with apply_capture_edits or save_capture_draft and a FIND_REPLACE op.",
      inputSchema: { capture_id: z.string(), kind: z.enum(["text", "image", "color"]), find: z.string().min(1), match_case: z.boolean().default(false), whole_word: z.boolean().default(false), draft: z.boolean().default(false) },
      annotations: { readOnlyHint: true },
    },
    async ({ capture_id, kind, find, match_case, whole_word, draft }: { capture_id: string; kind: "text" | "image" | "color"; find: string; match_case: boolean; whole_word: boolean; draft: boolean }) => {
      const cap = await findCapture(capture_id);
      const { findMatches } = await import("@carmia/capture/server");
      const { captureHtml } = await import("../web-captures");
      const html = draft ? (await (await edits()).draftHtml(capture_id)).html : await captureHtml(capture_id);
      if (!html) return fail("This capture's page is missing.");
      const r = findMatches(html, kind, find, { matchCase: match_case, wholeWord: whole_word, limit: 200 });
      return ok({ version: cap.version, total: r.total, matches: r.matches }, r.total ? `${r.total} match${r.total === 1 ? "" : "es"}${r.total > r.matches.length ? ` (first ${r.matches.length} shown)` : ""}.` : `No match for "${find}".`);
    },
  );

  tool(
    "upload_capture_image",
    { title: "Upload an image for a capture", description: "Fetch a public https image (PNG, JPEG, GIF, WebP, AVIF or SVG, up to 20 MB) into this organization's capture files. Returns { sha256, mime } for an IMAGE or BACKGROUND edit.", inputSchema: { url: z.string().url() } },
    async ({ url }: { url: string }) => {
      const denied = noViewers();
      if (denied) return denied;
      if (!/^https:\/\//i.test(url.trim())) return fail("Only public https image addresses are allowed.");
      const { storeCaptureImage } = await import("../web-captures");
      const { CAPTURE_LIMITS } = await import("@carmia/capture");
      const r = await safeFetch(url, { maxBytes: CAPTURE_LIMITS.asset, timeoutMs: 20_000, accept: "image/*" }).catch((e: Error) => {
        throw new Error(/too large/.test(e.message) ? "That image is larger than 20 MB." : e.message);
      });
      const img = await storeCaptureImage(r.body);
      return ok(img, "Use it in an IMAGE op ({ op: \"IMAGE\", id, sha256, mime }) or a BACKGROUND op.");
    },
  );

  /* ---------------------------------------------------------- screenshots */

  const STEP = z.object({ action: z.enum(["goto", "click", "fill", "select", "press", "hover", "scroll", "wait"]), target: z.string().optional().describe("Playwright selector: CSS (#id, .class) or text=Visible text"), value: z.string().optional(), ms: z.number().optional() });
  const RECIPE = {
    name: z.string().describe("What the screenshot shows, e.g. 'Devices list'"),
    url: z.string().describe("Page to open: a path on the app (e.g. /#/devices) or a full address on its allowed domains"),
    steps: z.array(STEP).max(40).optional().describe("Actions before the screenshot (after sign-in), e.g. open a menu or a dialog"),
    width: z.number().int().optional().describe("Window width (default 1440)"),
    height: z.number().int().optional().describe("Window height (default 900)"),
    scale: z.number().optional().describe("Pixel density: 1, 2 (default, retina) or 3"),
    crop: z.string().optional().describe("Selector of the element to frame (default: the whole window)"),
    highlights: z.array(z.object({ target: z.string(), label: z.string().optional(), numbered: z.boolean().optional(), color: z.string().optional() })).max(20).optional().describe("Boxes drawn around elements; numbered ones get 1, 2, 3… callouts"),
    redactions: z.array(z.string()).max(30).optional().describe("Selectors of elements to blur (names, emails, keys)"),
    ignore: z.array(z.string()).max(30).optional().describe("Selectors of dynamic areas (dates, counters) to skip when checking for changes"),
    hide: z.array(z.string()).max(30).optional().describe("Selectors of temporary messaging to hide in this screenshot that the app's automatic cleanup misses (banners, promos)"),
    alt: z.string().optional().describe("Alt text for the image"),
  };
  /** A smaller JPEG of a library image, for the assistant to look at. */
  const previewOf = async (src: string) => {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const { ASSET_DIR } = await import("../assets");
    const sharp = (await import("sharp")).default;
    const buf = await readFile(join(ASSET_DIR, src.replace(/^\/assets\//, "")));
    return (await sharp(buf).resize({ width: 1280, withoutEnlargement: true }).jpeg({ quality: 78 }).toBuffer()).toString("base64");
  };

  tool(
    "list_capture_profiles",
    {
      title: "List apps to screenshot",
      description: "The web apps Carmia can screenshot (capture profiles set up by an organization owner, e.g. a demo tenant's admin portal), with their start address and allowed domains. Use a profile's id with capture_screenshot.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const profiles = await prisma.captureProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, startUrl: true, allowedHosts: true, schedule: true, scheduleHour: true, scheduleDay: true, _count: { select: { recipes: true } } } });
      const { describeSchedule } = await import("@/lib/schedule");
      return ok(profiles.map((p) => ({ id: p.id, name: p.name, start_url: p.startUrl, allowed_domains: p.allowedHosts, screenshots: p._count.recipes, refresh_schedule: describeSchedule(p) })), profiles.length ? undefined : "No apps are set up for screenshots. An organization owner adds them in Admin → Screen capture.");
    },
  );

  tool(
    "capture_screenshot",
    {
      title: "Capture a screenshot of an app",
      description:
        "Sign in to an app (a capture profile) in a headless browser, follow the steps, and save a screenshot to the image library. Returns the image (so you can check it) and its src for add_image or update_block. The recipe is saved, so the screenshot can be refreshed later when the app changes. Tips: wait for something on the page before capturing ({action:'wait', target:'text=Devices'}); highlight what the learner should click, numbered for a sequence; blur personal data. Temporary messaging (pop-ups on arrival, in-app guides, toasts, cookie notices, trial/upgrade banners) is removed automatically when the app's profile has cleanup on; the result lists what was removed. Look at the image: if a banner or pop-up remains, recapture with its selector in hide.",
      inputSchema: { profile_id: z.string(), ...RECIPE },
    },
    async ({ profile_id, ...recipe }: { profile_id: string } & import("../capture-types").RecipeInput) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't take screenshots.");
      const { cleanRecipe, captureRecipe } = await import("../capture");
      const r = await prisma.captureRecipe.create({ data: { ...cleanRecipe(recipe), profileId: profile_id, createdById: user.id } });
      try {
        const shot = await captureRecipe(r.id, user.id);
        await audit(user, "capture.taken", { type: "capture", id: r.id, label: r.name });
        return {
          content: [
            { type: "image", data: await previewOf(shot.src), mimeType: "image/jpeg" },
            { type: "text", text: JSON.stringify({ recipe_id: r.id, src: shot.src, width: shot.width, height: shot.height, version: shot.version, page: shot.pageTitle, alt: r.alt, removed_first: shot.cleaned }) },
          ],
        };
      } catch (e) {
        await prisma.captureRecipe.delete({ where: { id: r.id } }).catch(() => {});
        return fail(e instanceof Error ? e.message : "The capture failed.");
      }
    },
  );

  tool(
    "recapture_screenshot",
    {
      title: "Capture a saved screenshot again",
      description: "Run a saved screenshot recipe again (optionally changing it first) and save the result as its next version. Returns the new image and src. Courses keep using the version they had; image refresh runs (coming) update courses.",
      inputSchema: { recipe_id: z.string(), changes: z.object(RECIPE).partial().optional().describe("Fields to change before capturing") },
    },
    async ({ recipe_id, changes }: { recipe_id: string; changes?: Partial<import("../capture-types").RecipeInput> }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't take screenshots.");
      const { cleanRecipe, captureRecipe } = await import("../capture");
      const cur = await prisma.captureRecipe.findUnique({ where: { id: recipe_id } });
      if (!cur) return fail("No screenshot recipe with that id.");
      if (changes) await prisma.captureRecipe.update({ where: { id: recipe_id }, data: cleanRecipe({ ...(cur as unknown as import("../capture-types").RecipeInput), ...changes }) });
      try {
        const shot = await captureRecipe(recipe_id, user.id);
        await audit(user, "capture.taken", { type: "capture", id: recipe_id, label: cur.name });
        return { content: [{ type: "image", data: await previewOf(shot.src), mimeType: "image/jpeg" }, { type: "text", text: JSON.stringify({ recipe_id, src: shot.src, version: shot.version, removed_first: shot.cleaned }) }] };
      } catch (e) {
        return fail(e instanceof Error ? e.message : "The capture failed.");
      }
    },
  );

  tool(
    "list_images",
    {
      title: "Search the image library",
      description:
        "Images in Carmia's library: screenshots (recipe id, app, version, when last checked) and uploaded or imported pictures, with their folder, labels, alt text, when they were added, whether they're stale (not updated or checked within the organization's limit) and how many courses use them. Use an image's src with add_image or in a block's image field. Filter by words, type, folder, labels, freshness, usage and age.",
      inputSchema: {
        query: z.string().optional().describe("Words in the name, alt text, labels, page address or app"),
        kind: z.enum(["all", "screenshots", "uploads"]).default("all"),
        folder_id: z.string().optional().describe("A folder id from list_image_folders, or \"unfiled\" or \"archived\""),
        labels: z.array(z.string()).max(5).optional().describe("Only images with all of these labels"),
        stale: z.boolean().optional().describe("true: only stale images; false: only fresh ones"),
        used: z.boolean().optional().describe("true: only images used in courses; false: only unused ones"),
        added_within_days: z.number().int().min(1).max(3650).optional(),
        sort: z.enum(["added", "added-asc", "updated", "stalest", "name", "size"]).default("added"),
        limit: z.number().int().min(1).max(200).default(30),
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { query?: string; kind: "all" | "screenshots" | "uploads"; folder_id?: string; labels?: string[]; stale?: boolean; used?: boolean; added_within_days?: number; sort: "added" | "added-asc" | "updated" | "stalest" | "name" | "size"; limit: number }) => {
      const { loadLibrary } = await import("../image-library");
      const { parseFilters } = await import("../image-library-types");
      const f = parseFilters({ q: a.query, type: a.kind === "uploads" ? "images" : a.kind, folder: a.folder_id, label: a.labels, fresh: a.stale === undefined ? undefined : a.stale ? "stale" : "fresh", usage: a.used === undefined ? undefined : a.used ? "used" : "unused", sort: a.sort });
      const lib = await loadLibrary({ ...f, limit: a.limit });
      let items = lib.items;
      if (a.added_within_days) items = items.filter((i) => Date.now() - Date.parse(i.addedAt) <= a.added_within_days! * 86_400_000);
      const folders = new Map(lib.folders.map((x) => [x.id, x.name]));
      return ok(
        {
          total: lib.total,
          stale_after_days: lib.staleAfterDays,
          images: items.map((i) => ({
            id: i.id,
            kind: i.kind,
            name: i.name,
            src: i.src,
            width: i.width,
            height: i.height,
            alt: i.alt,
            labels: i.labels,
            folder: i.folderId ? { id: i.folderId, name: folders.get(i.folderId) } : null,
            added: i.addedAt,
            ...(i.kind === "screenshot" ? { recipe_id: i.recipeId, app: i.app?.name, version: i.versions, last_checked: i.checkedAt } : {}),
            stale: i.stale,
            used_in_courses: i.courses,
            archived: i.archived,
          })),
        },
        lib.total > items.length ? `Showing ${items.length} of ${lib.total}. Raise limit or narrow the filters for more.` : undefined,
      );
    },
  );

  tool(
    "list_image_folders",
    {
      title: "List image library folders",
      description: "The image library's folders (nested: parent_id), with how many images each holds, and the labels in use with their counts.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const { loadLibrary } = await import("../image-library");
      const { parseFilters } = await import("../image-library-types");
      const lib = await loadLibrary({ ...parseFilters({}), limit: 1 });
      return ok({ folders: lib.folders.map((x) => ({ id: x.id, name: x.name, parent_id: x.parentId, images: x.count })), labels: lib.labels, totals: lib.totals });
    },
  );

  tool(
    "organize_images",
    {
      title: "Organize images: folders, labels, alt text, archive",
      description:
        "Editors: file images into a folder (creating it by name if needed, optionally inside a parent), add or remove labels, set alt text or rename one image, or archive/restore. Image ids come from list_images (\"s:…\" screenshots, \"i:…\" uploads). Doesn't change any course.",
      inputSchema: {
        image_ids: z.array(z.string()).min(1).max(500),
        folder_id: z.string().nullable().optional().describe("Move into this folder; null takes them out of folders"),
        new_folder: z.object({ name: z.string().min(1).max(80), parent_id: z.string().optional() }).optional().describe("Create a folder (or use the existing one with this name there) and move them into it"),
        add_labels: z.array(z.string()).max(10).optional(),
        remove_labels: z.array(z.string()).max(10).optional(),
        archived: z.boolean().optional(),
        alt: z.string().max(500).optional().describe("Alt text (one image only)"),
        name: z.string().max(180).optional().describe("New name (one image only)"),
      },
    },
    async (a: { image_ids: string[]; folder_id?: string | null; new_folder?: { name: string; parent_id?: string }; add_labels?: string[]; remove_labels?: string[]; archived?: boolean; alt?: string; name?: string }) => {
      if (user.role === "VIEWER") return fail("Viewers can't change the image library.");
      const lib = await import("../image-library");
      let folderId = a.folder_id;
      if (a.new_folder) {
        const existing = await prisma.imageFolder.findFirst({ where: { parentId: a.new_folder.parent_id ?? null, name: { equals: a.new_folder.name.trim(), mode: "insensitive" } } });
        folderId = existing?.id ?? (await lib.createFolder(user, a.new_folder.name, a.new_folder.parent_id)).id;
      }
      if ((a.alt !== undefined || a.name !== undefined) && a.image_ids.length !== 1) return fail("alt and name apply to one image at a time.");
      const count = await lib.organize(a.image_ids, { folderId, addLabels: a.add_labels, removeLabels: a.remove_labels, archived: a.archived });
      if (a.alt !== undefined || a.name !== undefined) await lib.updateItem(a.image_ids[0]!, { alt: a.alt, name: a.name });
      return ok({ updated: count, ...(folderId !== undefined && { folder_id: folderId }) });
    },
  );

  tool(
    "refresh_screenshots",
    {
      title: "Refresh screenshots and update courses",
      description:
        "Organization owners: capture saved screenshots again (all, one app's, or chosen recipes). Each one that changed beyond the threshold (default 0.002% of pixels, about 100 pixels on a 2x screenshot, outside ignore regions; unchanged pages compare as identical) becomes a new version in the image library, and every course using an older version is updated to it and flagged for its owner to review before publishing. Runs in the background: returns a run id; call get_refresh_report to follow it.",
      inputSchema: { profile_id: z.string().optional(), recipe_ids: z.array(z.string()).max(200).optional(), threshold: z.number().min(0).max(1).optional() },
    },
    async ({ profile_id, recipe_ids, threshold }: { profile_id?: string; recipe_ids?: string[]; threshold?: number }) => {
      if (user.role !== "OWNER") return fail("Only organization owners can refresh screenshots across courses. Use recapture_screenshot for one screenshot.");
      const { startRefresh } = await import("../capture-refresh");
      const runId = await startRefresh(user, { ...(profile_id && { profileId: profile_id }), ...(recipe_ids?.length && { recipeIds: recipe_ids }) }, threshold ?? 0.00002);
      return ok({ run_id: runId, report: `${PUBLIC_URL}/images/runs/${runId}` }, "Started. Call get_refresh_report with the run id to see progress and results.");
    },
  );

  tool(
    "discover_pages",
    {
      title: "Find an app's pages",
      description:
        "Organization owners: sign in to a capture profile's app and follow its links from the start page to list its pages (address, a suggested screenshot name, and whether it already has a screenshot). Follows links only, never buttons; stays on the profile's allowed domains; never opens sign-out or data-changing links (delete, remove, reset…); pages with ids (one user, one device…) appear once, as an example. Takes up to about two minutes; for big apps use capture_all_pages, which finds pages in the background. Use the result to choose pages for capture_all_pages (urls).",
      inputSchema: {
        profile_id: z.string(),
        max_pages: z.number().int().min(1).max(500).optional().describe("Default 60."),
        max_depth: z.number().int().min(0).max(6).optional().describe("Clicks from the start page. Default 3."),
        exclude: z.array(z.string()).max(30).optional().describe("Skip addresses or link texts matching these (* matches anything), e.g. [\"*/reports/*\", \"#/billing\"]."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ profile_id, max_pages, max_depth, exclude }: { profile_id: string; max_pages?: number; max_depth?: number; exclude?: string[] }) => {
      if (user.role !== "OWNER") return fail("Only organization owners can crawl an app.");
      const { discoverPages } = await import("../capture");
      const r = await discoverPages(profile_id, { maxPages: max_pages ?? 60, maxDepth: max_depth, exclude, budgetMs: 110_000 });
      return ok(
        { pages: r.pages.map((p) => ({ url: p.url, name: p.name, depth: p.depth, already_captured: p.captured })), stopped_early: r.truncated, links_not_followed: r.skipped },
        r.truncated ? "Stopped at the page or time limit. capture_all_pages without urls finds every page in the background." : undefined,
      );
    },
  );

  tool(
    "capture_all_pages",
    {
      title: "Capture every page of an app",
      description:
        "Organization owners: take a screenshot of every page of a capture profile's app, in the background. Without urls it finds the pages itself (as discover_pages, up to max_pages, default 150); with urls it captures just those. Each page gets its own screenshot recipe in the image library (so refresh runs keep it current); pages that already have one are captured again (refresh_existing, default true) or skipped. Returns a run id: follow it with get_refresh_report. Dialogs, tabs and other states behind clicks still need capture_screenshot with steps.",
      inputSchema: {
        profile_id: z.string(),
        urls: z.array(z.union([z.string(), z.object({ url: z.string(), name: z.string().optional() })])).max(500).optional().describe("Just these pages: addresses, or { url, name } (names from discover_pages make better screenshot names)."),
        max_pages: z.number().int().min(1).max(500).optional(),
        max_depth: z.number().int().min(0).max(6).optional(),
        exclude: z.array(z.string()).max(30).optional(),
        width: z.number().int().min(320).max(3840).optional().describe("Window width, default 1440."),
        height: z.number().int().min(240).max(2400).optional().describe("Window height, default 900."),
        scale: z.union([z.literal(1), z.literal(2)]).optional().describe("Default 2 (sharp on high-resolution screens); 1 makes smaller files."),
        refresh_existing: z.boolean().default(true).describe("Also capture again pages that already have a screenshot (changed ones get a new version and their courses are flagged for review). false: only new pages."),
      },
    },
    async (a: { profile_id: string; refresh_existing?: boolean; urls?: (string | { url: string; name?: string })[]; max_pages?: number; max_depth?: number; exclude?: string[]; width?: number; height?: number; scale?: number }) => {
      if (user.role !== "OWNER") return fail("Only organization owners can capture every page of an app. Use capture_screenshot for one page.");
      const running = await prisma.captureRun.findFirst({ where: { status: "running", startedAt: { gt: new Date(Date.now() - 60 * 60_000) } } });
      if (running) return fail(`A screenshot run is already going (run ${running.id}). Follow it with get_refresh_report, then try again.`);
      const { startCrawl } = await import("../capture-refresh");
      const runId = await startCrawl(user, a.profile_id, { refreshExisting: a.refresh_existing !== false, urls: a.urls, maxPages: a.max_pages, maxDepth: a.max_depth, exclude: a.exclude, width: a.width, height: a.height, scale: a.scale });
      return ok({ run_id: runId, report: `${PUBLIC_URL}/images/runs/${runId}` }, "Started. Finding pages can take a few minutes, then each page takes a few seconds. Call get_refresh_report with the run id to follow it.");
    },
  );

  tool(
    "inspect_page",
    {
      title: "Inspect a page of an app (find selectors)",
      description:
        "Open a page of a capture profile's app like capture_screenshot does (sign-in, cleanup, steps) and report what it's made of, without taking a screenshot: the element chain under given points (x, y in the window, default 1440×900; it goes into iframes and open shadow roots, and a closed shadow root shows as its host), where given texts appear (main page, each frame, open shadow roots), and the page's frames. Use it to find selectors for steps, hide, crop and highlights, or to see why something isn't removed.",
      inputSchema: {
        profile_id: z.string(),
        url: z.string().describe("Page to open (a path on the app or a full address)"),
        steps: RECIPE.steps,
        points: z.array(z.object({ x: z.number(), y: z.number() })).max(10).optional(),
        texts: z.array(z.string()).max(10).optional(),
        width: z.number().int().min(320).max(3840).optional(),
        height: z.number().int().min(240).max(2400).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { profile_id: string; url: string; steps?: import("../capture-types").CaptureStep[]; points?: { x: number; y: number }[]; texts?: string[]; width?: number; height?: number }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't inspect apps.");
      const { cleanRecipe, inspectPage } = await import("../capture");
      const r = await inspectPage(a.profile_id, cleanRecipe({ name: "inspect", url: a.url, steps: a.steps, width: a.width, height: a.height }), { points: a.points, texts: a.texts });
      return ok(r);
    },
  );

  tool(
    "get_refresh_report",
    {
      title: "Get a screenshot refresh report",
      description: "A refresh run's report: status, each screenshot (changed with how much, unchanged, new, or failed with why), and the courses updated with their review status (pending, kept, reverted). Without run_id: the latest run.",
      inputSchema: { run_id: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ run_id }: { run_id?: string }) => {
      const run = await prisma.captureRun.findFirst({ where: run_id ? { id: run_id } : undefined, orderBy: { startedAt: "desc" }, include: { updates: true } });
      if (!run) return fail(run_id ? "No refresh run with that id." : "No refresh runs yet.");
      const titles = new Map((await prisma.course.findMany({ where: { id: { in: run.updates.map((u) => u.courseId) } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
      return ok({
        run_id: run.id,
        kind: run.trigger === "crawl" ? "capture every page" : run.trigger,
        ...(run.trigger === "crawl" && { pages: (run.scope as { crawl?: unknown }).crawl }),
        status: run.status,
        started: run.startedAt,
        finished: run.finishedAt,
        report: `${PUBLIC_URL}/images/runs/${run.id}`,
        screenshots: run.results,
        course_updates: run.updates.map((u) => ({ course_id: u.courseId, course: titles.get(u.courseId), image: u.recipeName, from: u.fromSrc, to: u.toSrc, places: (u.places as unknown[]).length, review: u.status })),
      });
    },
  );

  tool(
    "list_image_reviews",
    {
      title: "List image updates waiting for review",
      description:
        "Courses whose images were updated by a screenshot refresh run and are waiting for review, with each update (image, before and after src, where in the course). A course with pending updates can't be exported to an LMS or published as a live package until its owner (or an organization owner) reviews and signs off in the editor. Sign-off is deliberately a person's decision: assistants can't do it.",
      inputSchema: { course_id: z.string().optional().describe("Only this course") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id?: string }) => {
      const ids = [...(await accessibleCourses(user)).keys()];
      const rows = await prisma.courseImageUpdate.findMany({ where: { status: "pending", courseId: course_id ? course_id : { in: ids } }, orderBy: { createdAt: "asc" } });
      const visible = rows.filter((r) => ids.includes(r.courseId));
      const titles = new Map((await prisma.course.findMany({ where: { id: { in: [...new Set(visible.map((r) => r.courseId))] } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
      const byCourse = new Map<string, typeof visible>();
      for (const r of visible) byCourse.set(r.courseId, [...(byCourse.get(r.courseId) ?? []), r]);
      return ok(
        [...byCourse].map(([id, us]) => ({ course_id: id, course: titles.get(id), review_in_editor: `${editorUrl(id)}?images=review`, updates: us.map((u) => ({ image: u.recipeName, before: u.fromSrc, after: u.toSrc, places: (u.places as { lessonTitle?: string }[]).map((p) => p.lessonTitle ?? "course settings") })) })),
        byCourse.size ? undefined : "No image updates are waiting for review.",
      );
    },
  );

  /* ----------------------------------------------------------------- ship */

  tool(
    "export_course",
    {
      title: "Export course",
      description: "Get a download link (valid 1 hour): an LMS package (scorm12, scorm2004 in the edition set by tracking.scormEdition, xapi, cmi5), a self-contained website (web, opens offline), a printable PDF (pdf) or the course file (json). LMS packages report progress, quiz scores and question-level answers as set by the course's tracking settings (update_course tracking).",
      inputSchema: { course_id: z.string(), format: z.enum(["web", "json", "scorm12", "scorm2004", "xapi", "cmi5", "pdf"]).default("web") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, format }: { course_id: string; format: string }) => {
      await assertCourse(course_id);
      const sig = await new SignJWT({ course: course_id, format }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").setAudience("export").sign(new TextEncoder().encode(process.env.SESSION_SECRET ?? ""));
      return ok({ url: `${PUBLIC_URL}/api/courses/${course_id}/export?format=${format}&sig=${sig}`, expires_in_minutes: 60 });
    },
  );

  /* ---------------------------------------------------------- translation */

  tool(
    "get_translation_units",
    {
      title: "Get text to translate",
      description:
        "Every piece of learner-facing text in the course as translation units { id, kind: plain|rich, text }, plus the player's own interface text (ids labels.*), with the existing translation into target_language where there is one. Translate each text (rich text: keep the HTML tags and href values exactly, translate only the words; labels: keep {placeholders} and ICU plural syntax {n, plural, one {…} other {…}}, adding the plural categories the language needs) and send them back with apply_translation. Use only_untranslated to continue a partial translation.",
      inputSchema: { course_id: z.string(), target_language: z.string().describe("BCP 47 tag: fr, de, es-MX, ar, ja…"), only_untranslated: z.boolean().default(false), include_labels: z.boolean().default(true) },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, target_language, only_untranslated, include_labels }: { course_id: string; target_language: string; only_untranslated: boolean; include_labels: boolean }) => {
      await assertCourse(course_id);
      const { translationUnits } = await import("../translations");
      const r = await translationUnits(user, course_id, target_language);
      const units = r.units
        .filter((u) => include_labels || !u.id.startsWith("labels."))
        .filter((u) => !only_untranslated || !r.targets.has(u.id))
        .map((u) => ({ id: u.id, kind: u.kind, text: u.text, ...(r.targets.has(u.id) && { translation: r.targets.get(u.id) }) }));
      return ok({ source_language: r.course.locale || "en", target_language: r.trg, existing_translation_id: r.existingId ?? null, count: units.length, units });
    },
  );

  tool(
    "apply_translation",
    {
      title: "Apply translation",
      description:
        "Create or update the course's translation into target_language from translated text by unit id (from get_translation_units). The translation is its own course, linked to this one, with the language set (right to left for Arabic, Hebrew…). It's rebuilt from this course's current content, so new blocks come along; units you leave out keep an earlier translation, or else the source text. Send large courses in several calls: each call adds to what's there.",
      inputSchema: { course_id: z.string(), target_language: z.string(), texts: z.record(z.string(), z.string()).describe("{ unit id: translated text }") },
    },
    async ({ course_id, target_language, texts }: { course_id: string; target_language: string; texts: Record<string, string> }) => {
      await assertCourse(course_id, "edit");
      const { applyTranslation } = await import("../translations");
      const r = await applyTranslation(user, course_id, target_language, new Map(Object.entries(texts)));
      return ok({ ...r, editor_url: `${PUBLIC_URL}/courses/${r.courseId}` }, r.untranslated ? `${r.untranslated} units are still in the source language: call get_translation_units with only_untranslated to finish.` : "Every unit is translated. validate_course on the translation, then render_preview to check it.");
    },
  );

  tool(
    "list_translations",
    { title: "List translations", description: "A course's translations (language, title, id), or for a translation, the course it came from.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listTranslations } = await import("../translations");
      return ok(await listTranslations(course_id));
    },
  );

  /* -------------------------------------------------------- live packages */

  const liveDownload = async (course_id: string, pkg: string) => {
    const sig = await new SignJWT({ pkg }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").setAudience("live-package").sign(new TextEncoder().encode(process.env.SESSION_SECRET ?? ""));
    return `${PUBLIC_URL}/api/courses/${course_id}/live/${pkg}?sig=${sig}`;
  };

  tool(
    "create_live_package",
    {
      title: "Create live package",
      description: "Create a live LMS package: a small zip uploaded to the LMS once that loads the published version of the course from this server at every launch. Later changes reach learners with publish_live_package, with no re-upload. Learners need a connection to this server; use export_course for an offline package. Returns a download link (valid 1 hour).",
      inputSchema: { course_id: z.string(), standard: z.enum(["scorm12", "scorm2004", "xapi", "cmi5"]).default("scorm12"), title: z.string().optional() },
    },
    async ({ course_id, standard, title }: { course_id: string; standard: "scorm12" | "scorm2004" | "xapi" | "cmi5"; title?: string }) => {
      await assertCourse(course_id, "edit");
      const { createLivePackage } = await import("../live-packages");
      const p = await createLivePackage(user, course_id, standard, title);
      return ok({ id: p.id, title: p.title, version: 1, download_url: await liveDownload(course_id, p.id), expires_in_minutes: 60 }, "Upload the zip to the LMS once. After changing the course, call publish_live_package so learners get the changes at their next launch.");
    },
  );

  tool(
    "list_live_packages",
    { title: "List live packages", description: "The course's live LMS packages: standard, published version and date, launches, whether each is turned off, its update options (notify_updates, reset_on_update), and anonymous results the players reported (finished includes passed and failed; average score).", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listLivePackages } = await import("../live-packages");
      return ok((await listLivePackages(course_id)).map((p) => ({ id: p.id, title: p.title, standard: p.standard, version: p.version, published_at: p.publishedAt, launches: p.launches, turned_off: p.revoked, notify_updates: p.notifyUpdates, reset_on_update: p.resetOnUpdate, results: p.stats ? { launches_reported: p.stats.sessions, finished: p.stats.completed + p.stats.passed + p.stats.failed, passed: p.stats.passed, failed: p.stats.failed, average_score: p.stats.avgScore } : null })));
    },
  );

  tool(
    "publish_live_package",
    { title: "Publish live package update", description: "Publish the course as it is now to a live package: learners get it at their next launch. Their progress carries over (lessons are matched by id, so added or reordered lessons are fine). Validate the course first.", inputSchema: { course_id: z.string(), package_id: z.string() } },
    async ({ course_id, package_id }: { course_id: string; package_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listLivePackages, publishLivePackage } = await import("../live-packages");
      if (!(await listLivePackages(course_id)).some((p) => p.id === package_id)) throw new Error("That live package doesn't belong to this course.");
      const r = await publishLivePackage(user, package_id);
      return ok({ version: r.version }, `Published version ${r.version}.`);
    },
  );

  tool(
    "set_live_package_options",
    {
      title: "Set live package update options",
      description:
        "What returning learners get after you publish an update (from their next launch; no re-upload): notify_updates shows \"This course has been updated since your last visit\"; reset_on_update starts them again from the beginning (use only when an update makes old progress meaningless).",
      inputSchema: { course_id: z.string(), package_id: z.string(), notify_updates: z.boolean().optional(), reset_on_update: z.boolean().optional() },
    },
    async ({ course_id, package_id, notify_updates, reset_on_update }: { course_id: string; package_id: string; notify_updates?: boolean; reset_on_update?: boolean }) => {
      await assertCourse(course_id, "edit");
      const { listLivePackages, setLivePackageOptions } = await import("../live-packages");
      if (!(await listLivePackages(course_id)).some((p) => p.id === package_id)) throw new Error("That live package doesn't belong to this course.");
      await setLivePackageOptions(user, package_id, { notifyUpdates: notify_updates, resetOnUpdate: reset_on_update });
      const p = (await listLivePackages(course_id)).find((x) => x.id === package_id)!;
      return ok({ package_id, notify_updates: p.notifyUpdates, reset_on_update: p.resetOnUpdate });
    },
  );

  tool(
    "turn_off_live_package",
    {
      title: "Turn off live package",
      description: "Withdraw a live package for good: learners who launch it are told the course has been withdrawn. This can't be undone (create a new package if needed). Confirm with the user first.",
      inputSchema: { course_id: z.string(), package_id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, package_id }: { course_id: string; package_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listLivePackages, revokeLivePackage } = await import("../live-packages");
      if (!(await listLivePackages(course_id)).some((p) => p.id === package_id)) throw new Error("That live package doesn't belong to this course.");
      await revokeLivePackage(user, package_id);
      return ok({ package_id, turned_off: true });
    },
  );

  // Share links (Rise's Quick Share): a public web link to the published course, with results.
  const shareOf = async (course_id: string, share_id: string) => {
    const { listShareLinks } = await import("../share-links");
    const l = (await listShareLinks(course_id)).find((x) => x.id === share_id);
    if (!l) throw new Error("That share link doesn't belong to this course.");
    return l;
  };
  const shareOut = (l: Awaited<ReturnType<typeof import("../share-links").listShareLinks>>[number]) => ({
    id: l.id,
    url: l.url,
    status: l.status,
    version: l.version,
    published_at: l.publishedAt,
    guestbook: l.guestbook,
    expected_audience: l.expectedAudience,
    expires_at: l.expiresAt,
    views: l.views,
    notify_updates: l.notifyUpdates,
    reset_on_update: l.resetOnUpdate,
    has_password: l.hasPassword,
    results: l.stats ? { learners: l.stats.sessions, finished: l.stats.completed + l.stats.passed + l.stats.failed, passed: l.stats.passed, failed: l.stats.failed, average_score: l.stats.avgScore } : null,
  });

  tool(
    "create_share_link",
    {
      title: "Create share link",
      description:
        "Share the course as a public web link (Rise's Quick Share): anyone with the URL can take it in a browser, with no LMS. It shows the course as it is now; later changes reach learners with publish_share_link. guestbook: off (anonymous), name, or email (name and email; emails are shown only to owners and the link's creator). expected_audience sets the completion rate's denominator; expires_at (ISO date-time) ends the link. password (4–200 characters) makes learners enter it before the course opens; give it to them separately from the link. Confirm with the user before sharing a course publicly.",
      inputSchema: { course_id: z.string(), guestbook: z.enum(["off", "name", "email"]).default("off"), expected_audience: z.number().int().min(1).optional(), expires_at: z.string().optional(), title: z.string().optional(), password: z.string().min(4).max(200).optional() },
    },
    async ({ course_id, guestbook, expected_audience, expires_at, title, password }: { course_id: string; guestbook: "off" | "name" | "email"; expected_audience?: number; expires_at?: string; title?: string; password?: string }) => {
      await assertCourse(course_id, "edit");
      const { createShareLink } = await import("../share-links");
      const l = await createShareLink(user, course_id, { guestbook, expectedAudience: expected_audience ?? null, expiresAt: expires_at ?? null, title, password });
      return ok({ id: l.id, url: l.url, guestbook, has_password: !!password }, "Send the URL to learners. After changing the course, call publish_share_link so they get the changes.");
    },
  );

  tool(
    "list_share_links",
    { title: "List share links", description: "The course's share links: URL, status (live, off, expired), published version, guestbook, expected audience, expiry, views and summary results (learners, finished, passed, failed, average score).", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listShareLinks } = await import("../share-links");
      return ok((await listShareLinks(course_id)).map(shareOut));
    },
  );

  tool(
    "get_share_results",
    {
      title: "Get share link results",
      description:
        "A share link's results for analysis: views, learners, completion rate (against the expected audience when set), average score, and one row per learner (name from the guestbook, email only for owners and the link's creator, status, progress 0..1, best score, started and last active). Use it to summarize how a course is doing and suggest improvements. Survey answers are in get_survey_results.",
      inputSchema: { course_id: z.string(), share_id: z.string(), limit: z.number().int().min(1).max(1000).default(200) },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, share_id, limit }: { course_id: string; share_id: string; limit: number }) => {
      await assertCourse(course_id);
      await shareOf(course_id, share_id);
      const { shareResults } = await import("../share-links");
      const r = await shareResults(user, share_id);
      return ok({
        url: r.url,
        status: r.status,
        guestbook: r.guestbook,
        views: r.views,
        learners: r.learners,
        finished: r.finished,
        passed: r.passed,
        failed: r.failed,
        expected_audience: r.expectedAudience,
        completion_rate: r.completionRate,
        average_score: r.avgScore,
        average_progress: r.avgProgress,
        learner_rows: r.rows.slice(0, limit).map((x) => ({ name: x.name, ...(r.showsEmails && { email: x.email }), status: x.status, progress: x.progress, score: x.score, version: x.version, started_at: x.startedAt, last_active_at: x.lastActiveAt })),
        truncated: r.rows.length > limit,
      });
    },
  );

  tool(
    "update_share_link",
    {
      title: "Update share link",
      description: "Change a share link's settings: guestbook (off, name, email), expected_audience (null clears it), expires_at (ISO date-time; null clears it), notify_updates and reset_on_update (what returning learners get after publish_share_link), password (sets or changes it, 4–200 characters; null removes it; changing or removing it signs out everyone who entered the old one).",
      inputSchema: { course_id: z.string(), share_id: z.string(), guestbook: z.enum(["off", "name", "email"]).optional(), expected_audience: z.number().int().min(1).nullable().optional(), expires_at: z.string().nullable().optional(), notify_updates: z.boolean().optional(), reset_on_update: z.boolean().optional(), password: z.string().min(4).max(200).nullable().optional() },
    },
    async (a: { course_id: string; share_id: string; guestbook?: "off" | "name" | "email"; expected_audience?: number | null; expires_at?: string | null; notify_updates?: boolean; reset_on_update?: boolean; password?: string | null }) => {
      await assertCourse(a.course_id, "edit");
      await shareOf(a.course_id, a.share_id);
      const { updateShareLink } = await import("../share-links");
      const { setLivePackageOptions } = await import("../live-packages");
      await updateShareLink(user, a.share_id, { guestbook: a.guestbook, expectedAudience: a.expected_audience, expiresAt: a.expires_at, password: a.password });
      if (a.notify_updates !== undefined || a.reset_on_update !== undefined) await setLivePackageOptions(user, a.share_id, { notifyUpdates: a.notify_updates, resetOnUpdate: a.reset_on_update });
      return ok(shareOut(await shareOf(a.course_id, a.share_id)));
    },
  );

  tool(
    "publish_share_link",
    { title: "Publish share link update", description: "Publish the course as it is now to a share link: learners get it the next time they open the link, keeping their progress. Validate the course first.", inputSchema: { course_id: z.string(), share_id: z.string() } },
    async ({ course_id, share_id }: { course_id: string; share_id: string }) => {
      await assertCourse(course_id, "edit");
      await shareOf(course_id, share_id);
      const { publishLivePackage } = await import("../live-packages");
      const r = await publishLivePackage(user, share_id);
      return ok({ version: r.version }, `Published version ${r.version}.`);
    },
  );

  tool(
    "turn_off_share_link",
    {
      title: "Turn off or delete share link",
      description: "Withdraw a share link: people who open it are told the course was withdrawn; its results stay. With delete: true, also delete everything it collected (progress, guest names and emails, survey answers). Neither can be undone. Confirm with the user first.",
      inputSchema: { course_id: z.string(), share_id: z.string(), delete: z.boolean().default(false) },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, share_id, delete: del }: { course_id: string; share_id: string; delete: boolean }) => {
      await assertCourse(course_id, "edit");
      await shareOf(course_id, share_id);
      if (del) {
        const { deleteShareLink } = await import("../share-links");
        await deleteShareLink(user, share_id);
        return ok({ share_id, deleted: true });
      }
      const { revokeLivePackage } = await import("../live-packages");
      await revokeLivePackage(user, share_id);
      return ok({ share_id, turned_off: true });
    },
  );

  /* LMS links (LTI 1.3): the course offered to connected LMSs; instructors add it from the LMS, grades go back. */
  const lmsOf = async (course_id: string, link_id: string) => {
    const { listLtiLinks } = await import("../lti");
    const l = (await listLtiLinks(course_id)).find((x) => x.id === link_id);
    if (!l) throw new Error("That LMS link doesn't belong to this course.");
    return l;
  };
  const lmsOut = (l: Awaited<ReturnType<typeof import("../lti").listLtiLinks>>[number]) => ({
    id: l.id,
    title: l.title,
    status: l.off ? "off" : "live",
    version: l.version,
    published_at: l.publishedAt,
    launches: l.launches,
    last_launch_at: l.lastLaunchAt,
    results: l.stats ? { learners: l.stats.sessions, finished: l.stats.completed + l.stats.passed + l.stats.failed, passed: l.stats.passed, failed: l.stats.failed, average_score: l.stats.avgScore } : null,
  });
  const lmsConnections = async () => (await import("../lti")).listPlatforms().then((ps) => ps.map((p) => ({ name: p.name, issuer: p.issuer, launches: p.launches, last_launch_at: p.lastLaunchAt })));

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
      const { listLtiLinks } = await import("../lti");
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
      inputSchema: { course_id: z.string(), title: z.string().max(120).optional() },
    },
    async ({ course_id, title }: { course_id: string; title?: string }) => {
      await assertCourse(course_id, "edit");
      const { createLtiLink, listLtiLinks } = await import("../lti");
      const live = (await listLtiLinks(course_id)).find((l) => !l.off);
      if (live) return ok(lmsOut(live), "This course is already offered to LMSs. Call publish_lms_link to send them your latest changes.");
      const l = await createLtiLink(user, course_id, title);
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
      inputSchema: { course_id: z.string(), link_id: z.string(), limit: z.number().int().min(1).max(1000).default(200) },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, link_id, limit }: { course_id: string; link_id: string; limit: number }) => {
      await assertCourse(course_id);
      await lmsOf(course_id, link_id);
      const { shareResults } = await import("../share-links");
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
        learner_rows: r.rows.slice(0, limit).map((x) => ({ name: x.name, ...(r.showsEmails && { email: x.email }), status: x.status, progress: x.progress, score: x.score, version: x.version, started_at: x.startedAt, last_active_at: x.lastActiveAt })),
        truncated: r.rows.length > limit,
      });
    },
  );

  tool(
    "publish_lms_link",
    { title: "Publish LMS link update", description: "Publish the course as it is now to an LMS link: learners in every connected LMS get it at their next launch, keeping their progress. Validate the course first.", inputSchema: { course_id: z.string(), link_id: z.string() } },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      if ((await lmsOf(course_id, link_id)).off) throw new Error("That LMS link is turned off. Offer the course again with offer_course_to_lms.");
      const { publishLivePackage } = await import("../live-packages");
      const r = await publishLivePackage(user, link_id);
      return ok({ version: r.version }, `Published version ${r.version}.`);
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
      const { revokeLivePackage } = await import("../live-packages");
      await revokeLivePackage(user, link_id);
      return ok({ link_id, turned_off: true });
    },
  );

  tool(
    "get_survey_results",
    {
      title: "Get survey results",
      description: "Anonymous responses to the course's Survey blocks, collected through live packages: per question, a tally (scale points, faces or options), the average for scale and sentiment, and written answers.",
      inputSchema: { course_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { surveyResults } = await import("../surveys");
      const r = await surveyResults(course_id);
      return ok(r, r.length ? undefined : "No survey responses yet. Responses arrive through live packages, share links and LMS links once learners submit a Survey block.");
    },
  );

  tool(
    "get_question_results",
    {
      title: "Get question results",
      description:
        "How learners did on each knowledge check and quiz question (Rise's question analytics), from the course's share links, live packages and LMS links, anonymous. Per question: learners, answers, the share right on the first try and eventually, the most-picked wrong answer, and how many were certain but wrong. Sorted most-missed first. Use it to recommend improvements: a low first-try rate with one dominant wrong answer usually means the content or the question is misleading. link_id narrows it to one share link or package (ids from list_live_packages / list_share_links).",
      inputSchema: { course_id: z.string(), link_id: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, link_id }: { course_id: string; link_id?: string }) => {
      await assertCourse(course_id);
      const { questionResults } = await import("../question-results");
      const r = await questionResults(course_id, link_id);
      const pct = (n: number) => Math.round(n * 100);
      const questions = r.questions.map((q) => ({ ...q, firstTry: pct(q.firstTry), eventually: pct(q.eventually), ...(q.topWrong && { topWrong: { ...q.topWrong, ofWrong: pct(q.topWrong.ofWrong) } }) }));
      return ok({ ...r, questions, note: "firstTry, eventually and topWrong.ofWrong are percentages." }, r.questions.length ? undefined : "No answers yet. They arrive through share links, live packages and LMS links once learners answer knowledge checks or quiz questions.");
    },
  );

  /* -------------------------------------------------------------- reviews */

  tool(
    "create_review_link",
    { title: "Create review link", description: "Share a snapshot of the course with reviewers (no account needed). They pin comments to blocks; read them with list_review_comments.", inputSchema: { course_id: z.string(), title: z.string().optional(), password: z.string().optional(), expires_days: z.number().int().min(1).max(365).optional() } },
    async ({ course_id, title, password, expires_days }: { course_id: string; title?: string; password?: string; expires_days?: number }) => {
      await assertCourse(course_id, "edit");
      const { createReviewLink } = await import("../reviews");
      const r = await createReviewLink(user, course_id, { title, password, expiresDays: expires_days });
      return ok({ url: r.url, id: r.id, version: 1 }, "Send this link to reviewers. If you change the course, the link keeps showing this version until you publish the changes to it (update_review_link, or Share → Publish latest changes in the editor).");
    },
  );

  tool(
    "list_review_comments",
    { title: "List review comments", description: "Comment threads on a course (from review links and the team), with the block each is pinned to. Use them to revise the course, then resolve_comment. format 'csv' returns every comment and reply as CSV text instead (Rise's Export comments), e.g. to hand to someone as a spreadsheet.", inputSchema: { course_id: z.string(), status: z.enum(["OPEN", "RESOLVED", "ALL"]).default("OPEN"), format: z.enum(["json", "csv"]).default("json") }, annotations: { readOnlyHint: true } },
    async ({ course_id, status, format }: { course_id: string; status: "OPEN" | "RESOLVED" | "ALL"; format?: "json" | "csv" }) => {
      await assertCourse(course_id);
      const { listComments, commentsCsv } = await import("../reviews");
      if (format === "csv") return { content: [{ type: "text" as const, text: await commentsCsv(course_id, await live(course_id, (doc) => readCourse(doc)), status === "ALL" ? undefined : status) }] };
      const list = await listComments({ courseId: course_id, ...(status !== "ALL" && { status }) });
      return ok(list.map((c) => ({ id: c.id, status: c.status, block_id: c.blockId, lesson_id: c.lessonId, on: c.context, author: c.authorName, from_team: c.fromStudio, version: c.version, body: c.body, replies: c.replies.map((r) => ({ author: r.authorName, body: r.body })), via: c.link })));
    },
  );

  tool(
    "list_review_links",
    { title: "List review links", description: "The course's review links: title, URL, the version reviewers see, password or not, expiry, whether turned off, whether reviewers can comment, and how many comments each has.", inputSchema: { course_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id }: { course_id: string }) => {
      await assertCourse(course_id);
      const { listReviewLinks } = await import("../reviews");
      return ok((await listReviewLinks(course_id)).map((l) => ({ id: l.id, title: l.title, url: l.revoked ? null : l.url, has_password: l.hasPassword, expires_at: l.expiresAt, turned_off: l.revoked, comments_off: l.commentsOff, version: l.version, updated_at: l.updatedAt, comments: l.comments })));
    },
  );

  tool(
    "update_review_link",
    { title: "Publish changes to a review link", description: "Publish the course as it is now to a review link as a new version (Review 360's versions). Reviewers see the new version straight away; earlier versions stay readable, and each comment records the version it was made on. Use it after revising the course from review comments.", inputSchema: { course_id: z.string(), link_id: z.string() } },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks, refreshReviewLink } = await import("../reviews");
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
      const { listSources } = await import("../source-content");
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
      const { readSource } = await import("../source-content");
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
      const { addSourceText } = await import("../source-content");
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
      const { listReviewLinks } = await import("../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id && !l.revoked)) throw new Error("That review link doesn't belong to this course, or it's turned off. Use list_review_links.");
      const { requestReview } = await import("../review-requests");
      const r = await requestReview(user, link_id, { emails, message, due: due_date });
      return ok({ email_configured: r.emailConfigured, invites: r.invites.map((i) => ({ email: i.email, url: i.url, emailed: i.emailed, ...(i.error && { error: i.error }) })) });
    },
  );

  tool(
    "list_review_requests",
    { title: "List review requests", description: "The people asked to review a link: status (invited, opened = reviewing, done, overdue), due date, how many comments each has left, and their invite link.", inputSchema: { course_id: z.string(), link_id: z.string() }, annotations: { readOnlyHint: true } },
    async ({ course_id, link_id }: { course_id: string; link_id: string }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks } = await import("../reviews");
      if (!(await listReviewLinks(course_id)).some((l) => l.id === link_id)) throw new Error("That review link doesn't belong to this course. Use list_review_links.");
      const { listReviewRequests } = await import("../review-requests");
      return ok((await listReviewRequests(link_id)).map((r) => ({ id: r.id, email: r.email, status: r.status, due_at: r.dueAt, emailed: !!r.emailedAt, opened_at: r.openedAt, done_at: r.doneAt, comments: r.comments, url: r.url })));
    },
  );

  tool(
    "set_review_comments",
    { title: "Turn review comments on or off", description: "Let reviewers on a review link add comments, or stop them (Rise's Disable comments). With comments off they can still open the link and read the existing conversation.", inputSchema: { course_id: z.string(), link_id: z.string(), on: z.boolean() } },
    async ({ course_id, link_id, on }: { course_id: string; link_id: string; on: boolean }) => {
      await assertCourse(course_id, "edit");
      const { listReviewLinks, setReviewComments } = await import("../reviews");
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
      const { listReviewLinks, revokeReviewLink } = await import("../reviews");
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
      const { addComment } = await import("../reviews");
      const c = await addComment({ courseId: course_id, lessonId, blockId: block_id, parentId: reply_to, body, author: { name: `${agent} (AI) for ${user.name}`, userId: user.id }, snapshot: block_id ? course : undefined });
      return ok({ comment_id: c });
    },
  );

  tool(
    "resolve_comment",
    { title: "Resolve comment", description: "Mark a comment thread resolved (or reopen it), optionally replying first to say what changed.", inputSchema: { course_id: z.string(), comment_id: z.string(), reply: z.string().optional(), reopen: z.boolean().optional() } },
    async ({ course_id, comment_id, reply, reopen }: { course_id: string; comment_id: string; reply?: string; reopen?: boolean }) => {
      await assertCourse(course_id, "edit");
      const { addComment, setCommentStatus } = await import("../reviews");
      if (reply) await addComment({ courseId: course_id, parentId: comment_id, body: reply, author: { name: `${agent} (AI) for ${user.name}`, userId: user.id } });
      await setCommentStatus(user, comment_id, reopen ? "OPEN" : "RESOLVED");
      return ok({ comment_id, status: reopen ? "OPEN" : "RESOLVED" });
    },
  );

  /* --------------------------------------------------------- file review */

  const fileReviews = () => import("../file-reviews");
  const frOut = (f: Awaited<ReturnType<Awaited<ReturnType<typeof fileReviews>>["getFileReview"]>>) =>
    f && { file_review_id: f.id, title: f.title, kind: f.kind, url: f.url, shared_by: f.owner.name, version: f.version, has_password: f.hasPassword, expires_at: f.expiresAt, turned_off: f.revoked, comments_off: f.commentsOff, versions: f.versions.map((v) => ({ number: v.number, name: v.name, bytes: v.bytes, uploaded_at: v.createdAt })), studio_url: `${PUBLIC_URL}/review/files/${f.id}` };
  const withUpload = async <T,>(url: string, fn: (up: import("../file-reviews").Upload) => Promise<T>) => {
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
        "Share a video (MP4, WebM), a PDF or an image (PNG, JPEG, WebP, GIF, up to 20 MB) for review on its own, outside a course (Review 360's file review), from a public https URL (up to 95 MB this way; bigger videos, up to 1 GB, can be uploaded in the studio). Returns the review link to send to reviewers: they open it without an account and comment at a moment in the video, or pinned to a spot on a PDF page or the image. The org's review-link rules apply (password required, longest expiry).",
      inputSchema: { url: z.string().url(), title: z.string().max(120).optional(), password: z.string().optional(), expires_days: z.number().int().min(1).max(365).optional() },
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
      inputSchema: { file_review_id: z.string(), title: z.string().max(120).optional(), password: z.string().nullable().optional(), expires_days: z.number().int().min(1).max(365).nullable().optional(), comments_off: z.boolean().optional(), turned_off: z.boolean().optional(), delete: z.boolean().optional() },
    },
    async (a: { file_review_id: string; title?: string; password?: string | null; expires_days?: number | null; comments_off?: boolean; turned_off?: boolean; delete?: boolean }) => {
      const { deleteFileReview, updateFileReview, getFileReview } = await fileReviews();
      if (a.delete) return (await deleteFileReview(user, a.file_review_id), ok({ file_review_id: a.file_review_id, deleted: true }));
      await updateFileReview(user, a.file_review_id, { title: a.title, password: a.password, expiresDays: a.expires_days, commentsOff: a.comments_off, on: a.turned_off === undefined ? undefined : !a.turned_off });
      return ok(frOut(await getFileReview(user, a.file_review_id)));
    },
  );

  /* -------------------------------------------------------------- prompts */

  server.registerPrompt(
    "build-course",
    {
      title: "Build a course",
      description: "Turn a topic or source material into a polished, interactive Carmia course.",
      argsSchema: { topic: z.string().describe("What the course teaches"), audience: z.string().optional().describe("Who it's for"), source: z.string().optional().describe("Source material to base it on (text)") },
    },
    ({ topic, audience, source }) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `Build a Carmia course about: ${topic}${audience ? `\nAudience: ${audience}` : ""}\n\nFirst call get_design_guidance and list_block_types. Plan 3–5 lessons with clear outcomes, then create the course with create_course (complete lessons and blocks in one call), using a variety of blocks, knowledge checks after key ideas, and free images via search_images/add_image with meaningful alt text. Then run validate_course and fix every error, check two lessons with render_preview, and finish by sharing the editor link.${source ? `\n\nSource material:\n${source}` : ""}`,
          },
        },
      ],
    }),
  );

  return server;
}
