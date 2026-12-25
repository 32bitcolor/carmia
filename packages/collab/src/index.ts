/**
 * The course document as a Yjs CRDT.
 *
 * Shape: doc.getMap("course") mirrors the Course JSON exactly: objects are
 * Y.Map, arrays are Y.Array, everything else is a plain value. So reading is
 * just `toJSON()` + schema parse, and every editor (studio UI, MCP server,
 * importers) changes the course through the operations below, which validate
 * against the schema before writing. Concurrent edits to different fields or
 * blocks merge cleanly; the same field resolves last-writer-wins.
 */
import { Block, BlockDefaults, Course, Lesson, QuestionBank, QuizSettings, restyleToDefaults, withBlockDefaults, type BlockInput, type CourseInput, type FontFace } from "@carmia/schema";
import * as Y from "yjs";
import { syncMap } from "./reconcile.ts";

const ROOT = "course";

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/** Convert plain JSON to Yjs types (objects → Y.Map, arrays → Y.Array). */
export function toY(value: unknown): unknown {
  if (Array.isArray(value)) {
    const arr = new Y.Array();
    arr.push(value.map(toY));
    return arr;
  }
  if (value && typeof value === "object") {
    const map = new Y.Map();
    for (const [k, v] of Object.entries(value)) if (v !== undefined) map.set(k, toY(v));
    return map;
  }
  return value;
}

export function root(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap(ROOT);
}

/** Fill a fresh document from a course (validated first). */
export function initDoc(doc: Y.Doc, input: CourseInput): void {
  const course = Course.parse(input);
  doc.transact(() => {
    const r = root(doc);
    for (const k of [...r.keys()]) r.delete(k);
    for (const [k, v] of Object.entries(course)) if (v !== undefined) r.set(k, toY(v));
  });
}

export function createDocState(input: CourseInput): Uint8Array {
  const doc = new Y.Doc();
  initDoc(doc, input);
  return Y.encodeStateAsUpdate(doc);
}

/** Read the course out of a document. Throws if the document is invalid. */
export function readCourse(doc: Y.Doc): Course {
  return Course.parse(root(doc).toJSON());
}

/** Like readCourse but returns null instead of throwing (for live rendering mid-edit). */
export function tryReadCourse(doc: Y.Doc): Course | null {
  const r = Course.safeParse(root(doc).toJSON());
  return r.success ? r.data : null;
}

/**
 * A stored course, or null when it can't be read. For pages that go through many courses: one damaged course
 * mustn't take the others down with it.
 */
export function tryReadState(state: Uint8Array): Course | null {
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, state);
    return tryReadCourse(doc);
  } catch {
    return null;
  } finally {
    doc.destroy();
  }
}

/* ------------------------------------------------------------- locating */

function lessons(doc: Y.Doc): Y.Array<Y.Map<unknown>> {
  return root(doc).get("lessons") as Y.Array<Y.Map<unknown>>;
}

function indexById(arr: Y.Array<Y.Map<unknown>>, id: string): number {
  return arr.toArray().findIndex((m) => m.get("id") === id);
}

export function findLesson(doc: Y.Doc, lessonId: string): Y.Map<unknown> {
  const l = lessons(doc).toArray().find((m) => m.get("id") === lessonId);
  if (!l) throw new Error(`No lesson ${lessonId}`);
  return l;
}

export function findBlock(doc: Y.Doc, blockId: string): { lesson: Y.Map<unknown>; blocks: Y.Array<Y.Map<unknown>>; index: number; block: Y.Map<unknown> } {
  for (const lesson of lessons(doc).toArray()) {
    const blocks = lesson.get("blocks") as Y.Array<Y.Map<unknown>>;
    const index = indexById(blocks, blockId);
    if (index >= 0) return { lesson, blocks, index, block: blocks.get(index) };
  }
  throw new Error(`No block ${blockId}`);
}

/* ------------------------------------------------------------ operations */

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Deep-merge a JSON patch into a Y.Map (objects merge, arrays and values replace). */
function merge(map: Y.Map<unknown>, patch: Record<string, unknown>) {
  for (const [k, v] of Object.entries(patch)) {
    const cur = map.get(k);
    if (v === undefined || v === null) map.delete(k);
    else if (cur instanceof Y.Map && v && typeof v === "object" && !Array.isArray(v)) merge(cur, v as Record<string, unknown>);
    else map.set(k, toY(v));
  }
}

export function setCourseFields(doc: Y.Doc, patch: Partial<Pick<CourseInput, "title" | "description" | "format" | "cover" | "theme" | "navigation" | "lessonHeader" | "animateBlocks" | "author" | "authors" | "tracking" | "glossary" | "footnotes" | "phrases" | "locale" | "labels">>): void {
  const before = root(doc).toJSON();
  doc.transact(() => merge(root(doc), patch as Record<string, unknown>));
  assertValid(doc, before);
}

/** Bring the files of a font given to some words (those the course doesn't have yet). */
export function addTextFonts(doc: Y.Doc, faces: FontFace[]): void {
  const has = ((root(doc).toJSON() as Course).theme?.textFonts ?? []) as FontFace[];
  const next = [...has, ...faces.filter((f, i) => !has.some((x) => x.src === f.src) && faces.findIndex((x) => x.src === f.src) === i)];
  if (next.length > has.length) setCourseFields(doc, { theme: { textFonts: next.slice(0, 60) } });
}

/** Replace the whole theme (applying a brand kit leaves no stale overrides behind), plus cover fields. */
export function replaceTheme(doc: Y.Doc, theme: CourseInput["theme"], cover?: Partial<NonNullable<CourseInput["cover"]>>): void {
  const before = root(doc).toJSON();
  // The text size is the course's own setting: changing preset or brand kit keeps it.
  const kept = (before.theme as { textSize?: string } | undefined)?.textSize;
  if (theme && kept && kept !== "standard" && (!theme.textSize || theme.textSize === "standard")) theme = { ...theme, textSize: kept as typeof theme.textSize };
  // So are the fonts given to words in its text.
  const fonts = (before.theme as { textFonts?: FontFace[] } | undefined)?.textFonts;
  if (theme && fonts?.length && !theme.textFonts) theme = { ...theme, textFonts: fonts };
  doc.transact(() => {
    root(doc).set("theme", toY(theme));
    if (cover) merge(root(doc), { cover });
  });
  assertValid(doc, before);
}

export function addLesson(doc: Y.Doc, lesson: { title: string; id?: string; description?: string; type?: "lesson" | "quiz"; quiz?: unknown; section?: string }, index?: number): string {
  const id = lesson.id ?? newId();
  const quiz = lesson.type === "quiz" ? QuizSettings.parse(lesson.quiz ?? {}) : undefined;
  const value = { id, type: lesson.type ?? "lesson", title: lesson.title, ...(lesson.section && { section: lesson.section }), description: lesson.description, header: { style: "plain" }, blocks: [], ...(quiz && { quiz }) } satisfies Partial<Lesson>;
  doc.transact(() => {
    const arr = lessons(doc);
    arr.insert(Math.min(index ?? arr.length, arr.length), [toY(value) as Y.Map<unknown>]);
  });
  return id;
}

export function updateLesson(doc: Y.Doc, lessonId: string, patch: { title?: string; description?: string; header?: Lesson["header"]; section?: string | null; authorId?: string | null }): void {
  const before = root(doc).toJSON();
  doc.transact(() => merge(findLesson(doc, lessonId), patch));
  assertValid(doc, before);
}

/** Where a lesson is. Throws for an id that isn't there: -1 would reach another lesson instead. */
function lessonIndex(doc: Y.Doc, lessonId: string): number {
  const i = indexById(lessons(doc), lessonId);
  if (i < 0) throw new Error(`No lesson ${lessonId}`);
  return i;
}

export function deleteLesson(doc: Y.Doc, lessonId: string): void {
  const arr = lessons(doc);
  const at = lessonIndex(doc, lessonId);
  if (arr.length <= 1) throw new Error("A course needs at least one lesson");
  doc.transact(() => arr.delete(at, 1));
}

export function moveLesson(doc: Y.Doc, lessonId: string, toIndex: number): void {
  const arr = lessons(doc);
  const from = lessonIndex(doc, lessonId);
  const json = arr.get(from).toJSON();
  doc.transact(() => {
    arr.delete(from, 1);
    arr.insert(Math.max(0, Math.min(toIndex, arr.length)), [toY(json) as Y.Map<unknown>]);
  });
}

/** Copy a lesson (with fresh lesson and block ids) right after the original. Returns the new lesson id. */
export function duplicateLesson(doc: Y.Doc, lessonId: string): string {
  const arr = lessons(doc);
  const from = lessonIndex(doc, lessonId);
  const json = arr.get(from).toJSON() as Lesson;
  const id = newId();
  const copy = { ...json, id, title: `${json.title} (copy)`, blocks: json.blocks.map((b) => ({ ...b, id: newId() })) };
  doc.transact(() => arr.insert(from + 1, [toY(copy) as Y.Map<unknown>]));
  return id;
}

/** Insert a block (validated, defaults filled). Returns its id. */
/**
 * Add a block. `defaults`: apply the course's block defaults for its type. "replace" for a starter block from
 * the editor (its variant is a placeholder), "fill" for a block someone described (their variant and style win).
 */
export function addBlock(doc: Y.Doc, lessonId: string, block: Omit<BlockInput, "id"> & { id?: string }, index?: number, defaults?: "replace" | "fill"): string {
  if (defaults) block = withBlockDefaults(block, readBlockDefaults(doc), defaults);
  // Block ids are unique across the course: a clashing id (e.g. from pasted or templated content) gets a fresh one.
  const taken = block.id !== undefined && lessons(doc).toArray().some((l) => (l.get("blocks") as Y.Array<Y.Map<unknown>>).toArray().some((b) => b.get("id") === block.id));
  const parsed = Block.parse({ ...block, id: block.id === undefined || taken ? newId() : block.id });
  doc.transact(() => {
    const blocks = findLesson(doc, lessonId).get("blocks") as Y.Array<Y.Map<unknown>>;
    blocks.insert(Math.min(index ?? blocks.length, blocks.length), [toY(parsed) as Y.Map<unknown>]);
  });
  return parsed.id;
}

export function readBlockDefaults(doc: Y.Doc): BlockDefaults | undefined {
  const d = root(doc).get("blockDefaults");
  return d instanceof Y.Map ? (d.toJSON() as BlockDefaults) : undefined;
}

/**
 * Replace the course's block defaults. `applyTo`: block types whose existing blocks take their new defaults
 * too. One transaction, so a single undo reverts it all. Returns how many blocks changed.
 */
export function setBlockDefaults(doc: Y.Doc, defaults: BlockDefaults, applyTo: string[] = []): number {
  const clean = BlockDefaults.parse(Object.fromEntries(Object.entries(defaults).filter(([, d]) => d)));
  const before = root(doc).toJSON();
  let changed = 0;
  doc.transact(() => {
    if (Object.keys(clean).length) root(doc).set("blockDefaults", toY(clean));
    else root(doc).delete("blockDefaults");
    for (const l of lessons(doc).toArray())
      for (const b of (l.get("blocks") as Y.Array<Y.Map<unknown>>).toArray()) {
        const type = b.get("type") as string;
        if (!applyTo.includes(type) || !clean[type]) continue;
        const now = b.toJSON() as { type: string; variant?: string; style?: Record<string, unknown> };
        const next = restyleToDefaults(now, clean);
        merge(b, { ...(next.variant !== undefined && { variant: next.variant }), style: next.style ?? {} });
        changed++;
      }
  });
  assertValid(doc, before);
  return changed;
}

/** Patch a block's variant, style or content. Rejected (and rolled back) if the result is invalid. */
export function updateBlock(doc: Y.Doc, blockId: string, patch: { variant?: string; style?: Record<string, unknown>; content?: Record<string, unknown>; narration?: Record<string, unknown> | null; notes?: string | null }): void {
  mutateBlock(doc, blockId, (block) => merge(block, patch));
}

type Path = (string | number)[];

/** Walk a path of keys/indices from a block's Y.Map to the container holding the last segment. */
function walk(block: Y.Map<unknown>, path: Path): { parent: Y.Map<unknown> | Y.Array<unknown>; key: string | number } {
  let node: unknown = block;
  for (const seg of path.slice(0, -1)) {
    if (node instanceof Y.Map) {
      if (!node.has(String(seg))) node.set(String(seg), new Y.Map());
      node = node.get(String(seg));
    } else if (node instanceof Y.Array) node = node.get(Number(seg));
    else throw new Error(`Bad path ${path.join(".")}`);
  }
  if (!(node instanceof Y.Map) && !(node instanceof Y.Array)) throw new Error(`Bad path ${path.join(".")}`);
  return { parent: node, key: path[path.length - 1]! };
}

/** Run a mutation on one block; roll back and throw if the block no longer validates. */
export function mutateBlock(doc: Y.Doc, blockId: string, fn: (block: Y.Map<unknown>) => void) {
  const { block } = findBlock(doc, blockId);
  const before = block.toJSON();
  doc.transact(() => fn(block));
  const r = Block.safeParse(block.toJSON());
  if (!r.success) {
    doc.transact(() => syncMap(block, before));
    throw new Error(`Invalid block update: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
}

/**
 * Set one field inside a block, e.g. ["content", "items", 2, "title"].
 * `undefined` removes the field. This is what inline editing calls on every keystroke batch.
 */
export function setBlockField(doc: Y.Doc, blockId: string, path: Path, value: unknown): void {
  mutateBlock(doc, blockId, (block) => {
    const { parent, key } = walk(block, path);
    if (parent instanceof Y.Map) {
      if (value === undefined) parent.delete(String(key));
      else if (parent.get(String(key)) !== value) parent.set(String(key), toY(value));
    } else {
      const i = Number(key);
      parent.delete(i, 1);
      parent.insert(i, [toY(value)]);
    }
  });
}

/** Insert, remove or move an element of an array field (items, choices, columns). */
export function editBlockArray(
  doc: Y.Doc,
  blockId: string,
  path: Path,
  op: { insert: unknown; at?: number } | { remove: number } | { move: number; to: number },
): void {
  mutateBlock(doc, blockId, (block) => {
    const { parent, key } = walk(block, [...path, 0]);
    void key;
    if (!(parent instanceof Y.Array)) throw new Error(`${path.join(".")} is not a list`);
    if ("insert" in op) parent.insert(Math.min(op.at ?? parent.length, parent.length), [toY(op.insert)]);
    else if ("remove" in op) parent.delete(op.remove, 1);
    else {
      const json = (parent.get(op.move) as { toJSON?: () => unknown })?.toJSON?.() ?? parent.get(op.move);
      parent.delete(op.move, 1);
      parent.insert(Math.max(0, Math.min(op.to, parent.length)), [toY(json)]);
    }
  });
}

export function deleteBlock(doc: Y.Doc, blockId: string): void {
  const { blocks, index } = findBlock(doc, blockId);
  doc.transact(() => blocks.delete(index, 1));
}

/** Move a block within or across lessons. */
export function moveBlock(doc: Y.Doc, blockId: string, toLessonId: string, toIndex: number): void {
  const { blocks, index, block } = findBlock(doc, blockId);
  const json = block.toJSON();
  doc.transact(() => {
    blocks.delete(index, 1);
    const target = findLesson(doc, toLessonId).get("blocks") as Y.Array<Y.Map<unknown>>;
    target.insert(Math.max(0, Math.min(toIndex, target.length)), [toY(json) as Y.Map<unknown>]);
  });
}

export function duplicateBlock(doc: Y.Doc, blockId: string): string {
  const { lesson, index, block } = findBlock(doc, blockId);
  const json = block.toJSON() as BlockInput;
  return addBlock(doc, lesson.get("id") as string, { ...json, id: undefined }, index + 1);
}

/** Run a mutation on a lesson or bank map; roll back and throw if it no longer validates against `schema`. */
function mutateNode(doc: Y.Doc, node: Y.Map<unknown>, schema: { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, fn: (node: Y.Map<unknown>) => void) {
  const before = node.toJSON();
  doc.transact(() => fn(node));
  const r = schema.safeParse(node.toJSON());
  if (!r.success) {
    doc.transact(() => syncMap(node, before));
    throw new Error(`Invalid update: ${r.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
}

function setAt(node: Y.Map<unknown>, path: Path, value: unknown) {
  const { parent, key } = walk(node, path);
  if (parent instanceof Y.Map) {
    if (value === undefined) parent.delete(String(key));
    else if (parent.get(String(key)) !== value) parent.set(String(key), toY(value));
  } else {
    const i = Number(key);
    parent.delete(i, 1);
    parent.insert(i, [toY(value)]);
  }
}

type ArrayOp = { insert: unknown; at?: number } | { remove: number } | { move: number; to: number };
function arrayAt(node: Y.Map<unknown>, path: Path, op: ArrayOp) {
  let parent: unknown = node;
  for (const seg of path) {
    if (parent instanceof Y.Map) {
      if (!parent.has(String(seg))) parent.set(String(seg), new Y.Array());
      parent = parent.get(String(seg));
    } else if (parent instanceof Y.Array) parent = parent.get(Number(seg));
  }
  if (!(parent instanceof Y.Array)) throw new Error(`${path.join(".")} is not a list`);
  if ("insert" in op) parent.insert(Math.min(op.at ?? parent.length, parent.length), [toY(op.insert)]);
  else if ("remove" in op) parent.delete(op.remove, 1);
  else {
    const json = (parent.get(op.move) as { toJSON?: () => unknown })?.toJSON?.() ?? parent.get(op.move);
    parent.delete(op.move, 1);
    parent.insert(Math.max(0, Math.min(op.to, parent.length)), [toY(json)]);
  }
}

/** Set a field inside a lesson, e.g. ["quiz", "questions", 0, "question"]. `undefined` removes it. */
export function setLessonField(doc: Y.Doc, lessonId: string, path: Path, value: unknown): void {
  mutateNode(doc, findLesson(doc, lessonId), Lesson, (n) => setAt(n, path, value));
}
export function editLessonArray(doc: Y.Doc, lessonId: string, path: Path, op: ArrayOp): void {
  mutateNode(doc, findLesson(doc, lessonId), Lesson, (n) => arrayAt(n, path, op));
}

function banks(doc: Y.Doc): Y.Array<Y.Map<unknown>> {
  const r = root(doc);
  if (!(r.get("banks") instanceof Y.Array)) doc.transact(() => r.set("banks", new Y.Array()));
  return r.get("banks") as Y.Array<Y.Map<unknown>>;
}
export function addBank(doc: Y.Doc, bank: { title: string; id?: string; questions?: unknown[]; libraryId?: string; libraryVersion?: number }): string {
  const id = bank.id ?? newId();
  const value = QuestionBank.parse({ id, title: bank.title, questions: bank.questions ?? [], libraryId: bank.libraryId, libraryVersion: bank.libraryVersion });
  doc.transact(() => banks(doc).push([toY(value) as Y.Map<unknown>]));
  return id;
}
function bankIndex(doc: Y.Doc, bankId: string): number {
  const i = indexById(banks(doc), bankId);
  if (i < 0) throw new Error(`No question bank ${bankId}`);
  return i;
}
export function findBank(doc: Y.Doc, bankId: string): Y.Map<unknown> {
  return banks(doc).get(bankIndex(doc, bankId));
}
export function deleteBank(doc: Y.Doc, bankId: string): void {
  const i = bankIndex(doc, bankId);
  doc.transact(() => banks(doc).delete(i, 1));
}
export function setBankField(doc: Y.Doc, bankId: string, path: Path, value: unknown): void {
  mutateNode(doc, banks(doc).get(bankIndex(doc, bankId)), QuestionBank, (n) => setAt(n, path, value));
}
export function editBankArray(doc: Y.Doc, bankId: string, path: Path, op: ArrayOp): void {
  mutateNode(doc, banks(doc).get(bankIndex(doc, bankId)), QuestionBank, (n) => arrayAt(n, path, op));
}

/* Course-level lists edited in place (glossary, footnotes, phrases in other languages). Validated against the whole course. */
const COURSE_LISTS = new Set(["glossary", "footnotes", "phrases"]);
function courseList(doc: Y.Doc, path: Path) {
  if (!COURSE_LISTS.has(String(path[0]))) throw new Error(`${path[0]} can't be edited this way`);
  const r = root(doc);
  if (!(r.get(String(path[0])) instanceof Y.Array)) doc.transact(() => r.set(String(path[0]), new Y.Array()));
}
/** Set a field in a course-level list, e.g. ["glossary", 2, "definition"]. */
export function setCourseField(doc: Y.Doc, path: Path, value: unknown): void {
  courseList(doc, path);
  const before = root(doc).toJSON();
  doc.transact(() => setAt(root(doc), path, value));
  assertValid(doc, before);
}
/** Insert, remove or move an item in a course-level list (path ["glossary"], ["footnotes"] or ["phrases"]). */
export function editCourseArray(doc: Y.Doc, path: Path, op: ArrayOp): void {
  courseList(doc, path);
  const before = root(doc).toJSON();
  doc.transact(() => arrayAt(root(doc), path, op));
  assertValid(doc, before);
}

/** Roll back a course-level change that made the document invalid: only what changed, so co-editors keep their work. */
function assertValid(doc: Y.Doc, before: Record<string, Json | unknown>) {
  const r = Course.safeParse(root(doc).toJSON());
  if (r.success) return;
  doc.transact(() => syncMap(root(doc), before));
  throw new Error(`Invalid change: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
}

/**
 * Run several changes as one: co-editors see them arrive together, and if any of them fails, none stays. What `fn`
 * returns is returned; what it throws is thrown once the document is back as it was.
 */
export function atomic<T>(doc: Y.Doc, fn: () => T): T {
  const before = root(doc).toJSON();
  let result: { value: T } | { error: unknown } | undefined;
  doc.transact(() => {
    try {
      result = { value: fn() };
    } catch (error) {
      syncMap(root(doc), before);
      result = { error };
    }
  });
  if (!result || "error" in result) throw result?.error;
  return result.value;
}

export { Y };
export * from "./find-replace.ts";
export * from "./manage-blocks.ts";
export * from "./table.ts";
export * from "./edit-fields.ts";
export * from "./pictures.ts";
export * from "./block-clipboard.ts";
export * from "./deck.ts";
export { reconcileDoc, syncMap } from "./reconcile.ts";
export * from "./revert.ts";
