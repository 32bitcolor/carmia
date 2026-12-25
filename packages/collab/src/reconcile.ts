import { Course, type CourseInput } from "@carmia/schema";
import * as Y from "yjs";
import { initDoc, root, toY } from "./index.ts";

/**
 * Make a live document match a whole course by writing only what differs, in one transaction (translation
 * imports, snapshot restores). Unlike `initDoc`, which swaps every lesson and block for a new Yjs object, the
 * lessons, blocks and fields that didn't change stay the same objects, so a co-editor's concurrent edit to
 * them still lands, their undo history still points at live content, and their editor sees one small change.
 *
 * Lists of things with ids (lessons, blocks, items…) are matched by id: removed ones are deleted, new ones
 * inserted, and one that moved is re-inserted where it now belongs. Other lists are compared position by
 * position. Returns "diff" when the document now reads exactly as `input`, or "replaced" if it had to fall
 * back to a full replacement (a document that doesn't parse, say).
 */
export function reconcileDoc(doc: Y.Doc, input: CourseInput): "diff" | "replaced" {
  const course = Course.parse(input);
  const target = JSON.parse(JSON.stringify(course)) as Record<string, unknown>;
  let ok = true;
  try {
    doc.transact(() => syncMap(root(doc), target));
    ok = same(root(doc).toJSON(), target);
  } catch {
    ok = false;
  }
  if (ok) return "diff";
  initDoc(doc, input);
  return "replaced";
}

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** Deep equality of two JSON values (key order doesn't matter). */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a).filter((k) => a[k] !== undefined);
    const kb = Object.keys(b).filter((k) => b[k] !== undefined);
    return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
  }
  return false;
}

const json = (v: unknown) => (v instanceof Y.AbstractType ? v.toJSON() : v);

/** Make a Y.Map read as `want`, writing only what differs. */
export function syncMap(map: Y.Map<unknown>, want: Obj) {
  for (const k of [...map.keys()]) if (want[k] === undefined) map.delete(k);
  for (const [k, v] of Object.entries(want)) {
    if (v === undefined) continue;
    const cur = map.get(k);
    if (cur instanceof Y.Map && isObj(v)) syncMap(cur, v);
    else if (cur instanceof Y.Array && Array.isArray(v)) syncArray(cur, v);
    else if (!map.has(k) || !same(json(cur), v)) map.set(k, toY(v));
  }
}

const idOf = (v: unknown) => (v instanceof Y.Map ? v.get("id") : isObj(v) ? v.id : undefined);

/** Every element is an object with a string id, and the ids are unique. */
function keyed(items: unknown[]) {
  const ids = items.map(idOf);
  return ids.every((id) => typeof id === "string") && new Set(ids).size === ids.length;
}

function syncItem(arr: Y.Array<unknown>, i: number, want: unknown) {
  const cur = arr.get(i);
  if (cur instanceof Y.Map && isObj(want)) syncMap(cur, want);
  else if (cur instanceof Y.Array && Array.isArray(want)) syncArray(cur, want);
  else if (!same(json(cur), want)) {
    arr.delete(i, 1);
    arr.insert(i, [toY(want)]);
  }
}

function syncArray(arr: Y.Array<unknown>, want: unknown[]) {
  const have = arr.toArray();
  if (have.length && want.length && keyed(have) && keyed(want)) {
    const wanted = new Set(want.map(idOf));
    for (let i = have.length - 1; i >= 0; i--) if (!wanted.has(idOf(have[i]))) arr.delete(i, 1);
    want.forEach((w, i) => {
      const id = idOf(w);
      if (i < arr.length && idOf(arr.get(i)) === id) return syncItem(arr, i, w);
      // Moved here from further down: Yjs has no move, so it is re-inserted (as the editor's own moves are).
      const from = arr.toArray().findIndex((x, j) => j > i && idOf(x) === id);
      if (from >= 0) arr.delete(from, 1);
      arr.insert(i, [toY(w)]);
    });
    if (arr.length > want.length) arr.delete(want.length, arr.length - want.length);
    return;
  }
  const n = Math.min(arr.length, want.length);
  for (let i = 0; i < n; i++) syncItem(arr, i, want[i]);
  if (arr.length > want.length) arr.delete(want.length, arr.length - want.length);
  else if (want.length > n) arr.push(want.slice(n).map(toY));
}
