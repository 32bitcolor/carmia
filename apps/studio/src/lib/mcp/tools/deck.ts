import { addBlockToSlide, addSlide, deleteSlide, duplicateSlide, lessonSlides, moveSlide, readCourse, setSlideNotes, slideNotesOf, type SlideRange } from "@carmia/collab";
import { Block, type Course } from "@carmia/schema";
import { z } from "zod";
import { BlockArg, type ToolContext, explain, ok, prepBlock } from "../shared";

/** Training Decks (format "deck"): the slide editor's slide operations, for agents. */

const strip = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** A short name for a slide: its first heading or text (as in the player's slide list). */
function slideText(blocks: Course["lessons"][number]["blocks"], s: SlideRange): string {
  for (const id of s.ids) {
    const c = (blocks.find((b) => b.id === id)?.content ?? {}) as Record<string, unknown>;
    for (const k of ["heading", "title", "text", "body", "caption"]) {
      const v = c[k];
      if (typeof v === "string" && strip(v)) return strip(v).slice(0, 80);
    }
  }
  return "";
}

/** Every slide of the deck, numbered as presented (the title slide is 1 when the cover is on). */
function deckOutline(course: Course, lessonId?: string) {
  let n = course.cover.enabled !== false ? 1 : 0;
  const out: Record<string, unknown>[] = [];
  for (const l of course.lessons) {
    const slides = l.type === "quiz" ? [] : lessonSlides(l.blocks);
    const count = l.type === "quiz" || !slides.length ? 1 : slides.length;
    if (!lessonId || l.id === lessonId)
      out.push({
        lesson_id: l.id,
        section: l.title,
        ...(l.type === "quiz" ? { quiz_slide: n + 1 } : !slides.length ? { section_slide: n + 1 } : {}),
        slides: slides.map((s, i) => ({ number: n + 1 + i, slide_id: s.id, block_ids: s.ids, text: slideText(l.blocks, s), notes: slideNotesOf(l.blocks, s) })),
      });
    n += count;
  }
  return out;
}

export function registerDeckTools({ tool, live }: ToolContext) {
  tool(
    "manage_slides",
    {
      title: "Manage Training Deck slides",
      description:
        "Work slide by slide in a Training Deck (format 'deck'), as the editor's slide view does. A slide is one block, or several joined with style.joinNext; slide_id is any block on the slide (list returns each slide's first block id). " +
        "list: every slide, numbered as presented, with its blocks, a short text and its speaker notes (lesson_id narrows it to one section). " +
        "add: a new slide made of `blocks` (joined into one slide) at slide `position` of lesson_id (0-based, default: the end); with slide_id instead, the blocks are added onto that slide (at the end, or at block `position` within the slide). " +
        "move: the whole slide to slide `position` (0-based) of lesson_id (default: its own lesson). duplicate: a copy right after it, notes included. delete: the slide and every block on it. " +
        "set_notes: the slide's speaker notes (plain text, a blank line between paragraphs; empty removes them). A slide has one notes field: it's stored on its first block and replaces any notes on its other blocks. " +
        "These keep slides whole: they never split a slide or merge it into its neighbor (unlike moving one joined block with move_block).",
      inputSchema: {
        course_id: z.string(),
        action: z.enum(["list", "add", "move", "duplicate", "delete", "set_notes"]),
        slide_id: z.string().optional().describe("A block on the slide (move, duplicate, delete, set_notes; add onto an existing slide)"),
        lesson_id: z.string().optional().describe("list: only this section; add: the lesson to add the new slide to; move: the lesson to move it to"),
        position: z.number().int().min(0).optional().describe("add/move: 0-based slide position in the lesson (default: end). add with slide_id: 0-based block position within the slide"),
        blocks: z.array(BlockArg).min(1).max(12).optional().describe("add: the slide's blocks, in order"),
        notes: z.string().max(5000).optional().describe("set_notes: the talk track"),
      },
      annotations: { destructiveHint: true },
    },
    async ({ course_id, action, slide_id, lesson_id, position, blocks: raw, notes }: { course_id: string; action: "list" | "add" | "move" | "duplicate" | "delete" | "set_notes"; slide_id?: string; lesson_id?: string; position?: number; blocks?: Record<string, unknown>[]; notes?: string }) => {
      if (action === "list") return ok({ slides: await live(course_id, (doc) => deckOutline(readCourse(doc), lesson_id)) });
      const deckNote = (course: Course) => (course.format === "deck" ? undefined : "Note: this course isn't a Training Deck (format 'deck'), so it doesn't show as slides until its format is changed.");
      if (action === "add") {
        if (!raw?.length) throw new Error("add needs blocks.");
        const blocks = raw.map(prepBlock);
        blocks.forEach((b, i) => {
          const r = Block.safeParse({ ...b, id: "x" });
          if (!r.success) throw new Error(`blocks.${i}: ${explain(r.error).replace(/\n/g, `\nblocks.${i}: `)}`);
        });
        const r = await live(
          course_id,
          (doc) => {
            const course = readCourse(doc);
            if (slide_id) {
              const l = course.lessons.find((x) => x.blocks.some((b) => b.id === slide_id));
              const s = l && lessonSlides(l.blocks).find((x) => x.ids.includes(slide_id) || x.id === slide_id);
              if (!l || !s) throw new Error(`No slide with block ${slide_id}. Use manage_slides(action="list").`);
              // A block position within the slide, as a lesson index (just after the slide's last block by default).
              const at = position === undefined || position >= s.ids.length ? s.end + 1 : l.blocks.findIndex((b) => b.id === s.ids[position]);
              const ids: string[] = [];
              blocks.forEach((b, i) => ids.push(addBlockToSlide(doc, s.id, b as never, at + i, "fill")));
              return { block_ids: ids, slide_id: lessonSlides(readCourse(doc).lessons.find((x) => x.id === l.id)!.blocks).find((x) => x.ids.includes(ids[0]!))!.id, note: deckNote(course) };
            }
            if (!lesson_id) throw new Error("add needs lesson_id (a new slide) or slide_id (onto an existing slide).");
            if (course.lessons.find((l) => l.id === lesson_id)?.type === "quiz") throw new Error("A quiz lesson is one slide; add slides to another lesson.");
            const ids = addSlide(doc, lesson_id, blocks as never, position, "fill");
            return { block_ids: ids, slide_id: ids[0], note: deckNote(course) };
          },
          true,
        );
        return ok(r);
      }
      if (!slide_id) throw new Error(`${action} needs slide_id.`);
      return ok(
        await live(
          course_id,
          (doc) => {
            if (action === "move") {
              if (lesson_id && readCourse(doc).lessons.find((l) => l.id === lesson_id)?.type === "quiz") throw new Error("A quiz lesson is one slide; move slides to another lesson.");
              moveSlide(doc, slide_id, position ?? Number.MAX_SAFE_INTEGER, lesson_id);
              return { moved: slide_id };
            }
            if (action === "duplicate") return { slide_id: duplicateSlide(doc, slide_id) };
            if (action === "delete") return { deleted_blocks: deleteSlide(doc, slide_id) };
            if (notes === undefined) throw new Error("set_notes needs notes (an empty string removes them).");
            setSlideNotes(doc, slide_id, notes);
            return { updated: slide_id };
          },
          true,
        ),
      );
    },
  );
}
