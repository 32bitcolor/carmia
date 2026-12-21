import { BLOCK_CATALOG, Block, type BlockInput, type Course, type QuestionBank } from "@carmia/schema";
import * as Y from "yjs";
import { addBlock, findLesson, root, toY } from "./index.ts";

/**
 * The block clipboard (Rise's copy and paste of blocks): blocks copied out of one course, ready to paste into
 * any lesson of any course on the same server. It carries what the blocks lean on that lives outside them:
 * the question banks their knowledge checks draw from, and the glossary terms and footnotes their text links to.
 * Media is referenced by URL (assets are public by URL), so it pastes as-is.
 */
export interface BlockClipboard {
  carmia: "blocks";
  v: 1;
  /** Where the blocks came from: the server (origin) and course, for messages and same-server checks. */
  source: { origin?: string; courseId: string; courseTitle: string; format: Course["format"] };
  blocks: BlockInput[];
  banks: QuestionBank[];
  glossary: Course["glossary"];
  footnotes: Course["footnotes"];
  /** Lessons of the source course that the blocks link to (buttons, triggers, text links). */
  lessons: { id: string; title: string }[];
}

/** The clipboard's MIME type. The async clipboard API needs custom types prefixed with "web ". */
export const BLOCK_CLIPBOARD_TYPE = "application/x-carmia-blocks+json";

const TERM_OR_FN = /#(term|fn):([A-Za-z0-9_-]+)/g;
const LESSON_LINK = /#\/lesson\/([A-Za-z0-9_-]+)/g;

/** Every lessonId value and #/lesson/<id> link inside a block. */
function lessonRefs(b: BlockInput): string[] {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") for (const m of v.matchAll(LESSON_LINK)) out.add(m[1]!);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (k === "lessonId" && typeof x === "string" && x) out.add(x);
        else walk(x);
      }
  };
  walk(b.content);
  return [...out];
}

/**
 * Copy blocks (in course order, whatever order the ids are in) with the banks, glossary terms and footnotes
 * they use. Unknown ids are ignored; throws if none are found.
 */
export function blocksToClipboard(course: Course, ids: Iterable<string>, origin?: string): BlockClipboard {
  const want = new Set(ids);
  const blocks = course.lessons.flatMap((l) => l.blocks.filter((b) => want.has(b.id)));
  if (!blocks.length) throw new Error("None of those blocks are in this course.");
  const json = JSON.stringify(blocks);
  const terms = new Set<string>();
  const notes = new Set<string>();
  for (const m of json.matchAll(TERM_OR_FN)) (m[1] === "term" ? terms : notes).add(m[2]!);
  const bankIds = new Set(blocks.flatMap((b) => (b.type === "knowledge-check" && b.content.bankId ? [b.content.bankId] : [])));
  const lessonIds = new Set(blocks.flatMap((b) => lessonRefs(b as BlockInput)));
  return {
    carmia: "blocks",
    v: 1,
    source: { ...(origin && { origin }), courseId: course.id, courseTitle: course.title, format: course.format },
    blocks: blocks as BlockInput[],
    banks: course.banks.filter((b) => bankIds.has(b.id)),
    glossary: course.glossary.filter((g) => terms.has(g.id)),
    footnotes: course.footnotes.filter((f) => notes.has(f.id)),
    lessons: course.lessons.filter((l) => lessonIds.has(l.id)).map((l) => ({ id: l.id, title: l.title })),
  };
}

/** Read clipboard JSON back. Null if it isn't a Carmia block clipboard. */
export function parseBlockClipboard(text: string | null | undefined): BlockClipboard | null {
  if (!text) return null;
  try {
    const c = JSON.parse(text) as Partial<BlockClipboard>;
    if (c?.carmia !== "blocks" || c.v !== 1 || !Array.isArray(c.blocks) || !c.source || typeof c.source.courseId !== "string") return null;
    return { banks: [], glossary: [], footnotes: [], lessons: [], ...c } as BlockClipboard;
  } catch {
    return null;
  }
}

/** Fields that are never text a person reads. */
const NOT_TEXT = new Set(["id", "src", "poster", "href", "url", "icon", "color", "shape", "variant", "kind", "type", "source", "position", "side", "bankId", "lessonId", "target", "lang", "captions", "focal"]);
const strip = (s: string) =>
  s
    .replace(/<\/(p|li|h\d)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .trim();

/** The blocks' words as plain text, for pasting into another app (an email, a document). */
export function clipboardText(c: BlockClipboard): string {
  const parts: string[] = [];
  const walk = (v: unknown, key?: string) => {
    if (key && NOT_TEXT.has(key)) return;
    if (typeof v === "string") {
      const t = strip(v);
      if (t && !/^(https?:|\/|#|data:)/.test(t)) parts.push(t);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  return c.blocks
    .map((b) => {
      parts.length = 0;
      walk(b.content);
      // A block with no words (an image, a divider) still shows up, so the text never comes out empty.
      return parts.join("\n") || `[${BLOCK_CATALOG[b.type as keyof typeof BLOCK_CATALOG]?.label ?? b.type}]`;
    })
    .join("\n\n");
}

export interface PasteResult {
  /** The new blocks' ids, in order. */
  ids: string[];
  /** Things the author should know (skipped blocks, links to lessons that aren't in this course…). */
  notes: string[];
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * Paste clipboard blocks into a lesson at `index` (default: the end), with fresh ids, as one transaction
 * (one undo step). Banks, glossary terms and footnotes the blocks use come along unless the course already has
 * them; a glossary term this course already defines (same words) is linked to instead of added twice.
 * Blocks that don't validate here (say, copied from a newer Carmia) are skipped and said so in `notes`.
 */
export function pasteBlocks(doc: Y.Doc, c: BlockClipboard, lessonId: string, index?: number): PasteResult {
  const lesson = findLesson(doc, lessonId);
  const course = root(doc);
  const now = course.toJSON() as Course;
  const notes: string[] = [];
  const sameCourse = c.source.courseId === now.id;

  // Glossary terms: reuse this course's entry for the same term, else bring the entry along.
  const termIds = new Map<string, string>();
  const newTerms: Course["glossary"] = [];
  for (const g of c.glossary) {
    if (now.glossary.some((x) => x.id === g.id)) continue;
    const same = now.glossary.find((x) => x.term.trim().toLowerCase() === g.term.trim().toLowerCase());
    if (same) termIds.set(g.id, same.id);
    else newTerms.push(g);
  }
  const newNotes = c.footnotes.filter((f) => !now.footnotes.some((x) => x.id === f.id));
  const newBanks = c.banks.filter((b) => !now.banks.some((x) => x.id === b.id));

  const remap = (b: BlockInput): BlockInput => (termIds.size ? JSON.parse(JSON.stringify(b).replace(/#term:([A-Za-z0-9_-]+)/g, (m, id: string) => (termIds.has(id) ? `#term:${termIds.get(id)}` : m))) : b);
  const blocks: BlockInput[] = [];
  let invalid = 0;
  let reason = "";
  for (const raw of c.blocks) {
    const b = remap({ ...raw, id: "x" });
    const r = Block.safeParse(b);
    if (r.success) blocks.push({ ...b, id: undefined } as unknown as BlockInput);
    else {
      invalid++;
      const type = String((raw as { type?: unknown }).type ?? "");
      reason ||= type && !(type in BLOCK_CATALOG) ? `this version of Carmia has no “${type}” block` : "they don't match this version of Carmia";
    }
  }
  if (invalid) notes.push(`${plural(invalid, "block")} couldn't be pasted: ${reason}.`);
  if (!blocks.length) throw new Error(notes[0] ?? "There are no blocks to paste.");

  const ids: string[] = [];
  doc.transact(() => {
    if (newBanks.length) {
      if (!(course.get("banks") instanceof Y.Array)) course.set("banks", new Y.Array());
      (course.get("banks") as Y.Array<unknown>).push(newBanks.map((b) => toY(b)));
    }
    if (newTerms.length) {
      if (!(course.get("glossary") instanceof Y.Array)) course.set("glossary", new Y.Array());
      (course.get("glossary") as Y.Array<unknown>).push(newTerms.map((g) => toY(g)));
    }
    if (newNotes.length) {
      if (!(course.get("footnotes") instanceof Y.Array)) course.set("footnotes", new Y.Array());
      (course.get("footnotes") as Y.Array<unknown>).push(newNotes.map((f) => toY(f)));
    }
    const at = Math.min(index ?? Number.MAX_SAFE_INTEGER, (lesson.get("blocks") as Y.Array<unknown>).length);
    blocks.forEach((b, i) => ids.push(addBlock(doc, lessonId, b as never, at + i)));
  });

  if (!sameCourse) {
    const here = new Set(now.lessons.map((l) => l.id));
    const away = c.lessons.filter((l) => !here.has(l.id));
    if (away.length)
      notes.push(`Links to ${away.length === 1 ? `the lesson “${away[0]!.title || "Untitled lesson"}”` : `${away.length} lessons`} in “${c.source.courseTitle}” don't go anywhere here: point them at a lesson in this course (Check lists them).`);
    if (newBanks.length) notes.push(`Added ${plural(newBanks.length, "question bank")} the knowledge checks draw from.`);
    if (newTerms.length || newNotes.length) notes.push(`Added ${[newTerms.length && plural(newTerms.length, "glossary term"), newNotes.length && plural(newNotes.length, "footnote")].filter(Boolean).join(" and ")}.`);
  }
  if (now.format === "deck" && c.blocks.some((b) => b.type === "continue")) notes.push("Continue buttons don't show in a Training Deck: every block is its own slide.");
  if (now.format !== "deck" && c.source.format === "deck" && c.blocks.some((b) => (b as { notes?: string }).notes)) notes.push("Speaker notes came along; they only show when this course is presented as a Training Deck.");
  return { ids, notes };
}
