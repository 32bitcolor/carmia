import { editCourseArray, editFields, editTable, findInCourse, readCourse, setCourseField, setPictureAlt, type FieldEdit, type FieldTarget, type TableEdit } from "@carmia/collab";
import { coursePictures, needsAlt, type CoursePicture } from "@carmia/quality";
import { phraseLanguage } from "@carmia/schema";
import type { Y } from "@carmia/collab";
import { z } from "zod";
import { cellHtml } from "../../table-cells";
import { OffsetArg, type Result, type ToolContext, fail, ok, page, uid, withIds } from "../shared";

/** A picture in a course, named so that a list read a while ago can't change another picture by mistake. */
const pictureId = (p: CoursePicture) => `${p.key}@${p.src.slice(-14)}`;

type ListName = "glossary" | "footnotes" | "phrases";
type Entry = { id?: string } & Record<string, string | undefined>;

/** Add, change and remove entries of a course-level list, one by one: a co-editor's other entries stay. */
function editList(doc: Y.Doc, list: ListName, named: string, change: { upsert?: Entry[]; remove?: string[] }) {
  const now = () => readCourse(doc)[list] as unknown as (Record<string, string> & { id: string })[];
  const find = (v: string) => {
    const all = now();
    const at = all.findIndex((e) => e.id === v);
    return at >= 0 ? at : all.findIndex((e) => e[named]!.trim().toLowerCase() === v.trim().toLowerCase());
  };
  for (const r of change.remove ?? []) {
    const at = find(r);
    if (at < 0) throw new Error(`There's no ${r} in the course's ${list}.`);
    editCourseArray(doc, [list], { remove: at });
  }
  for (const e of change.upsert ?? []) {
    const at = e.id && now().some((x) => x.id === e.id) ? find(e.id) : e.id ? -1 : find(e[named]!);
    if (at < 0) editCourseArray(doc, [list], { insert: { ...e, id: e.id ?? uid() } });
    else for (const [k, v] of Object.entries(e)) if (k !== "id" && v !== undefined) setCourseField(doc, [list, at, k], v);
  }
}

export function registerEditingTools({ tool, live }: ToolContext) {
  tool(
    "edit_content",
    {
      title: "Edit part of a block, quiz or question bank",
      description:
        "Change single fields or list items without resending the rest: one accordion item, one answer of a quiz question, one row's label. Give block_id, or lesson_id (a quiz: paths start at quiz, e.g. quiz.questions.3.feedback.correct), or bank_id (questions.0.question). Prefer it to update_block, update_quiz and update_question_bank for anything in a list: those replace the list whole, and a co-editor's changes in it with it. Edits run in order as one change; if one doesn't fit, none is made. Table rows and columns: edit_table. Canvases: update_canvas.",
      inputSchema: {
        course_id: z.string(),
        block_id: z.string().optional(),
        lesson_id: z.string().optional(),
        bank_id: z.string().optional(),
        edits: z
          .array(
            z.object({
              path: z.string().min(1).describe("Dotted, from the block, lesson or bank: content.items.2.title. In a list, a number is a position from 0 and anything else an item's id: content.items.k3x9.title"),
              action: z.enum(["set", "insert", "remove", "move"]).default("set").describe("set the field or item at path; insert value into the list at path; remove the item or optional field at path; move the item at path to position at"),
              value: z.unknown().optional().describe("For set and insert. Ids are made for new items"),
              at: z.number().int().min(0).optional().describe("insert (default: the end) and move: the position"),
            }),
          )
          .min(1)
          .max(100),
      },
      annotations: { destructiveHint: true },
    },
    async (a: { course_id: string; block_id?: string; lesson_id?: string; bank_id?: string; edits: { path: string; action: "set" | "insert" | "remove" | "move"; value?: unknown; at?: number }[] }) => {
      const given = [a.block_id && { block: a.block_id }, a.lesson_id && { lesson: a.lesson_id }, a.bank_id && { bank: a.bank_id }].filter((x): x is FieldTarget => !!x);
      if (given.length !== 1) return fail("Give exactly one of block_id, lesson_id and bank_id.");
      const edits = a.edits.map((e, i): FieldEdit => {
        if ((e.action === "set" || e.action === "insert") && e.value === undefined) throw new Error(`Edit ${i + 1} (${e.path}): ${e.action} needs a value. To clear an optional field, use remove.`);
        if (e.action === "move" && e.at === undefined) throw new Error(`Edit ${i + 1} (${e.path}): move needs at, the new position.`);
        if (e.action === "insert") return { path: e.path, do: "insert", value: withIds([e.value])[0], at: e.at };
        if (e.action === "move") return { path: e.path, do: "move", at: e.at! };
        return e.action === "remove" ? { path: e.path, do: "remove" } : { path: e.path, do: "set", value: withIds(e.value) };
      });
      const r = await live(
        a.course_id,
        (doc) => {
          if (a.bank_id) {
            const bank = readCourse(doc).banks.find((b) => b.id === a.bank_id);
            if (bank?.libraryId) throw new Error(`"${bank.title}" is linked to the question library. Edit it there (update_library_bank), or detach it with update_question_bank unlink: true.`);
          }
          return editFields(doc, given[0]!, edits);
        },
        true,
      );
      return ok({ edited: a.edits.length, ...(r.inserted.length && { inserted_ids: r.inserted }) });
    },
  );

  tool(
    "edit_table",
    {
      title: "Edit a table's rows, columns and cells",
      description:
        "Change a table block's rows and columns, as the table's own menus do: insert, remove, duplicate, clear or move a row or column, or fill cells from one place on (paste; the table grows to hold them, up to 60 rows and 8 columns). Positions count from 0, and the header row is row 0. Changes run in order as one change; the rest of the table stays as it is. Returns the table's size and first row.",
      inputSchema: {
        course_id: z.string(),
        block_id: z.string(),
        edits: z
          .array(
            z.union([
              z.object({ action: z.enum(["insert", "remove", "duplicate", "clear"]), what: z.enum(["row", "column"]), at: z.number().int().min(0).describe("insert: the new one takes this position") }),
              z.object({ action: z.literal("move"), what: z.enum(["row", "column"]), at: z.number().int().min(0), to: z.number().int().min(0) }),
              z.object({ action: z.literal("paste"), row: z.number().int().min(0), column: z.number().int().min(0).default(0), cells: z.array(z.array(z.string()).max(8)).min(1).max(60).describe("Rows of cells: plain text, or rich text starting with a tag") }),
            ]),
          )
          .min(1)
          .max(50),
      },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, block_id, edits }: { course_id: string; block_id: string; edits: ({ action: "insert" | "remove" | "duplicate" | "clear"; what: "row" | "column"; at: number } | { action: "move"; what: "row" | "column"; at: number; to: number } | { action: "paste"; row: number; column: number; cells: string[][] })[] }) => {
      const r = await live(
        course_id,
        (doc) => {
          const cut: number[] = [];
          edits.forEach((e, i) => {
            const edit: TableEdit =
              e.action === "paste"
                ? { do: "paste", row: e.row, col: e.column, cells: e.cells.map((line) => line.map((c) => (/^\s*</.test(c) ? c : cellHtml(c)))) }
                : e.action === "move"
                  ? { on: e.what === "row" ? "row" : "col", do: "move", at: e.at, to: e.to }
                  : { on: e.what === "row" ? "row" : "col", do: e.action, at: e.at };
            try {
              if (!editTable(doc, block_id, edit)) cut.push(i + 1);
            } catch (err) {
              throw new Error(`Edit ${i + 1} (${e.action}): ${err instanceof Error ? err.message : String(err)}`, { cause: err });
            }
          });
          const b = readCourse(doc).lessons.flatMap((l) => l.blocks).find((x) => x.id === block_id);
          const rows = b?.type === "table" ? b.content.rows : [];
          return { cut, rows: rows.length, columns: rows[0]?.cells.length ?? 0, first_row: rows[0]?.cells };
        },
        true,
      );
      const { cut, ...size } = r;
      return ok({ block_id, ...size }, cut.length ? `Some cells of edit ${cut.join(", ")} didn't fit: a table holds up to 60 rows and 8 columns.` : undefined);
    },
  );

  tool(
    "find_in_course",
    {
      title: "Find text in a course",
      description: "Where some words appear in a course: the course title, lesson titles and block text, with the ids to edit them, how often, and a snippet. Use it to find what to change without reading the whole course, and before find_replace.",
      inputSchema: { course_id: z.string(), find: z.string().min(1).max(500), match_case: z.boolean().default(false), whole_word: z.boolean().default(false), limit: z.number().int().min(1).max(300).default(60), offset: OffsetArg },
      annotations: { readOnlyHint: true },
    },
    async (a: { course_id: string; find: string; match_case: boolean; whole_word: boolean; limit: number; offset: number }) => {
      const hits = findInCourse(await live(a.course_id, (doc) => readCourse(doc)), a.find, { matchCase: a.match_case, wholeWord: a.whole_word });
      const p = page(hits, a.offset, a.limit);
      return ok(
        {
          matches: hits.reduce((n, h) => n + h.count, 0),
          places: p.items.map((h) => (h.lessonId === null ? { in: "course title", count: h.count, snippet: h.snippet } : { in: h.blockId ? h.blockType : "lesson title", lesson: h.lessonTitle, lesson_id: h.lessonId, ...(h.blockId && { block_id: h.blockId }), count: h.count, snippet: h.snippet })),
          ...(p.next_offset !== undefined && { next_offset: p.next_offset }),
        },
        p.note,
      );
    },
  );

  tool(
    "update_glossary",
    {
      title: "Edit glossary, footnotes and words in other languages",
      description:
        "Add, change or remove single entries of the course's glossary, its footnotes, and its phrases: words in another language used in titles, headings and labels, with their language, so screen readers say them properly (in body text use <span lang=\"fr\"> instead). Everything else in the lists stays, unlike update_course, which replaces a list whole. Entries are matched by id, or by their term or text. Returns the ids to link with: <a href=\"#term:ID\">word</a>, <a href=\"#fn:ID\">*</a>. With only course_id it lists what's there.",
      inputSchema: {
        course_id: z.string(),
        glossary: z.object({ upsert: z.array(z.object({ id: z.string().regex(/^[\w-]{1,64}$/).optional(), term: z.string().min(1).max(200), definition: z.string().min(1).describe("Rich text") })).max(200).optional(), remove: z.array(z.string()).max(200).optional().describe("Ids or terms") }).optional(),
        footnotes: z.object({ upsert: z.array(z.object({ id: z.string().regex(/^[\w-]{1,64}$/).optional(), text: z.string().min(1).describe("Rich text") })).max(200).optional(), remove: z.array(z.string()).max(200).optional() }).optional(),
        phrases: z.object({ upsert: z.array(z.object({ id: z.string().optional(), text: z.string().min(1).max(200), lang: z.string().describe("BCP 47 code: fr, ja, es-MX") })).max(200).optional(), remove: z.array(z.string()).max(200).optional().describe("Ids or the words") }).optional(),
      },
      annotations: { destructiveHint: true },
    },
    async (a: { course_id: string; glossary?: { upsert?: Entry[]; remove?: string[] }; footnotes?: { upsert?: Entry[]; remove?: string[] }; phrases?: { upsert?: Entry[]; remove?: string[] } }) => {
      const bad = a.phrases?.upsert?.find((p) => !phraseLanguage(p.lang!));
      if (bad) return fail(`"${bad.lang}" isn't a language code Carmia knows (try fr, de, ja, es-MX).`);
      const r = await live(
        a.course_id,
        (doc) => {
          if (a.glossary) editList(doc, "glossary", "term", a.glossary);
          if (a.footnotes) editList(doc, "footnotes", "text", a.footnotes);
          if (a.phrases) editList(doc, "phrases", "text", a.phrases);
          const c = readCourse(doc);
          return { glossary: c.glossary, footnotes: c.footnotes, phrases: c.phrases };
        },
        !!(a.glossary || a.footnotes || a.phrases),
      );
      const short = (s: string) => (s.length > 160 ? `${s.slice(0, 157)}…` : s);
      return ok({ glossary: r.glossary.map((g) => ({ id: g.id, term: g.term, definition: short(g.definition) })), footnotes: r.footnotes.map((f) => ({ id: f.id, text: short(f.text) })), phrases: r.phrases }, a.glossary?.remove?.length || a.footnotes?.remove?.length ? "Links to removed entries stay in the text: validate_course lists them." : undefined);
    },
  );

  /* ------------------------------------------------------------- alt text */

  tool(
    "get_alt_text",
    {
      title: "Get a course's pictures and alt text",
      description:
        "Every picture in the course that still needs alt text (or all of them), for writing it in one go: a numbered sheet of the pictures to look at, and for each its picture_id, where it is, the words beside it and its alt text now. Then set_alt_text. Say what the picture shows and why it's there, in a sentence; mark it decorative if it adds nothing to the words around it.",
      inputSchema: { course_id: z.string(), show: z.enum(["missing", "all"]).default("missing"), limit: z.number().int().min(1).max(30).default(12), offset: OffsetArg, pictures: z.boolean().default(true).describe("false: only the list, without the sheet") },
      annotations: { readOnlyHint: true },
    },
    async ({ course_id, show, limit, offset, pictures }: { course_id: string; show: "missing" | "all"; limit: number; offset: number; pictures: boolean }) => {
      const all = coursePictures(await live(course_id, (doc) => readCourse(doc)));
      const missing = all.filter(needsAlt);
      const p = page(show === "missing" ? missing : all, offset, limit);
      const out = ok(
        {
          pictures_in_course: all.length,
          need_alt_text: missing.length,
          pictures: p.items.map((x, i) => ({ number: offset + i + 1, picture_id: pictureId(x), lesson: x.lesson, place: x.place, ...(x.near && { beside: x.near }), ...("blockId" in x.owner && { block_id: x.owner.blockId }), src: x.src, ...(pictures && !x.src.startsWith("/") && { not_on_sheet: "still on another website" }), alt: x.alt, ...(x.decorative && { decorative: true }) })),
          ...(p.next_offset !== undefined && { next_offset: p.next_offset }),
        },
        !all.length ? "This course has no pictures." : !missing.length ? "Every picture has alt text or is marked decorative." : p.note,
      );
      if (pictures && p.items.length) {
        const { pictureSheet, readPicture } = await import("../../picture-sheet");
        const sheet = await pictureSheet(p.items.map((x) => () => readPicture(x.src)), { width: 480, height: 320, columns: 3, fit: "contain", first: offset + 1 });
        if (sheet) out.content.unshift({ type: "image", data: sheet, mimeType: "image/jpeg" });
      }
      return out satisfies Result;
    },
  );

  tool(
    "set_alt_text",
    {
      title: "Set alt text",
      description: "Write alt text for pictures in a course, or mark them decorative, in one change (up to 200). picture_id comes from get_alt_text. everywhere also fills in the same picture's other places in the course that have none.",
      inputSchema: {
        course_id: z.string(),
        pictures: z.array(z.object({ picture_id: z.string(), alt: z.string().max(1000).optional(), decorative: z.boolean().optional().describe("true: screen readers skip it") })).min(1).max(200),
        everywhere: z.boolean().default(false),
      },
    },
    async ({ course_id, pictures, everywhere }: { course_id: string; pictures: { picture_id: string; alt?: string; decorative?: boolean }[]; everywhere: boolean }) => {
      const r = await live(
        course_id,
        (doc) => {
          const all = coursePictures(readCourse(doc));
          let places = 0;
          for (const x of pictures) {
            const p = all.find((y) => pictureId(y) === x.picture_id);
            if (!p) throw new Error(`No picture ${x.picture_id} in this course (it may have been moved or replaced). Call get_alt_text again.`);
            if (x.alt === undefined && x.decorative === undefined) throw new Error(`${x.picture_id}: give alt, decorative or both.`);
            const patch = { ...(x.alt !== undefined && { alt: x.alt.replace(/\s+/g, " ").trim() }), decorative: x.decorative ?? false };
            for (const y of everywhere ? all.filter((y) => y === p || (y.src === p.src && needsAlt(y))) : [p]) {
              setPictureAlt(doc, y, patch);
              places++;
            }
          }
          return { updated: places, still_need_alt_text: coursePictures(readCourse(doc)).filter(needsAlt).length };
        },
        true,
      );
      return ok(r);
    },
  );
}
