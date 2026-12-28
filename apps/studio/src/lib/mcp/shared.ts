import { asAssistant } from "../assistant-changes";
import "server-only";
import { PRESETS } from "@carmia/design";
import { atomic } from "@carmia/collab";
import { BLOCK_CATALOG, Block, Course, type BlockType } from "@carmia/schema";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { AccessError, requireCourse } from "../access";
import { withLiveDoc } from "../live-docs";
import { annotationsFor, type Hints } from "./annotations";
import { unknownPaths } from "./given";
import type { TokenAuth } from "../tokens";
import { PUBLIC_URL } from "../public-url";
import { errorText } from "../error-text";


export const BLOCK_TYPES = Object.keys(BLOCK_CATALOG) as [BlockType, ...BlockType[]];

export type Result = { content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[]; isError?: boolean; structuredContent?: Record<string, unknown> };
/** An answer: a sentence for the assistant when there's something to say, then the data (compact: it reads every character). */
export const ok = (data: unknown, note?: string): Result => ({
  content: [{ type: "text", text: (note ? `${note}\n\n` : "") + JSON.stringify(data) }],
});
/**
 * An answer that has always been only its data, and may now have more to come: the data stays first and by itself, so a
 * script that reads it goes on working, and the sentence follows.
 */
export const okList = (data: unknown, note?: string): Result => ({ content: [...ok(data).content, ...(note ? [{ type: "text" as const, text: note }] : [])] });
export const fail = (message: string): Result => ({ content: [{ type: "text", text: message }], isError: true });

/** Zod errors as "path: message" lines an agent can act on. */
export function explain(e: unknown): string {
  if (e instanceof z.ZodError) return e.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
  if (e instanceof Error && /^No (lesson|block|question bank) \S+$/.test(e.message)) return `${e.message} in this course. get_course lists its ids.`;
  // What's wrong with a course change can take many lines (one per field): the first ones say enough.
  if (e instanceof Error && e.name === "Error" && e.message.length > 700 && /^(Invalid (block update|update|change): |Edit \d+ \(|(lessons\.\d+\.)?blocks\.\d+: )/.test(e.message)) return `${e.message.slice(0, 1500)}…`;
  if ((e as { code?: unknown } | null)?.code === "P2025") return "That doesn't exist any more, or the id is wrong. List them again for the current ids.";
  return errorText(e, "Something went wrong on the server. Try again.");
}

/** One page of a list, and what to say when there's more. */
export function page<T>(all: T[], offset: number, limit: number): { items: T[]; next_offset?: number; note?: string } {
  const items = all.slice(offset, offset + limit);
  const next = offset + items.length;
  if (next >= all.length) return { items, ...(offset > 0 && !items.length && { note: `There are only ${all.length}.` }) };
  return { items, next_offset: next, note: `Showing ${items.length ? `${offset + 1} to ${next}` : "none"} of ${all.length}: pass offset ${next} for more.` };
}
export const OffsetArg = z.number().int().min(0).default(0).describe("Skip this many (next_offset from the last call)");

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);

/** Agents shouldn't have to invent ids: give every object inside a list one if it lacks it. */
export function withIds<T>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => (v && typeof v === "object" && !Array.isArray(v) && !("id" in v) ? withIds({ id: uid(), ...v }) : withIds(v))) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withIds(v)])) as T;
  return value;
}
/** Drop undefined keys: to the document merge, undefined means "remove this field". */
export const defined = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
export const prepBlock = (b: Record<string, unknown>) => ({ ...b, content: withIds(b.content ?? {}) });
/** Blocks from an agent, checked before any is written; the error names the block. Also the fields the format doesn't have. */
export function readBlocks(raw: Record<string, unknown>[], at = "blocks"): { blocks: ReturnType<typeof prepBlock>[]; ignored: string[] } {
  const blocks = raw.map(prepBlock);
  const ignored = blocks.flatMap((b, i) => {
    const r = Block.safeParse({ ...b, id: "x" });
    if (!r.success) throw new Error(`${at}.${i}: ${explain(r.error).replace(/\n/g, `\n${at}.${i}: `)}`);
    return unknownPaths(raw[i], r.data, `${at}.${i}`);
  });
  return { blocks, ignored };
}
export const editorUrl = (id: string) => `${PUBLIC_URL}/courses/${id}`;
export const missingFonts = (names: string[]) => (names.length ? `${names.join(" and ")} ${names.length === 1 ? "isn't" : "aren't"} in the organization's fonts, built in or found on Google Fonts, so most learners will see a stand-in: choose one from list_fonts.` : "");
/** Multi-language publishing: which of the course's translations go into one package with it. */
export const LanguagesArg = z
  .array(z.string())
  .max(60)
  .optional()
  .describe('Multi-language publishing: translations to publish together with this course in one package, as language tags (["fr", "de"]) or ["all"]. Learners choose their language at launch and can switch from the menu, keeping their progress; the LMS sees one course. Omit for this course\'s language only. See list_translations.');

/** A block from an agent: any object with type/variant/style/content; validated against the real schema. */
export const BlockArg = z
  .object({
    type: z.enum(BLOCK_TYPES),
    variant: z.string().optional(),
    style: z.record(z.string(), z.unknown()).optional(),
    content: z.record(z.string(), z.unknown()).default({}),
    narration: z.record(z.string(), z.unknown()).optional().describe("Audio narration: { src (an uploaded audio file), position: top|bottom, transcript (rich text) }"),
    notes: z.string().max(5000).optional().describe("Training Decks (format 'deck'): speaker notes for this slide, plain text (blank line between paragraphs). Shown in presenter view, never on the slide"),
  })
  .describe("A block: { type, variant?, style?, content, narration?, notes? }. See list_block_types / get_block_schema for each type's content.");
export const LessonArg = z.object({
  title: z.string().min(1),
  section: z.string().max(120).optional().describe("Start a section here: a heading shown above this lesson in the course menu (e.g. 'Module 2: Windows')"),
  type: z.enum(["lesson", "quiz"]).default("lesson").describe("'quiz' = a scored assessment lesson"),
  description: z.string().optional().describe("Restricted HTML"),
  blocks: z.array(BlockArg).default([]).describe("For quizzes: optional intro content before the quiz"),
  quiz: z.record(z.string(), z.unknown()).optional().describe("For type 'quiz': settings and questions (see get_question_schema), e.g. { passingScore: 80, questions: [...], draws: [{ bankId, count }] }"),
});
export type LessonArgs = { title: string; section?: string; type: "lesson" | "quiz"; description?: string; blocks: Record<string, unknown>[]; quiz?: Record<string, unknown> };
export const ThemeArg = z
  .object({
    preset: z.enum(Object.keys(PRESETS) as [string, ...string[]]).optional(),
    mode: z.enum(["light", "dark"]).optional(),
    motion: z.enum(["calm", "crisp", "playful", "cinematic"]).optional(),
    textSize: z.enum(["standard", "compact", "large"]).optional().describe("Text sizes: standard, compact or large"),
    brand: z.object({ primary: z.string().optional(), secondary: z.string().optional(), accent: z.string().optional(), neutral: z.string().optional().describe("A gray whose tint colors every neutral"), headingColor: z.string().optional().describe("Color of headings and titles; adjusted where it can't be read"), headingFont: z.string().optional().describe("A font from list_fonts, or any Google Fonts family (its files are stored here)"), bodyFont: z.string().optional(), uiFont: z.string().optional().describe("Buttons, menus and labels (default: the body font)"), headingWeight: z.number().int().min(100).max(900).optional(), shape: z.enum(["sharp", "soft", "round"]).optional(), contrast: z.enum(["auto", "light", "dark"]).optional().describe("Text on the primary color: auto, or keep light or dark text (the color is adjusted until it passes AA)") }).optional(),
    swatches: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(24).optional().describe("Brand colors offered in every color picker of this course (#rrggbb)"),
  })
  .describe("Look and feel. Brand colors are contrast-checked automatically.");

/** Short structural summary so agents can find ids without pulling the full document. */
export function outline(course: Course) {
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
export function summarize(b: Block): string {
  const c = b.content as Record<string, unknown>;
  const text = String(c.heading ?? c.title ?? c.question ?? c.text ?? c.body ?? c.caption ?? c.label ?? "").replace(/<[^>]+>/g, "").trim();
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

/** What every group of tools needs: who is calling, the server to register on, and helpers bound to them. */
export function toolContext(auth: TokenAuth, server: McpServer) {
  const { user, agent } = auth;
  // A change is all or nothing, and co-editors get it as one: a tool that fails halfway leaves nothing behind.
  const live = <T,>(courseId: string, fn: Parameters<typeof withLiveDoc<T>>[3], write = false) => withLiveDoc<T>(courseId, user, agent, write ? (doc) => atomic(doc, () => fn(doc)) : fn, { write });
  /** The same access rules as the editor: reading needs view access, changing needs edit, deleting needs manage. */
  const assertCourse = async (id: string, need: "view" | "edit" | "manage" = "view") => {
    try {
      return await requireCourse(user, id, need);
    } catch (e) {
      if (e instanceof AccessError && e.message.startsWith("No course")) throw new Error(`No course with id ${id}. Use list_courses to find ids.`);
      throw e;
    }
  };
  type ToolConfig = { title?: string; description?: string; inputSchema?: Record<string, z.ZodType>; annotations?: Hints; _meta?: Record<string, unknown> };
  const tool = (name: string, config: ToolConfig, run: (args: never) => Promise<Result>) =>
    server.registerTool(name, { ...config, annotations: annotationsFor(name, config.annotations) } as never, (async (args: never) => {
      try {
        return await asAssistant(agent, () => run(args));
      } catch (e) {
        return fail(explain(e));
      }
    }) as never);

  return { user, agent, server, tool, live, assertCourse };
}
export type ToolContext = ReturnType<typeof toolContext>;
