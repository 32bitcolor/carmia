import type { Block, BlockInput } from "@carmia/schema";
import * as Y from "yjs";
import { addBlock, findBlock, findLesson, toY } from "./index.ts";

/**
 * Training Deck slides (course format "deck"). A lesson's slides are its blocks, Continue blocks left out, with a
 * block whose style.joinNext is on sharing a slide with the next one (the player's `slideGroups`). These operations
 * work on whole slides, or on one block while keeping its slide together, so the slide editor and MCP can't split
 * or merge slides by accident. Each runs as one transaction (one undo step in the editor).
 */

type BlockLike = Pick<Block, "id" | "type"> & { style?: { joinNext?: boolean } };

/** One slide of a lesson: its blocks' ids (Continue blocks inside it included) and their range in the lesson. */
export interface SlideRange {
  /** The slide's id: its first block's id (stable while the slide keeps its first block). */
  id: string;
  /** Index of its first and last block in the lesson's blocks. */
  start: number;
  end: number;
  /** The blocks shown on the slide (no Continue blocks). */
  ids: string[];
}

/** A lesson's slides, in order. Continue blocks between slides belong to none. */
export function lessonSlides(blocks: readonly BlockLike[]): SlideRange[] {
  const out: SlideRange[] = [];
  let cur: SlideRange | null = null;
  blocks.forEach((b, i) => {
    if (b.type === "continue") return;
    if (!cur) cur = { id: b.id, start: i, end: i, ids: [] };
    cur.ids.push(b.id);
    cur.end = i;
    if (!b.style?.joinNext) (out.push(cur), (cur = null));
  });
  if (cur) out.push(cur);
  return out;
}

/** The slide a block is on (null for a Continue block between slides, or an unknown id). */
export function slideOf(blocks: readonly BlockLike[], blockId: string): SlideRange | null {
  const i = blocks.findIndex((b) => b.id === blockId);
  if (i < 0) return null;
  return lessonSlides(blocks).find((s) => s.start <= i && i <= s.end) ?? null;
}

/* ------------------------------------------------------------------ internals */

type YBlocks = Y.Array<Y.Map<unknown>>;
const blockList = (lesson: Y.Map<unknown>) => lesson.get("blocks") as YBlocks;
const asBlocks = (arr: YBlocks): BlockLike[] => arr.toArray().map((m) => ({ id: m.get("id") as string, type: m.get("type") as Block["type"], style: { joinNext: (m.get("style") as Y.Map<unknown> | undefined)?.get?.("joinNext") === true } }));

function setJoin(block: Y.Map<unknown>, on: boolean) {
  let style = block.get("style");
  if (!(style instanceof Y.Map)) {
    if (!on) return;
    style = new Y.Map();
    block.set("style", style);
  }
  const s = style as Y.Map<unknown>;
  if (on) s.get("joinNext") !== true && s.set("joinNext", true);
  else if (s.has("joinNext")) s.delete("joinNext");
}

/** Join these blocks (in lesson order) into one slide: every one shares with the next, except the last. */
function joinAll(arr: YBlocks, ids: readonly string[]) {
  const shown = arr.toArray().filter((m) => ids.includes(m.get("id") as string) && m.get("type") !== "continue");
  shown.forEach((m, i) => setJoin(m, i < shown.length - 1));
}

/** The slide `blockId` is on, in its lesson (throws for an unknown block or a Continue block between slides). */
function locate(doc: Y.Doc, blockId: string) {
  const { lesson, blocks } = findBlock(doc, blockId);
  const slide = slideOf(asBlocks(blocks), blockId);
  if (!slide) throw new Error(`Block ${blockId} isn't on a slide (Continue blocks don't show in a Training Deck).`);
  const slides = lessonSlides(asBlocks(blocks));
  return { lesson, lessonId: lesson.get("id") as string, blocks, slide, slides, index: slides.findIndex((s) => s.id === slide.id) };
}

/** The lesson index where slide number `position` (0-based) starts, or the lesson's end. */
function slideStart(blocks: YBlocks, position: number): number {
  const slides = lessonSlides(asBlocks(blocks));
  return position < slides.length ? slides[Math.max(0, position)]!.start : blocks.length;
}

/** A dangling joinNext on the block just before `index` would pull whatever lands there onto its slide. */
function closeBefore(blocks: YBlocks, index: number) {
  for (let i = index - 1; i >= 0; i--) {
    const m = blocks.get(i);
    if (m.get("type") === "continue") continue;
    setJoin(m, false);
    return;
  }
}

/* ------------------------------------------------------------------ whole slides */

/** Move a slide (every block on it) to slide position `toPosition` (0-based) of a lesson (its own by default). */
export function moveSlide(doc: Y.Doc, slideBlockId: string, toPosition: number, toLessonId?: string): void {
  doc.transact(() => {
    const { blocks, slide, lessonId, index } = locate(doc, slideBlockId);
    const target = toLessonId ?? lessonId;
    const json = blocks.slice(slide.start, slide.end + 1).map((m) => m.toJSON());
    if (target === lessonId && toPosition === index) return;
    // Find the target first: a transaction isn't rolled back on a throw, so an unknown lesson must fail before the delete.
    const into = blockList(findLesson(doc, target));
    if (!(into instanceof Y.Array)) throw new Error("A quiz lesson is one slide; move slides to another lesson.");
    blocks.delete(slide.start, slide.end - slide.start + 1);
    const at = slideStart(into, toPosition);
    closeBefore(into, at);
    into.insert(at, json.map((j) => toY(j) as Y.Map<unknown>));
    joinAll(into, json.map((j) => j.id as string));
  });
}

/** Copy a slide (every block on it, with its notes) right after it. Returns the copy's slide id. */
export function duplicateSlide(doc: Y.Doc, slideBlockId: string): string {
  let first = "";
  doc.transact(() => {
    const { blocks, slide, lessonId } = locate(doc, slideBlockId);
    const json = blocks.slice(slide.start, slide.end + 1).map((m) => m.toJSON() as BlockInput);
    closeBefore(blocks, slide.end + 1);
    const ids = json.map((b, i) => addBlock(doc, lessonId, { ...b, id: undefined }, slide.end + 1 + i));
    joinAll(blockList(findLesson(doc, lessonId)), ids);
    first = ids.find((_, i) => json[i]!.type !== "continue") ?? ids[0]!;
  });
  return first;
}

/** Delete a slide and every block on it. Returns how many blocks went. */
export function deleteSlide(doc: Y.Doc, slideBlockId: string): number {
  let n = 0;
  doc.transact(() => {
    const { blocks, slide } = locate(doc, slideBlockId);
    n = slide.end - slide.start + 1;
    blocks.delete(slide.start, n);
  });
  return n;
}

/** A new slide made of these blocks, at slide position `position` of the lesson (its end by default). Returns the block ids. */
export function addSlide(doc: Y.Doc, lessonId: string, blocks: (Omit<BlockInput, "id"> & { id?: string })[], position?: number, defaults?: "replace" | "fill"): string[] {
  if (!blocks.length) throw new Error("A slide needs at least one block.");
  const ids: string[] = [];
  doc.transact(() => {
    const arr = blockList(findLesson(doc, lessonId));
    const at = position === undefined ? arr.length : slideStart(arr, position);
    closeBefore(arr, at);
    blocks.forEach((b, i) => ids.push(addBlock(doc, lessonId, b, at + i, defaults)));
    joinAll(arr, ids);
  });
  return ids;
}

/**
 * The slide's speaker notes: the presenter view shows every block's notes on the slide, one after another. Setting
 * them puts the whole text on the slide's first block and clears the others, so the slide has one notes field.
 */
export function setSlideNotes(doc: Y.Doc, slideBlockId: string, notes: string): void {
  doc.transact(() => {
    const { blocks, slide } = locate(doc, slideBlockId);
    const text = notes.trim() ? notes : undefined;
    slide.ids.forEach((id, i) => {
      const m = blocks.toArray().find((x) => x.get("id") === id)!;
      const v = i === 0 ? text : undefined;
      if (v === undefined) m.has("notes") && m.delete("notes");
      else if (m.get("notes") !== v) m.set("notes", v);
    });
  });
}

/** A slide's notes as the presenter view shows them (each block's, a blank line apart). */
export function slideNotesOf(blocks: readonly (BlockLike & { notes?: string })[], slide: SlideRange): string {
  return slide.ids.map((id) => blocks.find((b) => b.id === id)?.notes?.trim()).filter(Boolean).join("\n\n");
}

/* ------------------------------------------------------------------ one block, keeping its slide */

/**
 * Add a block onto a slide at lesson index `index` (from the slide's first block up to just after its last), so it
 * joins that slide instead of starting a new one. Returns its id.
 */
export function addBlockToSlide(doc: Y.Doc, slideBlockId: string, block: Omit<BlockInput, "id"> & { id?: string }, index: number, defaults?: "replace" | "fill"): string {
  let id = "";
  doc.transact(() => {
    const { lessonId, slide, blocks } = locate(doc, slideBlockId);
    const at = Math.max(slide.start, Math.min(index, slide.end + 1));
    id = addBlock(doc, lessonId, block, at, defaults);
    joinAll(blocks, [...slide.ids, id]);
  });
  return id;
}

/** Move a block to lesson index `toIndex` within its own slide (the slide stays one slide). */
export function moveBlockInSlide(doc: Y.Doc, blockId: string, toIndex: number): void {
  doc.transact(() => {
    const { blocks, slide } = locate(doc, blockId);
    const from = blocks.toArray().findIndex((m) => m.get("id") === blockId);
    const to = Math.max(slide.start, Math.min(toIndex, slide.end));
    if (to === from) return;
    const json = blocks.get(from).toJSON();
    blocks.delete(from, 1);
    blocks.insert(to, [toY(json) as Y.Map<unknown>]);
    joinAll(blocks, slide.ids);
  });
}

/** Copy a block right after itself, on the same slide. Returns the copy's id. */
export function duplicateBlockInSlide(doc: Y.Doc, blockId: string): string {
  let id = "";
  doc.transact(() => {
    const { blocks, slide, lessonId } = locate(doc, blockId);
    const i = blocks.toArray().findIndex((m) => m.get("id") === blockId);
    id = addBlock(doc, lessonId, { ...(blocks.get(i).toJSON() as BlockInput), id: undefined }, i + 1);
    const ids = [...slide.ids];
    ids.splice(ids.indexOf(blockId) + 1, 0, id);
    joinAll(blocks, ids);
  });
  return id;
}

/** Delete one block from its slide; the rest of the slide stays one slide (and doesn't join the next). */
export function deleteBlockInSlide(doc: Y.Doc, blockId: string): void {
  doc.transact(() => {
    const { blocks, slide } = locate(doc, blockId);
    blocks.delete(blocks.toArray().findIndex((m) => m.get("id") === blockId), 1);
    joinAll(blocks, slide.ids.filter((x) => x !== blockId));
  });
}
