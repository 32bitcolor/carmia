import type { BlockInput } from "@courseforge/schema";
import * as Y from "yjs";
import { addBlock, findBlock, findLesson, moveBlock, updateBlock } from "./index.ts";

/**
 * Bulk block operations (Rise's "Manage blocks"). Each runs as one transaction, so it is one undo step.
 * Blocks are always handled in course order, whatever order they were selected in.
 */

/** The ids, in the order the blocks appear in the course (unknown ids dropped). */
export function inCourseOrder(doc: Y.Doc, ids: Iterable<string>): string[] {
  const want = new Set(ids);
  const out: string[] = [];
  for (const l of (doc.getMap("course").get("lessons") as Y.Array<Y.Map<unknown>>).toArray())
    for (const b of (l.get("blocks") as Y.Array<Y.Map<unknown>>).toArray()) if (want.has(b.get("id") as string)) out.push(b.get("id") as string);
  return out;
}

const json = (doc: Y.Doc, id: string) => findBlock(doc, id).block.toJSON() as BlockInput;

/** Copies of the blocks, placed together after the last one. Returns the new ids. */
export function duplicateBlocks(doc: Y.Doc, ids: Iterable<string>): string[] {
  const order = inCourseOrder(doc, ids);
  if (!order.length) return [];
  const last = findBlock(doc, order.at(-1)!);
  const lessonId = last.lesson.get("id") as string;
  const out: string[] = [];
  doc.transact(() => order.forEach((id, i) => out.push(addBlock(doc, lessonId, { ...json(doc, id), id: undefined }, last.index + 1 + i))));
  return out;
}

export function deleteBlocks(doc: Y.Doc, ids: Iterable<string>): number {
  const order = inCourseOrder(doc, ids);
  doc.transact(() => {
    for (const id of order) {
      const { blocks, index } = findBlock(doc, id);
      blocks.delete(index, 1);
    }
  });
  return order.length;
}

/** Move the blocks, in order, to the end of a lesson. */
export function moveBlocks(doc: Y.Doc, ids: Iterable<string>, toLessonId: string): number {
  const order = inCourseOrder(doc, ids);
  findLesson(doc, toLessonId);
  doc.transact(() => order.forEach((id) => moveBlock(doc, id, toLessonId, Number.MAX_SAFE_INTEGER)));
  return order.length;
}

/** Copy the blocks, in order, to the end of a lesson. Returns the new ids. */
export function copyBlocks(doc: Y.Doc, ids: Iterable<string>, toLessonId: string): string[] {
  const order = inCourseOrder(doc, ids);
  findLesson(doc, toLessonId);
  const out: string[] = [];
  doc.transact(() => order.forEach((id) => out.push(addBlock(doc, toLessonId, { ...json(doc, id), id: undefined }))));
  return out;
}

/** Apply the same style settings to every block. */
export function styleBlocks(doc: Y.Doc, ids: Iterable<string>, style: Record<string, unknown>): number {
  const order = inCourseOrder(doc, ids);
  doc.transact(() => order.forEach((id) => updateBlock(doc, id, { style })));
  return order.length;
}
