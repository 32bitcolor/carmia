/**
 * Creating new list items in the generated inspector. Pure (no React) so it
 * can be unit-tested against every block schema.
 */
export interface ItemSchema {
  type?: string | string[];
  description?: string;
  enum?: string[];
  properties?: Record<string, ItemSchema>;
  required?: string[];
  items?: ItemSchema;
  minItems?: number;
  minimum?: number;
  pattern?: string;
  default?: unknown;
}

import { starterQuestion } from "@courseforge/schema";

const newId = () => Math.random().toString(36).slice(2, 10);
const PLACEHOLDER_IMAGE = { src: "/golden/valley.jpg", alt: "", focal: { x: 0.5, y: 0.5 } };
const isMedia = (s: ItemSchema) => s.type === "object" && !!s.properties?.src && !!s.properties?.focal;
const isRich = (s: ItemSchema) => (s as { "x-cf-rich"?: boolean })["x-cf-rich"] === true || (s.description?.startsWith("Restricted HTML") ?? false);

/** A minimal valid value for a schema node (used when there's no item to copy). */
export function fromSchema(s: ItemSchema, key?: string): unknown {
  if (key === "id") return newId();
  if (s.default !== undefined) return structuredClone(s.default);
  if (isMedia(s)) return { ...PLACEHOLDER_IMAGE };
  if (s.enum) return s.enum[0];
  // A new colour in a colour list starts as a mid blue that passes 3:1 on white.
  if (s.pattern === "^#[0-9a-fA-F]{6}$") return "#2f6fb3";
  switch (s.type) {
    case "object": {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(s.properties ?? {})) {
        // Optional fields stay absent unless they carry a default.
        if (!(s.required ?? []).includes(k) && v.default === undefined && k !== "id") continue;
        out[k] = fromSchema(v, k);
      }
      return out;
    }
    case "array":
      // A list with a minimum (e.g. a table row needs at least one cell) starts with that many items.
      return s.items ? Array.from({ length: s.minItems ?? 0 }, () => fromSchema(s.items!)) : [];
    case "number":
    case "integer":
      return Math.max(0, s.minimum ?? 0);
    case "boolean":
      return false;
    default:
      if (isRich(s)) return "<p>New item</p>";
      return key === "title" || key === "label" ? "New item" : "";
  }
}

/** A new list item: a copy of the last one (fresh ids, blanked text), or built from the schema. */
export function freshItem(template: unknown, schema: ItemSchema): unknown {
  // A question (in an interactive video, for example) starts from the same example a quiz uses: a minimal one isn't valid.
  const p = schema.properties;
  if (template === undefined && p?.kind && p.question && p.choices) return { ...(fromSchema(schema) as object), ...starterQuestion("single") };
  if (template === undefined) return fromSchema(schema);
  const walk = (v: unknown, key?: string): unknown => {
    if (key === "id") return newId();
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]));
    if (typeof v === "string" && (key === "title" || key === "label" || key === "text")) return key === "text" ? "<p>New item</p>" : "New item";
    if (key === "correct" && typeof v === "boolean") return false;
    return v;
  };
  return walk(template);
}

const TEXT_KEYS = ["text", "title", "label", "term", "name", "prompt", "body"];

/** The field a pasted line fills in a list item (Rise's bulk paste), or null if the list has no text field. */
export function pasteKey(schema: ItemSchema): string | null {
  const p = schema.properties ?? {};
  return TEXT_KEYS.find((k) => p[k] && (p[k]!.type === "string" || p[k]!.type === undefined) && !p[k]!.enum) ?? null;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** One new list item per non-empty line (leading bullets and numbers removed). */
export function itemsFromLines(text: string, template: unknown, schema: ItemSchema): unknown[] {
  const key = pasteKey(schema);
  if (!key) return [];
  const rich = isRich(schema.properties![key]!);
  return text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•▪◦]|\d+[.)]|[a-z][.)])\s+/i, "").trim())
    .filter(Boolean)
    .map((line) => {
      const item = freshItem(template, schema) as Record<string, unknown>;
      return { ...item, [key]: rich ? `<p>${escapeHtml(line)}</p>` : line.slice(0, 300) };
    });
}
