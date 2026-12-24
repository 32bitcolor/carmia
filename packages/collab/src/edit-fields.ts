import { Block, Lesson, QuestionBank } from "@carmia/schema";
import * as Y from "yjs";
import { atomic, findBank, findBlock, findLesson, newId, toY } from "./index.ts";

/** What the fields belong to. */
export type FieldTarget = { block: string } | { lesson: string } | { bank: string };

/**
 * One change deep inside a block, lesson (a quiz's settings and questions) or question bank. `path` is dotted, as the
 * course checker writes it: "content.items.2.title". In a list, a number is a position and anything else an item's id
 * ("content.items.k3x9.title"; "id:7" for an id that looks like a number).
 */
export type FieldEdit =
  | { path: string; do: "set"; value: unknown }
  /** Into the list at `path`, at a position (default: the end). */
  | { path: string; do: "insert"; value: unknown; at?: number }
  /** The list item, or the optional field, at `path`. */
  | { path: string; do: "remove" }
  /** The list item at `path`, to another position in its list. */
  | { path: string; do: "move"; at: number };

/** Fields that have their own operations, or would break references. */
const CLOSED: Record<string, readonly string[]> = { block: ["id", "type"], lesson: ["id", "type", "blocks"], bank: ["id", "libraryId", "libraryVersion"] };

const labelOf = (v: unknown) => (v instanceof Y.Map ? `fields: ${[...v.keys()].join(", ") || "none yet"}` : v instanceof Y.Array ? `a list of ${v.length}` : "a single value");

/** The position a path segment names in a list. */
function position(list: Y.Array<unknown>, seg: string, where: string): number {
  if (/^\d+$/.test(seg)) {
    const i = Number(seg);
    if (i < list.length) return i;
    throw new Error(`${where} has ${list.length} item${list.length === 1 ? "" : "s"}, so there's no position ${i} (positions start at 0).`);
  }
  const id = seg.replace(/^id:/, "");
  const ids = list.toArray().map((x) => (x instanceof Y.Map ? x.get("id") : undefined));
  const i = ids.indexOf(id);
  if (i >= 0) return i;
  const known = ids.filter((x) => typeof x === "string");
  throw new Error(`${where} has no item with id ${id}.${known.length ? ` Its ids: ${known.slice(0, 30).join(", ")}.` : " Use a position (0, 1, 2…)."}`);
}

/** The container a path's last segment is in, and the key or position there. */
function locate(top: Y.Map<unknown>, path: string): { parent: Y.Map<unknown> | Y.Array<unknown>; key: string | number; where: string } {
  const segs = path.split(".").filter(Boolean);
  if (!segs.length) throw new Error("path is empty.");
  let node: unknown = top;
  for (const [i, seg] of segs.entries()) {
    const where = segs.slice(0, i).join(".") || "The top level";
    const last = i === segs.length - 1;
    if (node instanceof Y.Map) {
      if (last) return { parent: node, key: seg, where };
      // An optional object that isn't there yet (a style, feedback) starts empty; the schema has the last word.
      if (!node.has(seg)) node.set(seg, new Y.Map());
      node = node.get(seg);
    } else if (node instanceof Y.Array) {
      const at = position(node, seg, where);
      if (last) return { parent: node, key: at, where };
      node = node.get(at);
    } else throw new Error(`${where} is ${labelOf(node)}, so it has no ${seg}.`);
  }
  throw new Error("path is empty.");
}

function apply(top: Y.Map<unknown>, e: FieldEdit): string | undefined {
  if (e.do === "insert") {
    const { parent, key } = locate(top, e.path);
    if (parent instanceof Y.Map && !parent.has(String(key))) parent.set(String(key), new Y.Array());
    const list = parent instanceof Y.Map ? parent.get(String(key)) : parent.get(Number(key));
    if (!(list instanceof Y.Array)) throw new Error(`${e.path} is ${labelOf(list)}, not a list: insert needs the list's path.`);
    const isItem = e.value && typeof e.value === "object" && !Array.isArray(e.value);
    const item = isItem ? { id: newId(), ...(e.value as object) } : e.value;
    list.insert(Math.min(e.at ?? list.length, list.length), [toY(item)]);
    return isItem ? String((item as { id: unknown }).id) : undefined;
  }
  const { parent, key } = locate(top, e.path);
  if (parent instanceof Y.Map) {
    if (e.do === "move") throw new Error(`${e.path} isn't a list item, so it can't be moved.`);
    if (e.do === "remove") {
      if (!parent.has(String(key))) throw new Error(`There's no ${e.path} to remove (${labelOf(parent)}).`);
      parent.delete(String(key));
    } else parent.set(String(key), toY(e.value));
    return;
  }
  const at = Number(key);
  const cur = parent.get(at);
  const json = cur instanceof Y.AbstractType ? cur.toJSON() : cur;
  parent.delete(at, 1);
  if (e.do === "set") {
    // A whole item keeps its id, so what points at it still does.
    const id = json && typeof json === "object" && "id" in json ? { id: (json as { id: unknown }).id } : {};
    parent.insert(at, [toY(e.value && typeof e.value === "object" && !Array.isArray(e.value) ? { ...id, ...(e.value as object) } : e.value)]);
  } else if (e.do === "move") parent.insert(Math.max(0, Math.min(e.at, parent.length)), [toY(json)]);
  return;
}

/** Whether a path that was set is still there once the schema has read it: a misspelled field is dropped by the schema. */
function kept(parsed: unknown, path: string): boolean {
  let v: unknown = parsed;
  for (const seg of path.split(".").filter(Boolean)) {
    if (Array.isArray(v)) v = /^\d+$/.test(seg) ? v[Number(seg)] : v.find((x) => x?.id === seg.replace(/^id:/, ""));
    else if (v && typeof v === "object" && seg in v) v = (v as Record<string, unknown>)[seg];
    else return false;
  }
  return true;
}

/**
 * Change single fields and list items, in order, as one change: everything else stays as it is, so a co-editor working
 * on another item keeps their words. If any edit doesn't fit, none is made. Returns the ids of inserted items.
 */
export function editFields(doc: Y.Doc, target: FieldTarget, edits: FieldEdit[]): { inserted: string[] } {
  return atomic(doc, () => {
    const [kind, node, schema] =
      "block" in target
        ? (["block", findBlock(doc, target.block).block, Block] as const)
        : "lesson" in target
          ? (["lesson", findLesson(doc, target.lesson), Lesson] as const)
          : (["bank", findBank(doc, target.bank), QuestionBank] as const);
    const inserted: string[] = [];
    edits.forEach((e, i) => {
      const at = `Edit ${i + 1} (${e.path}): `;
      const top = e.path.split(".")[0]!;
      if (CLOSED[kind]!.includes(top)) throw new Error(`${at}${top} can't be changed this way.`);
      try {
        const id = apply(node, e);
        if (id) inserted.push(id);
      } catch (err) {
        throw new Error(at + (err instanceof Error ? err.message : String(err)), { cause: err });
      }
      const r = schema.safeParse(node.toJSON());
      if (!r.success) throw new Error(at + r.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).slice(0, 6).join("; "));
      if (e.do !== "remove" && e.do !== "move" && e.value !== undefined && !kept(r.data, e.path)) throw new Error(`${at}there's no field with that name here.`);
    });
    return { inserted };
  });
}
