import { readCourse } from "@carmia/collab";
import { PRESETS } from "@carmia/design";
import { BLOCK_CATALOG, BLOCK_SCHEMAS, Course, mergeSettings, QuizSettings, withBlockDefaults, type BlockType, type CourseInput } from "@carmia/schema";
import { z } from "zod";
import { defaultKit, getKit, withFontFiles } from "../../brand-kits";
import { createCourse } from "../../courses";
import { prisma } from "../../db";
import { assertCanAddTo } from "../../library-ops";
import { DESIGN_GUIDANCE } from "../guidance";
import { IGNORED_NOTE, saidIgnored, unknownPaths } from "../given";
import { compactSchema } from "../schema-text";
import { BLOCK_TYPES, LessonArg, type LessonArgs, OffsetArg, ThemeArg, type ToolContext, editorUrl, fail, missingFonts, ok, okList, outline, page, prepBlock, readBlocks, uid, withIds } from "../shared";

export function registerCourseTools({ user, tool, live }: ToolContext) {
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
      return ok({ type, variants: BLOCK_CATALOG[type].variants, ...compactSchema({ content_schema: BLOCK_SCHEMAS[type].shape.content }), example: starterBlock(type) });
    },
  );

  tool(
    "list_themes",
    { title: "List themes", description: "Starter themes (presets). Any preset can be customized with brand colors and fonts via set_theme.", annotations: { readOnlyHint: true } },
    async () => ok(Object.values(PRESETS).map((p) => ({ id: p.id, name: p.name, description: p.description, mode: p.mode, primary: p.primary, motion: p.motion }))),
  );

  /* -------------------------------------------------------------- courses */

  tool(
    "list_courses",
    {
      title: "List courses",
      description:
        "Find courses: the ones the person can open, most recently edited first. query searches titles, descriptions and lesson titles; the filters narrow it. Each comes with its id, format, your access, folder, whether it's in review or live, and how many comments are open. view 'deleted' lists what restore_course can bring back; 'organization' (owners only) also lists other people's private courses.",
      inputSchema: {
        query: z.string().max(200).optional(),
        view: z.enum(["all", "mine", "shared", "shortcuts", "deleted", "organization"]).default("all").describe("mine: owned by the person; shared: others' courses shared with them; shortcuts: their starred ones"),
        folder_id: z.string().optional().describe("Only courses directly in this folder (list_folders)"),
        status: z.enum(["draft", "review", "live", "translation"]).optional().describe("review: has a working review link; live: has a share link, live package or LMS link; draft: neither"),
        format: z.enum(["course", "microlearning", "deck"]).optional(),
        sort: z.enum(["updated", "created", "title"]).default("updated"),
        limit: z.number().int().min(1).max(200).default(100),
        offset: OffsetArg,
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { query?: string; view: "all" | "mine" | "shared" | "shortcuts" | "deleted" | "organization"; folder_id?: string; status?: "draft" | "review" | "live" | "translation"; format?: "course" | "microlearning" | "deck"; sort: "updated" | "created" | "title"; limit: number; offset: number }) => {
      if (a.view === "organization") {
        if (user.role !== "OWNER") return fail("Only an organization owner can list everyone's courses.");
        if (a.status || a.format || a.folder_id) return fail("view 'organization' takes only query, limit and offset. Use another view with the other filters.");
        const words = (a.query ?? "").split(/\s+/).filter(Boolean);
        const rows = await prisma.course.findMany({ where: { deletedAt: null, AND: words.map((w) => ({ title: { contains: w, mode: "insensitive" as const } })) }, orderBy: a.sort === "title" ? { title: "asc" } : a.sort === "created" ? { createdAt: "desc" } : { updatedAt: "desc" }, select: { id: true, title: true, visibility: true, folderId: true, updatedAt: true, owner: { select: { name: true } } } });
        const p = page(rows, a.offset, a.limit);
        return okList(p.items.map((r) => ({ id: r.id, title: r.title, owner: r.owner.name, access: "manage", visibility: r.visibility === "ORG" ? "everyone" : "private", folder_id: r.folderId, updated_at: r.updatedAt.toISOString(), editor_url: editorUrl(r.id) })), p.note);
      }
      const { listLibrary } = await import("../../course-library");
      const lib = await listLibrary(user, { view: a.view === "mine" ? "all" : a.view, ...(a.view === "mine" && { owner: "me" }), q: a.query, folder: a.folder_id, status: a.status, type: a.format, sort: a.sort });
      if (a.folder_id && !lib.folder) return fail(`No folder with id ${a.folder_id} that you can see. Use list_folders.`);
      const p = page(lib.courses, a.offset, a.limit);
      return okList(
        p.items.map((c) => ({
          id: c.id,
          title: c.title,
          ...(c.micro && { format: "microlearning" }),
          ...(c.deck && { format: "deck" }),
          lessons: c.lessons,
          owner: c.owner.name,
          access: c.level,
          visibility: c.visibility === "ORG" ? "everyone" : "private",
          folder_id: c.folderId,
          ...(c.locale && c.locale !== "en" && { locale: c.locale }),
          ...(c.translation && { translation: true }),
          ...(c.inReview && { in_review: true }),
          ...(c.live && { live: true }),
          ...(c.openComments && { open_comments: c.openComments }),
          updated_at: c.updatedAt.toISOString(),
          ...(c.deletedAt ? { deleted_at: c.deletedAt.toISOString() } : { editor_url: editorUrl(c.id) }),
        })),
        p.note,
      );
    },
  );

  tool(
    "get_course",
    {
      title: "Get course",
      description:
        "Read a course, or part of it. detail 'outline' (default): lessons, block ids and a line about each, and question banks. detail 'full': the whole document with every block's content, which is long: to read or edit something in particular, pass block_ids, lesson_id or bank_id instead, which return just those in full (a quiz lesson with its settings and questions).",
      inputSchema: {
        course_id: z.string(),
        detail: z.enum(["outline", "full"]).default("outline"),
        lesson_id: z.string().optional().describe("Only this lesson, in full"),
        block_ids: z.array(z.string()).min(1).max(50).optional().describe("Only these blocks, in full"),
        bank_id: z.string().optional().describe("Only this question bank, in full"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, detail, lesson_id, block_ids, bank_id }: { course_id: string; detail: "outline" | "full"; lesson_id?: string; block_ids?: string[]; bank_id?: string }) => {
      const course = await live(course_id, (doc) => readCourse(doc));
      if (!lesson_id && !block_ids && !bank_id) return ok(detail === "full" ? { ...course, editor_url: editorUrl(course.id) } : outline(course));
      const lesson = lesson_id ? course.lessons.find((l) => l.id === lesson_id) : undefined;
      if (lesson_id && !lesson) return fail(`No lesson ${lesson_id} in this course. Its lessons: ${course.lessons.map((l) => `${l.id} (${l.title})`).join(", ")}.`);
      const bank = bank_id ? course.banks.find((b) => b.id === bank_id) : undefined;
      if (bank_id && !bank) return fail(`No question bank ${bank_id} in this course.${course.banks.length ? ` Its banks: ${course.banks.map((b) => `${b.id} (${b.title})`).join(", ")}.` : ""}`);
      const at = new Map(course.lessons.flatMap((l) => l.blocks.map((b, i) => [b.id, { lesson_id: l.id, position: i, block: b }] as const)));
      const missing = (block_ids ?? []).filter((id) => !at.has(id));
      if (missing.length) return fail(`No block ${missing.join(", ")} in this course. The outline (get_course with only course_id) lists block ids.`);
      return ok({ course_id, title: course.title, ...(lesson && { lesson }), ...(block_ids && { blocks: block_ids.map((id) => ({ lesson_id: at.get(id)!.lesson_id, position: at.get(id)!.position, ...at.get(id)!.block })) }), ...(bank && { bank }) });
    },
  );

  tool(
    "create_course",
    {
      title: "Create course",
      description: "Create a course, optionally complete with lessons and blocks in one call. Blocks are validated; errors name the exact field. Returns the outline and an editor link the user can open.",
      inputSchema: {
        title: z.string().min(1),
        folder_id: z.string().optional().describe("Put it in this folder (list_folders); default: My courses"),
        description: z.string().optional().describe("Restricted HTML shown on the cover"),
        format: z.enum(["course", "microlearning", "deck"]).default("course").describe("course (lessons, cover, menu); microlearning (one focused page); deck (a Training Deck: one 16:9 slide per block, lessons are sections, put the talk track in each block's notes)"),
        brand_kit_id: z.string().optional().describe("Brand the course with this kit (see list_brand_kits). Without theme or brand_kit_id, the organization's default kit is used if there is one"),
        theme: ThemeArg.optional(),
        cover: z.record(z.string(), z.unknown()).optional().describe("{ layout: split|full-bleed|minimal|card, image?: Media, eyebrow?, estimatedMinutes? }"),
        lessons: z.array(LessonArg).min(1).default([{ title: "Introduction", type: "lesson", blocks: [] }]),
        banks: z.array(z.object({ id: z.string().optional().describe("Your own id, to reference in quiz draws"), title: z.string(), questions: z.array(z.record(z.string(), z.unknown())).default([]) })).optional().describe("Question banks that quizzes can draw from (give each an id to reference it in quiz draws)"),
      },
    },
    async (a: { title: string; folder_id?: string; description?: string; format: "course" | "microlearning" | "deck"; brand_kit_id?: string; theme?: CourseInput["theme"]; cover?: Record<string, unknown>; lessons: LessonArgs[]; banks?: Record<string, unknown>[] }) => {
      if (user.role === "VIEWER") return fail("Your role is Viewer: you can't create courses.");
      if (a.folder_id) await assertCanAddTo(user, a.folder_id);
      const ignored = a.lessons.flatMap((l, i) => readBlocks(l.blocks as Record<string, unknown>[], `lessons.${i}.blocks`).ignored);
      const kit = a.brand_kit_id ? await getKit(a.brand_kit_id) : a.theme ? null : await defaultKit();
      if (a.brand_kit_id && !kit) return fail(`No brand kit with id ${a.brand_kit_id}. Use list_brand_kits.`);
      // The format's preset, then the brand kit; then what the assistant asked for wins.
      const { startingCourse } = await import("../../format-presets");
      const base = await startingCourse({ title: a.title, ...(a.format !== "course" && { format: a.format }), theme: { preset: "meridian" }, lessons: [] } as Omit<CourseInput, "id">, { kit });
      const missing: string[] = [];
      const theme = !kit && a.theme ? mergeSettings(base.theme, await withFontFiles(a.theme, undefined, user.id, missing)) : base.theme;
      const cover = a.cover ? mergeSettings(base.cover ?? {}, a.cover) : base.cover;
      const input = {
        ...base,
        description: a.description,
        theme,
        ...(cover && { cover }),
        lessons: a.lessons.map((l) => ({ id: uid(), type: l.type, title: l.title, ...(l.section && { section: l.section }), description: l.description, blocks: l.blocks.map((b) => ({ ...withBlockDefaults(prepBlock(b) as unknown as { type: string; variant?: string; style?: Record<string, unknown> }, base.blockDefaults, "fill"), id: uid() })), ...(l.type === "quiz" && { quiz: withIds(l.quiz ?? {}) }) })),
        banks: withIds(a.banks ?? []),
      } as Omit<CourseInput, "id">;
      ignored.push(...input.lessons.flatMap((l, i) => (l.quiz ? unknownPaths(l.quiz, QuizSettings.safeParse(l.quiz).data, `lessons.${i}.quiz`) : [])), ...unknownPaths(a.cover, Course.shape.cover.safeParse(cover).data, "cover"));
      const id = await createCourse(user.id, input, { folderId: a.folder_id });
      const course = await live(id, (doc) => readCourse(doc));
      return ok({ ...outline(course), ...saidIgnored(ignored) }, `${ignored.length ? `${IGNORED_NOTE}\n\n` : ""}Created "${course.title}"${kit ? ` in the ${kit.name} brand` : ""}. Open it in the editor: ${editorUrl(id)}${missing.length ? `\n\n${missingFonts(missing)}` : ""}${kit?.kit.guidance.voice ? `\n\nWrite in the brand voice: ${kit.kit.guidance.voice.slice(0, 600)}` : ""}`);
    },
  );

}
