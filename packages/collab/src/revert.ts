import { Course } from "@carmia/schema";
import type * as Y from "yjs";
import { root } from "./index.ts";
import { type Obj, isObj, same, syncMap } from "./reconcile.ts";

/**
 * Taking back one change to a course later on, when people may have gone on working. A change is kept as the parts it
 * touched, before and after. Undoing it puts back what still reads as the change left it; whatever someone has changed
 * since stays theirs.
 */
export interface CourseChange {
  before: Obj;
  after: Obj;
}

type Item = Obj & { id: string };
const keyed = (v: unknown): v is Item[] => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === "string") && new Set(v.map((x) => x.id)).size === v.length;
const byId = (items: Item[]) => new Map(items.map((x) => [x.id, x]));

/** Both sides without what they have in common: things in lists keep their id, so their order is still known. */
function trim(before: unknown, after: unknown): [unknown, unknown] {
  if (isObj(before) && isObj(after)) {
    const [b, a]: [Obj, Obj] = [{}, {}];
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (k !== "id" && same(before[k], after[k])) continue;
      const [x, y] = k === "id" ? [before[k], after[k]] : trim(before[k], after[k]);
      if (x !== undefined) b[k] = x;
      if (y !== undefined) a[k] = y;
    }
    return [b, a];
  }
  if (keyed(before) && keyed(after)) {
    const [was, is] = [byId(before), byId(after)];
    const pairs = new Map(before.filter((x) => is.has(x.id)).map((x) => [x.id, trim(x, is.get(x.id))]));
    return [before.map((x) => pairs.get(x.id)?.[0] ?? x), after.map((x) => (was.has(x.id) ? pairs.get(x.id)![1] : x))];
  }
  return [before, after];
}

/** What a change did, from the course as it was and as it became; null if nothing changed. */
export function changeBetween(before: Obj, after: Obj): CourseChange | null {
  if (same(before, after)) return null;
  const [b, a] = trim(before, after) as [Obj, Obj];
  return { before: b, after: a };
}

/** Where each block of a course is. A block that moved to another lesson is the same block. */
function blocksOf(course: Obj) {
  const out = new Map<string, { lesson: string; block: Item }>();
  for (const l of keyed(course.lessons) ? course.lessons : []) for (const b of keyed(l.blocks) ? l.blocks : []) out.set(b.id, { lesson: l.id, block: b });
  return out;
}

/** The course as it would be without the change, and how many places keep what someone has done to them since. */
export function withoutChange(now: Obj, { before, after }: CourseChange): { course: Obj; kept: number } {
  let kept = 0;
  const [was, is, at] = [blocksOf(before), blocksOf(after), blocksOf(now)];
  const lessonsAfter = new Set((keyed(now.lessons) ? now.lessons : []).map((l) => l.id));
  for (const l of keyed(before.lessons) ? before.lessons : []) if (!(keyed(after.lessons) ? after.lessons : []).some((x) => x.id === l.id)) lessonsAfter.add(l.id);
  /** Blocks the change moved to another lesson, which go back to theirs with anything done to them since. */
  const home = (id: string) => {
    const [from, to, cur] = [was.get(id), is.get(id), at.get(id)];
    return from && to && cur && from.lesson !== to.lesson && cur.lesson === to.lesson && lessonsAfter.has(from.lesson) ? { from, to, cur } : null;
  };

  const back = (cur: unknown, b: unknown, a: unknown): unknown => {
    if (same(b, a)) return cur;
    if (same(cur, b)) return cur; // someone has already put it back
    if (isObj(cur) && isObj(b) && isObj(a)) {
      const out: Obj = { ...cur };
      for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
        const v = back(cur[k], b[k], a[k]);
        if (v === undefined) delete out[k];
        else out[k] = v;
      }
      return out;
    }
    if (keyed(cur) && keyed(b) && keyed(a)) return list(cur, b, a);
    if (same(cur, a)) return b;
    if (Array.isArray(cur) && Array.isArray(b) && Array.isArray(a) && cur.length === b.length && b.length === a.length) return cur.map((x, i) => back(x, b[i], a[i]));
    kept++;
    return cur;
  };

  /** Something the change took away, as it was; its blocks that live on elsewhere come back with what's new in them. */
  const restored = (v: unknown): unknown => {
    if (isObj(v) && keyed(v.blocks)) return { ...v, blocks: v.blocks.filter((x) => !at.has(x.id) || home(x.id)).map((x) => moved(x)) };
    return v;
  };
  const moved = (x: Item): Item => {
    const h = home(x.id);
    return h ? (back(h.cur.block, h.from.block, h.to.block) as Item) : x;
  };

  /** A lesson without the blocks that go back to where they were. */
  const emptied = (x: Item): Item => (keyed(x.blocks) ? { ...x, blocks: x.blocks.filter((k) => !home(k.id)) } : x);

  const list = (cur: Item[], b: Item[], a: Item[]): Item[] => {
    const [wasHere, isHere, here] = [byId(b), byId(a), byId(cur)];
    let out: Item[] = [];
    for (const x of cur) {
      const [w, i] = [wasHere.get(x.id), isHere.get(x.id)];
      if (i && !w) {
        // The change put it here. A block that came from another lesson goes back there, if it can.
        if (home(x.id)) continue;
        const left = emptied(x);
        const cameFrom = was.has(x.id) || (keyed(left.blocks) && left.blocks.some((k) => was.has(k.id)));
        if (!cameFrom && same(left, emptied(i))) continue;
        kept++;
        out.push(left);
      } else out.push(w && i ? (back(x, w, i) as Item) : x);
    }
    // Moved within the list by the change, and nobody has rearranged it since: the old order again.
    const common = (ids: Item[]) => ids.filter((x) => wasHere.has(x.id) && isHere.has(x.id) && here.has(x.id)).map((x) => x.id);
    const [old, made, current] = [common(b), common(a), common(cur)];
    if (!same(old, made)) {
      if (same(current, made)) {
        const items = byId(out);
        const queue = old.map((id) => items.get(id)!);
        const moving = new Set(old);
        out = out.map((x) => (moving.has(x.id) ? queue.shift()! : x));
      } else if (!same(current, old)) kept++;
    }
    // Taken away by the change: back after whatever came before it.
    b.forEach((x, n) => {
      if (isHere.has(x.id) || here.has(x.id)) return;
      if (at.has(x.id) && !home(x.id)) return void kept++; // someone has moved it on
      const prev = b.slice(0, n).reverse().find((p) => out.some((o) => o.id === p.id));
      const next = prev ? out.findIndex((o) => o.id === prev.id) + 1 : 0;
      out.splice(next, 0, restored(moved(x)) as Item);
    });
    return out;
  };

  return { course: back(now, before, after) as Obj, kept };
}

/**
 * Take a change back in a live course, as one edit (one undo step where it's done). Returns whether anything changed
 * and how many places were left because someone has changed them since. Throws, changing nothing, if the course
 * wouldn't be a valid one without it.
 */
export function revertChange(doc: Y.Doc, change: CourseChange): { changed: boolean; kept: number } {
  const now = root(doc).toJSON() as Obj;
  const { course, kept } = withoutChange(now, change);
  if (same(course, now)) return { changed: false, kept };
  if (!Course.safeParse(course).success) throw new Error("The course has changed too much since for this to be undone.");
  doc.transact(() => syncMap(root(doc), course));
  return { changed: true, kept };
}

const plain = (v: unknown) => (typeof v === "string" ? v.replace(/<[^>]+>/g, "").trim().slice(0, 60) : "");
const some = (n: number, one: string) => (n === 1 ? `a ${one}` : `${n} ${one}s`);

/** A change in a few words, for the person deciding whether to undo it: “Changed 2 blocks in “Welcome””. */
export function describeChange({ before, after }: CourseChange, now?: Obj): string {
  const [b, a] = [keyed(before.lessons) ? before.lessons : [], keyed(after.lessons) ? after.lessons : []];
  const [wasL, isL] = [byId(b), byId(a)];
  const titles = byId(now && keyed(now.lessons) ? now.lessons : []);
  const title = (l: Item) => plain(titles.get(l.id)?.title) || plain(l.title);
  const parts: string[] = [];
  const lessons = (verb: string, ls: Item[]) => ls.length && parts.push(ls.length === 1 && plain(ls[0]!.title) ? `${verb} the lesson “${plain(ls[0]!.title)}”` : `${verb} ${some(ls.length, "lesson")}`);
  lessons("deleted", b.filter((l) => !isL.has(l.id)));
  lessons("added", a.filter((l) => !wasL.has(l.id)));
  const [was, is] = [blocksOf(before), blocksOf(after)];
  const shared = (l: string) => wasL.has(l) && isL.has(l);
  const latest = blocksOf(now ?? {});
  /** The block's own heading or first words, if it has any. */
  const called = ({ block }: { block: Item }) => {
    for (const c of [latest.get(block.id)?.block.content, block.content]) if (isObj(c)) for (const k of ["heading", "title", "question", "text", "body", "caption"]) if (plain(c[k])) return plain(c[k]);
    return "";
  };
  const blocks = (verb: string, ids: { lesson: string; block: Item }[]) => {
    if (!ids.length) return;
    const where = new Set(ids.map((x) => x.lesson));
    const name = where.size === 1 ? title({ ...isL.get([...where][0]!), id: [...where][0]! }) : "";
    const one = ids.length === 1 ? called(ids[0]!) : "";
    parts.push(`${verb} ${one ? `the block “${one}”` : some(ids.length, "block")}${name ? ` ${verb === "moved" ? "to" : "in"} “${name}”` : where.size > 1 ? ` in ${where.size} lessons` : ""}`);
  };
  blocks("deleted", [...was].filter(([id, x]) => !is.has(id) && shared(x.lesson)).map(([, x]) => x));
  blocks("added", [...is].filter(([id, x]) => !was.has(id) && shared(x.lesson)).map(([, x]) => x));
  blocks("moved", [...is].filter(([id, x]) => was.has(id) && was.get(id)!.lesson !== x.lesson).map(([, x]) => x));
  blocks("changed", [...is].filter(([id, x]) => was.has(id) && was.get(id)!.lesson === x.lesson && !same(was.get(id)!.block, x.block)).map(([, x]) => x));
  const own = a.filter((l) => wasL.has(l.id) && Object.keys({ ...l, ...wasL.get(l.id) }).some((k) => k !== "blocks" && k !== "id" && !same(l[k], wasL.get(l.id)![k])));
  if (own.length === 1 && own[0]!.quiz !== undefined) parts.push(`changed the quiz${title(own[0]!) ? ` “${title(own[0]!)}”` : ""}`);
  else if (own.length) parts.push(`changed ${own.length === 1 && title(own[0]!) ? `the lesson “${title(own[0]!)}”` : some(own.length, "lesson")}`);
  const reordered = (x: Item[], y: Item[]) => !same(x.filter((i) => byId(y).has(i.id)).map((i) => i.id), y.filter((i) => byId(x).has(i.id)).map((i) => i.id));
  if (reordered(b, a)) parts.push("reordered the lessons");
  else if (!parts.length && a.some((l) => { const w = wasL.get(l.id); return w && keyed(w.blocks) && keyed(l.blocks) && reordered(w.blocks, l.blocks); })) parts.push("reordered blocks");
  const NAMES: Record<string, string> = { title: "the course title", theme: "the theme", banks: "the question banks", glossary: "the glossary", footnotes: "the footnotes", phrases: "the phrases in other languages", cover: "the cover" };
  const fields = new Set([...Object.keys(before), ...Object.keys(after)].filter((k) => k !== "lessons" && k !== "id"));
  for (const k of fields) if (NAMES[k]) parts.push(`changed ${NAMES[k]}`);
  if ([...fields].some((k) => !NAMES[k])) parts.push("changed the course settings");
  const say = parts.length > 3 ? [...parts.slice(0, 2), `${parts.length - 2} more changes`] : parts;
  const text = say.length > 1 ? `${say.slice(0, -1).join(", ")} and ${say.at(-1)}` : (say[0] ?? "changed the course");
  return text[0]!.toUpperCase() + text.slice(1);
}
