import { hasMarkup } from "./text-style.ts";
import type { z } from "zod";
import { Course } from "./course.ts";
import { DEFAULT_LABELS, LABEL_KEYS } from "./labels-all.ts";
import { INLINE_TEXT_MARK, PLAIN_TEXT_MARK, RICH_TEXT_MARK } from "./primitives.ts";

/*
 * Translation units: every piece of learner-facing text in a course, found by
 * walking the schema next to the document (a field is text when its schema is
 * PlainText or RichText; ids, URLs, code and enum values never are). Each unit
 * gets an id built from the ids around it, e.g.
 *   lessons[l1].blocks[b2].content.items[i3].text
 * so it still finds its field after lessons and blocks are reordered.
 * The player's own labels are units too (labels.startCourse …).
 */

export type TextKind = "plain" | "rich";
export interface TextUnit {
  id: string;
  kind: TextKind;
  text: string;
}

type AnySchema = z.ZodType & { _zod: { def: Record<string, unknown> & { type: string } } };
const def = (s: AnySchema) => s._zod.def as Record<string, any> & { type: string };

function textKind(s: AnySchema, value: string): TextKind | null {
  const checks = (def(s).checks ?? []) as AnySchema[];
  for (const c of checks) {
    const fn = def(c).fn;
    if (fn === RICH_TEXT_MARK) return "rich";
    if (fn === PLAIN_TEXT_MARK) return "plain";
    if (fn === INLINE_TEXT_MARK) return hasMarkup(value) ? "rich" : "plain";
  }
  return null;
}

function unwrap(s: AnySchema): AnySchema {
  const d = def(s);
  if (["optional", "nullable", "default", "prefault", "catch", "readonly", "nonoptional", "success"].includes(d.type)) return unwrap(d.innerType);
  if (d.type === "pipe") return unwrap(d.in);
  if (d.type === "lazy") return unwrap(d.getter());
  return s;
}

function pickOption(s: AnySchema, value: unknown): AnySchema | undefined {
  const d = def(s);
  const options = d.options as AnySchema[];
  if (d.discriminator && value && typeof value === "object") {
    const tag = (value as Record<string, unknown>)[d.discriminator];
    return options.find((o) => {
      const f = unwrap(def(unwrap(o)).shape?.[d.discriminator]);
      const v = f && def(f).values;
      return Array.isArray(v) ? v.includes(tag) : false;
    });
  }
  return options.find((o) => o.safeParse(value).success);
}

const seg = (key: string | number) => (typeof key === "number" ? `[${key}]` : /^[A-Za-z_]\w*$/.test(key) ? `.${key}` : `[${JSON.stringify(key)}]`);

/** Visit every text field; `fn` returns a replacement or undefined. Returns the (possibly new) value. */
function mapText(schema: AnySchema, value: unknown, path: string, fn: (id: string, kind: TextKind, text: string) => string | undefined): unknown {
  if (value === undefined || value === null) return value;
  const s = unwrap(schema);
  const d = def(s);
  switch (d.type) {
    case "string": {
      const kind = typeof value === "string" ? textKind(s, value) : null;
      if (!kind || (value as string) === "") return value;
      return fn(path.replace(/^\./, ""), kind, value as string) ?? value;
    }
    case "object": {
      if (typeof value !== "object") return value;
      let out: Record<string, unknown> | undefined;
      for (const [k, field] of Object.entries(d.shape as Record<string, AnySchema>)) {
        const v = (value as Record<string, unknown>)[k];
        if (v === undefined) continue;
        const nv = mapText(field, v, path + seg(k), fn);
        if (nv !== v) (out ??= { ...(value as object) } as Record<string, unknown>)[k] = nv;
      }
      return out ?? value;
    }
    case "array": {
      if (!Array.isArray(value)) return value;
      let changed = false;
      const next = value.map((item, i) => {
        const id = item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string" ? (item as { id: string }).id : undefined;
        const nv = mapText(d.element, item, path + (id ? `[${id}]` : `[${i}]`), fn);
        if (nv !== item) changed = true;
        return nv;
      });
      return changed ? next : value;
    }
    case "record": {
      if (typeof value !== "object") return value;
      let out: Record<string, unknown> | undefined;
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        const nv = mapText(d.valueType, v, path + seg(k), fn);
        if (nv !== v) (out ??= { ...(value as object) } as Record<string, unknown>)[k] = nv;
      }
      return out ?? value;
    }
    case "union": {
      const o = pickOption(s, value);
      return o ? mapText(o, value, path, fn) : value;
    }
    case "intersection":
      return mapText(d.right, mapText(d.left, value, path, fn), path, fn);
    default:
      return value;
  }
}

const CourseSchema = Course as unknown as AnySchema;

/**
 * All translatable text, in reading order. The course's labels come last: every
 * player label (the course's override, else the English default) unless
 * `labels` is false.
 */
export function extractText(course: Course, { labels = true } = {}): TextUnit[] {
  const units: TextUnit[] = [];
  const { labels: own, ...rest } = course;
  mapText(CourseSchema, rest, "", (id, kind, text) => void units.push({ id, kind, text }));
  if (labels) for (const k of LABEL_KEYS) units.push({ id: `labels.${k}`, kind: "plain", text: own?.[k] || DEFAULT_LABELS[k] });
  return units;
}

/** The course with translated text put back (units not in `texts` keep their text). */
export function applyText(course: Course, texts: Map<string, string> | Record<string, string>): Course {
  const get = texts instanceof Map ? (id: string) => texts.get(id) : (id: string) => texts[id];
  const { labels: own, ...rest } = course;
  const next = mapText(CourseSchema, rest, "", (id) => get(id)) as Omit<Course, "labels">;
  const labels: Record<string, string> = { ...own };
  for (const k of LABEL_KEYS) {
    const v = get(`labels.${k}`);
    if (v !== undefined && v !== "") labels[k] = v;
  }
  return { ...next, labels } as Course;
}
