import type { Course } from "@courseforge/schema";
import type * as Y from "yjs";
import { readCourse, setCourseFields, updateBlock, updateLesson } from "./index.ts";

/** Fields that are never text: ids, links, file paths, enums. */
const SKIP = new Set(["id", "src", "url", "href", "lessonId", "blockId", "email", "kind", "variant", "lang", "type", "credit", "icon", "color", "markerColor", "background", "poster"]);

export interface FindOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
}

export function findPattern(find: string, o: FindOptions = {}): RegExp {
  const body = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, o.matchCase ? "gu" : "giu");
}

const plain = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");

/** Replace in text only, never inside HTML tags. Returns the new string and the number of matches. */
function swapText(v: string, re: RegExp, replace: string): [string, number] {
  let n = 0;
  // Rich text is HTML: the replacement goes in as text, escaped. Plain fields (titles) take it as is.
  if (/^\s*</.test(v)) replace = replace.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const out = v.replace(/(<[^>]*>)|([^<]+)/g, (_m, tag: string | undefined, text: string | undefined) =>
    tag ? tag : text!.replace(re, () => (n++, replace)),
  );
  return [out, n];
}

/** Walks every text value in a JSON value, replacing (or just counting, with replace === null). */
function walk(v: unknown, re: RegExp, replace: string | null, hit: (snippet: string) => void, key?: string): unknown {
  if (typeof v === "string") {
    if (SKIP.has(key ?? "")) return v;
    const [out, n] = swapText(v, re, replace ?? "$&");
    if (n) {
      const t = plain(v);
      re.lastIndex = 0;
      const m = re.exec(t);
      re.lastIndex = 0;
      const at = m?.index ?? 0;
      for (let i = 0; i < n; i++) hit((at > 30 ? "…" : "") + t.slice(Math.max(0, at - 30), at + 50).trim() + (t.length > at + 50 ? "…" : ""));
    }
    return replace === null ? v : out;
  }
  if (Array.isArray(v)) return v.map((x) => walk(x, re, replace, hit, key));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SKIP.has(k) ? x : walk(x, re, replace, hit, k)]));
  return v;
}

export interface FindHit {
  /** null = the course title. */
  lessonId: string | null;
  lessonTitle: string;
  /** null = the lesson title. */
  blockId: string | null;
  blockType?: string;
  count: number;
  snippet: string;
}

/** Every place the text appears: course title, lesson titles, and block content (one entry per block). */
export function findInCourse(course: Course, find: string, o: FindOptions = {}): FindHit[] {
  if (!find) return [];
  const re = findPattern(find, o);
  const hits: FindHit[] = [];
  const scan = (v: unknown, key: string | undefined, base: Omit<FindHit, "count" | "snippet">) => {
    let count = 0;
    let snippet = "";
    walk(v, re, null, (s) => (count++, (snippet ||= s)), key);
    if (count) hits.push({ ...base, count, snippet });
  };
  scan(course.title, "title", { lessonId: null, lessonTitle: course.title, blockId: null });
  for (const l of course.lessons) {
    scan(l.title, "title", { lessonId: l.id, lessonTitle: l.title, blockId: null });
    for (const b of l.blocks) scan(b.content, undefined, { lessonId: l.id, lessonTitle: l.title, blockId: b.id, blockType: b.type });
  }
  return hits;
}

/**
 * Replace text across the course (or only in `only`: a set of block ids, plus "lesson:<id>" and "course"
 * for titles). Ids, links and file paths are never touched. Returns the number of replacements.
 */
export function replaceInCourse(doc: Y.Doc, find: string, replace: string, o: FindOptions = {}, only?: ReadonlySet<string>): number {
  if (!find) return 0;
  const re = findPattern(find, o);
  const c = readCourse(doc);
  let total = 0;
  const count = () => total++;
  doc.transact(() => {
    if (!only || only.has("course")) {
      const title = walk(c.title, re, replace, count, "title") as string;
      if (title !== c.title) setCourseFields(doc, { title });
    }
    for (const l of c.lessons) {
      if (!only || only.has(`lesson:${l.id}`)) {
        const lt = walk(l.title, re, replace, count, "title") as string;
        if (lt !== l.title) updateLesson(doc, l.id, { title: lt });
      }
      for (const b of l.blocks) {
        if (only && !only.has(b.id)) continue;
        const content = walk(b.content, re, replace, count) as Record<string, unknown>;
        if (JSON.stringify(content) !== JSON.stringify(b.content)) updateBlock(doc, b.id, { content });
      }
    }
  });
  return total;
}
