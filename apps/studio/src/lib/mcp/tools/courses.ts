import { readCourse } from "@carmia/collab";
import { PRESETS } from "@carmia/design";
import { BLOCK_CATALOG, BLOCK_SCHEMAS, mergeSettings, withBlockDefaults, type BlockType, type CourseInput } from "@carmia/schema";
import { z } from "zod";
import { defaultKit, getKit } from "../../brand-kits";
import { createCourse } from "../../courses";
import { prisma } from "../../db";
import { accessibleCourses } from "../../access";
import { DESIGN_GUIDANCE } from "../guidance";
import { BLOCK_TYPES, LessonArg, type LessonArgs, ThemeArg, type ToolContext, editorUrl, fail, ok, outline, prepBlock, uid, withIds } from "../shared";

export function registerCourseTools({ user, tool, live, assertCourse }: ToolContext) {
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
      const { startingCourse } = await import("../../format-presets");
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

}
