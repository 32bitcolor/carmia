import { replaceInCourse, addBlock, addLesson, deleteBlock, findBlock, findLesson, deleteLesson, duplicateBlock, moveBlock, moveLesson, readCourse, setBlockField, updateBlock, updateLesson, copyBlocks, deleteBlocks, duplicateBlocks, duplicateLesson, moveBlocks, styleBlocks, blocksToClipboard, pasteBlocks } from "@carmia/collab";
import { deleteTemplate, listTemplates, saveTemplate, templateBlocks, templateWithBlocks } from "../../block-templates";
import { BLOCK_SCHEMAS, Block, Lesson, analyzeCanvas, elementName, readingOrderInfo, stackedPhoneLayout } from "@carmia/schema";
import { z } from "zod";
import { readLiveCourse } from "../../live-docs";
import { BlockArg, LessonArg, type LessonArgs, type ToolContext, defined, ok, readBlocks, withIds } from "../shared";
import { textToParagraphs } from "../../escape";
import { IGNORED_NOTE, fitPatch, saidIgnored } from "../given";

export function registerContentTools({ user, tool, live, assertCourse }: ToolContext) {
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
      // Every block is checked first, so a bad one doesn't leave a half-built lesson.
      const { blocks, ignored } = readBlocks(lesson.blocks);
      const id = await live(course_id, (doc) => {
        const lid = addLesson(doc, { title: lesson.title, section: lesson.section, description: lesson.description, type: lesson.type, quiz: lesson.type === "quiz" ? withIds(lesson.quiz ?? {}) : undefined }, position);
        for (const b of blocks) addBlock(doc, lid, b as never, undefined, "fill");
        return lid;
      }, true);
      return ok({ lesson_id: id, ...saidIgnored(ignored) }, ignored.length ? IGNORED_NOTE : undefined);
    },
  );

  tool(
    "update_lesson",
    { title: "Update lesson", description: "Rename a lesson, change its description or header ({ style: plain|band|image, image?: Media }), or start a section at it (section: a heading shown above it in the menu; \"\" removes it). author_id credits one person in this lesson's header instead of all the course's authors: \"main\" for course.author, an id from course.authors, or \"\" for everyone.", inputSchema: { course_id: z.string(), lesson_id: z.string(), title: z.string().optional(), section: z.string().max(120).optional(), description: z.string().optional(), header: z.record(z.string(), z.unknown()).optional(), author_id: z.string().optional() } },
    async ({ course_id, lesson_id, section, author_id, ...patch }: { course_id: string; lesson_id: string; title?: string; section?: string; description?: string; header?: Record<string, unknown>; author_id?: string }) => {
      let ignored: string[] = [];
      await live(
        course_id,
        (doc) => {
          if (author_id) {
            const c = doc.getMap("course").toJSON() as { author?: unknown; authors?: { id: string }[] };
            const ok = author_id === "main" ? !!c.author : (c.authors ?? []).some((a) => a.id === author_id);
            if (!ok) throw new Error(`No author "${author_id}" in this course: use "main" or an id from course.authors (update_course authors adds people).`);
          }
          const fit = fitPatch(Lesson, findLesson(doc, lesson_id).toJSON(), defined(patch));
          ignored = fit.ignored;
          updateLesson(doc, lesson_id, { ...fit.patch, ...(section !== undefined && { section: section.trim() || null }), ...(author_id !== undefined && { authorId: author_id || null }) } as never);
        },
        true,
      );
      return ok({ updated: lesson_id, ...saidIgnored(ignored) });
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
      description: "Insert one or more blocks into a lesson at a 0-based position (default: end). All blocks are validated before any is inserted. Ids (for blocks and list items) are generated for you. Rich text fields use a small HTML subset (get_block_schema explains it).",
      inputSchema: { course_id: z.string(), lesson_id: z.string(), blocks: z.array(BlockArg).min(1), position: z.number().int().min(0).optional() },
    },
    async ({ course_id, lesson_id, blocks: raw, position }: { course_id: string; lesson_id: string; blocks: Record<string, unknown>[]; position?: number }) => {
      const { blocks, ignored } = readBlocks(raw);
      const ids = await live(course_id, (doc) => blocks.map((b, i) => addBlock(doc, lesson_id, b as never, position === undefined ? undefined : position + i, "fill")), true);
      return ok({ block_ids: ids, ...saidIgnored(ignored) }, ignored.length ? IGNORED_NOTE : undefined);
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
      const { listSnapshots } = await import("../../snapshots");
      return ok((await listSnapshots(user, course_id)).map((x) => ({ id: x.id, name: x.name, automatic: x.auto, lessons: x.lessons, blocks: x.blocks, created_at: x.createdAt, created_by: x.createdBy })));
    },
  );

  tool(
    "save_snapshot",
    { title: "Save snapshot", description: "Save the course as it is now under a name, to come back to later (good before a big rewrite).", inputSchema: { course_id: z.string(), name: z.string().min(1).max(120) } },
    async ({ course_id, name }: { course_id: string; name: string }) => {
      const { createSnapshot } = await import("../../snapshots");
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
      const { listSnapshots, restoreSnapshot } = await import("../../snapshots");
      if (!(await listSnapshots(user, course_id)).some((x) => x.id === snapshot_id)) throw new Error("That snapshot doesn't belong to this course. Use list_snapshots.");
      await restoreSnapshot(user, snapshot_id);
      return ok({ restored: snapshot_id }, "Restored. The previous version was saved as an automatic snapshot.");
    },
  );

  tool(
    "delete_snapshot",
    { title: "Delete snapshot", description: "Delete one snapshot from the course's version history. Confirm with the user first.", inputSchema: { course_id: z.string(), snapshot_id: z.string() }, annotations: { destructiveHint: true } },
    async ({ course_id, snapshot_id }: { course_id: string; snapshot_id: string }) => {
      const { deleteSnapshot, listSnapshots } = await import("../../snapshots");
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
        "Change a block's variant, style, content, narration or notes (a Training Deck's speaker notes, plain text; null removes them). Objects are merged; arrays (e.g. items) are replaced whole: to change one item, use edit_content. narration is the block's audio: { src, transcript (rich text, strongly recommended), position: top|bottom } (null removes it; narrate_block creates one with an AI voice). To change a block's type, add a new block and delete the old one.",
      inputSchema: { course_id: z.string(), block_id: z.string(), variant: z.string().optional(), style: z.record(z.string(), z.unknown()).optional(), content: z.record(z.string(), z.unknown()).optional(), narration: z.union([z.record(z.string(), z.unknown()), z.null()]).optional(), notes: z.union([z.string().max(5000), z.null()]).optional() },
    },
    async ({ course_id, block_id, ...patch }: { course_id: string; block_id: string; variant?: string; style?: Record<string, unknown>; content?: Record<string, unknown>; narration?: Record<string, unknown> | null; notes?: string | null }) => {
      // Only send keys that were provided: an undefined value would mean "remove" to the merge.
      const clean = defined({ ...patch, content: patch.content && withIds(patch.content) });
      if (!Object.keys(clean).length) throw new Error("Nothing to change: give variant, style, content, narration or notes.");
      const ignored = await live(
        course_id,
        (doc) => {
          const fit = fitPatch(Block, findBlock(doc, block_id).block.toJSON(), clean);
          updateBlock(doc, block_id, fit.patch);
          return fit.ignored;
        },
        true,
      );
      return ok({ updated: block_id, ...saidIgnored(ignored) }, ignored.length ? IGNORED_NOTE : undefined);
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
      const { ttsConfig, synthesize } = await import("../../tts");
      const cfg = ttsConfig();
      if (!cfg.enabled) throw new Error("No text-to-speech service is connected to this Carmia server, so AI narration isn't available. Upload or record narration in the editor instead.");
      if (voice && !cfg.voices.includes(voice)) throw new Error(`Unknown voice "${voice}". Voices: ${cfg.voices.join(", ")}.`);
      const { blockScript } = await import("../../narration-script");
      const script = text?.trim() || (await live(course_id, (doc) => blockScript(findBlock(doc, block_id).block.toJSON().content)));
      if (!script) throw new Error("The block has no text to read; pass text.");
      const audio = await synthesize(user.id, script, voice ?? cfg.voices[0]!);
      const transcript = textToParagraphs(script);
      await live(course_id, (doc) => updateBlock(doc, block_id, { narration: { src: audio.src, transcript, position: position ?? "bottom", source: "ai", voice: audio.voice } }), true);
      return ok({ narrated: block_id, voice: audio.voice, characters: script.length });
    },
  );

  tool(
    "update_canvas",
    {
      title: "Update a custom canvas",
      description:
        "Edit a 'canvas' block piece by piece instead of resending it whole. Operations run in this order: settings, variables, remove, add, update, then device layouts. Elements and triggers you add keep the ids you give them (give elements ids so triggers can point at them). update_* entries are { id, ...fields } and merge shallowly (a nested object such as frame, states, entrance or devices is replaced whole). Device layouts: a canvas can have a tablet layout (screens 560-1024 px) and a phone layout (under 560 px) where each element has its own frame (devices.tablet.frame / devices.phone.frame, in % of that layout's canvas) or is hidden (devices.phone.hide). Use phone_layout: 'auto' to start one as a single stacked column, then adjust frames with update_elements. Reading order (what screen readers read and Tab reaches, in order; layers and positions don't change): reading_order takes element ids in the order they should be read (applied after add and remove, so new ids work; elements you leave out are read after them), or 'visual' to go back to top to bottom, left to right. Removed elements leave the order by themselves. Returns the canvas's reading order (custom or visual, decorative elements left out, 'new' marks elements a custom order doesn't list yet) and its problems (broken references, missing labels, elements nothing shows, elements off a layout's canvas, new elements missing from a custom reading order). Call it with only course_id and block_id to read the reading order without changing anything.",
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
        reading_order: z
          .union([z.array(z.string()).max(40), z.literal("visual")])
          .optional()
          .describe("Element ids in screen-reader and Tab order (a custom reading order), or 'visual' for top to bottom, left to right. Decorative elements needn't be listed"),
      },
    },
    async (args: {
      course_id: string; block_id: string; settings?: Record<string, unknown>; variables?: Record<string, unknown>[];
      add_elements?: Record<string, unknown>[]; update_elements?: Record<string, unknown>[]; remove_elements?: string[];
      add_triggers?: Record<string, unknown>[]; update_triggers?: Record<string, unknown>[]; remove_triggers?: string[];
      tablet_layout?: { aspect: string } | "remove"; phone_layout?: "auto" | { aspect: string } | "remove"; reading_order?: string[] | "visual";
    }) => {
      // Called with nothing to change, it only reads (the reading order and the problems).
      const changes = Object.entries(args).some(([k, v]) => k !== "course_id" && k !== "block_id" && v !== undefined);
      const { problems, order } = await live(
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
          // Reading order: removed elements leave it; a new one replaces it (after adds, so new ids can be placed).
          const known = new Set(c.elements.map((e) => e.id as string));
          if (args.reading_order === "visual") delete c.focusOrder;
          else if (args.reading_order) {
            const unknown = args.reading_order.filter((id) => !known.has(id));
            if (unknown.length) throw new Error(`reading_order lists ids that aren't on this canvas: ${unknown.join(", ")}.`);
            c.focusOrder = [...new Set(args.reading_order)];
          } else if (Array.isArray(c.focusOrder)) c.focusOrder = (c.focusOrder as string[]).filter((id) => known.has(id));
          if (Array.isArray(c.focusOrder) && !c.focusOrder.length) delete c.focusOrder;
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
          if (changes) setBlockField(doc, args.block_id, ["content"], c);
          const after = readCourse(doc).lessons.flatMap((l) => l.blocks).find((b) => b.id === args.block_id);
          if (after?.type !== "canvas") return { problems: [], order: undefined };
          const info = readingOrderInfo(after.content);
          return {
            problems: analyzeCanvas(after.content),
            order: { mode: info.custom ? "custom" : "visual", elements: info.items.map((x) => ({ id: x.element.id, name: elementName(x.element, x.layer), ...(x.fresh && { new: true }) })) },
          };
        },
        changes,
      );
      const said = changes ? "Saved." : "Nothing changed.";
      return ok({ ...(changes ? { updated: args.block_id } : { block_id: args.block_id }), reading_order: order, problems }, problems.length ? `${said} Fix these problems next:` : `${said} No problems found.`);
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
    { title: "Delete block", description: "Delete a block and everything in it. Several at once: manage_blocks.", inputSchema: { course_id: z.string(), block_id: z.string() }, annotations: { destructiveHint: true } },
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
        "Act on several blocks at once, always in course order (the editor's Manage blocks): duplicate (copies go after the last one), delete, move (to the end of lesson_id), copy (to the end of lesson_id, fresh ids) or style (the same style fields on each, e.g. { surface: \"subtle\", paddingTop: \"L\" }; background: null clears a custom color).",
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
    "copy_blocks",
    {
      title: "Copy blocks to another course",
      description:
        "Copy blocks from one course into a lesson of another (or the same) course: the editor's Copy and Paste (Ctrl/Cmd+C, V). Blocks keep their course order and get fresh ids; images and media keep working (same server). Question banks the knowledge checks draw from, and glossary terms and footnotes the text links to, come along unless the target already has them (a glossary term the target already defines is linked instead). Pastes after after_block_id, else at position (0-based), else at the end. remove_from_source: true moves them instead (Cut and Paste). Returns the new block ids and notes, e.g. links to lessons that only exist in the source course.",
      inputSchema: {
        source_course_id: z.string(),
        block_ids: z.array(z.string()).min(1).max(100).describe("Blocks to copy, from get_course(detail=\"outline\") of the source course"),
        target_course_id: z.string().describe("The course to paste into (can be the source course)"),
        target_lesson_id: z.string(),
        after_block_id: z.string().optional().describe("Paste right after this block of the target lesson"),
        position: z.number().int().min(0).optional().describe("Or: the 0-based position in the target lesson"),
        remove_from_source: z.boolean().default(false).describe("Cut instead of copy: delete the blocks from the source once pasted"),
      },
    },
    async ({ source_course_id, block_ids, target_course_id, target_lesson_id, after_block_id, position, remove_from_source }: { source_course_id: string; block_ids: string[]; target_course_id: string; target_lesson_id: string; after_block_id?: string; position?: number; remove_from_source: boolean }) => {
      await assertCourse(source_course_id, remove_from_source ? "edit" : "view");
      await assertCourse(target_course_id, "edit");
      const clip = await live(source_course_id, (doc) => {
        const course = readCourse(doc);
        const known = new Set(course.lessons.flatMap((l) => l.blocks.map((b) => b.id)));
        const missing = block_ids.filter((id) => !known.has(id));
        if (missing.length) throw new Error(`No block ${missing.join(", ")} in course ${source_course_id}. Use get_course(detail="outline").`);
        return blocksToClipboard(course, block_ids);
      });
      const r = await live(
        target_course_id,
        (doc) => {
          const lesson = readCourse(doc).lessons.find((l) => l.id === target_lesson_id);
          if (!lesson) throw new Error(`No lesson ${target_lesson_id} in course ${target_course_id}. Use get_course(detail="outline").`);
          let at = position;
          if (after_block_id) {
            const i = lesson.blocks.findIndex((b) => b.id === after_block_id);
            if (i < 0) throw new Error(`No block ${after_block_id} in lesson ${target_lesson_id}.`);
            at = i + 1;
          }
          return pasteBlocks(doc, clip, target_lesson_id, at);
        },
        true,
      );
      // Cut: remove the originals only once the paste is in (in the same course, the copies have fresh ids).
      if (remove_from_source) await live(source_course_id, (doc) => void deleteBlocks(doc, block_ids), true);
      return ok({ block_ids: r.ids, ...(remove_from_source && { removed_from_source: block_ids.length }), ...(r.notes.length && { notes: r.notes }) });
    },
  );

  tool(
    "find_replace",
    { title: "Find and replace", description: "Replace text across the course: titles, headings, body text, items and captions (never ids, links or file paths). lesson_ids and block_ids keep it to those places. See what it would hit first with find_in_course. Returns how many replacements were made.", inputSchema: { course_id: z.string(), find: z.string().min(1), replace: z.string(), match_case: z.boolean().default(false), whole_word: z.boolean().default(false), lesson_ids: z.array(z.string()).max(200).optional().describe("Only in these lessons, their titles included"), block_ids: z.array(z.string()).max(500).optional().describe("Only in these blocks") }, annotations: { destructiveHint: true } },
    async ({ course_id, find, replace, match_case, whole_word, lesson_ids, block_ids }: { course_id: string; find: string; replace: string; match_case: boolean; whole_word: boolean; lesson_ids?: string[]; block_ids?: string[] }) => {
      const changed = await live(
        course_id,
        (doc) => {
          let only: Set<string> | undefined;
          if (lesson_ids || block_ids) {
            const { lessons } = readCourse(doc);
            const gone = [...(lesson_ids ?? []).filter((id) => !lessons.some((l) => l.id === id)), ...(block_ids ?? []).filter((id) => !lessons.some((l) => l.blocks.some((b) => b.id === id)))];
            if (gone.length) throw new Error(`Not in this course: ${gone.join(", ")}. Use get_course for lesson and block ids.`);
            only = new Set([...(block_ids ?? []), ...lessons.filter((l) => lesson_ids?.includes(l.id)).flatMap((l) => [`lesson:${l.id}`, ...l.blocks.map((b) => b.id)])]);
          }
          return replaceInCourse(doc, find, replace, { matchCase: match_case, wholeWord: whole_word }, only);
        },
        true,
      );
      return ok({ replacements: changed });
    },
  );

}
