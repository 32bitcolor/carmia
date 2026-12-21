import { extractText, type Course, type TextUnit } from "@carmia/schema";

/*
 * Reviewer text suggestions (Rise Review 360's "suggest an edit" for translations): a reviewer proposes new
 * wording for one text of a block, and the course team applies it with a click. Pure helpers shared by the
 * review room, the server and the tests.
 *
 * A text is a translation unit (packages/schema translate.ts), so a suggestion on a translated course applies
 * through the same path as an XLIFF import. Rich text is edited as plain lines, one per paragraph or list item,
 * and only when those carry no inline formatting (bold, links): the structure can't be broken from the review.
 */

export interface TextSuggestion {
  /** The translation unit id, e.g. lessons[l1].blocks[b2].content.body */
  unit: string;
  /** The text when the suggestion was made (HTML for rich text). */
  from: string;
  /** The suggested text (HTML for rich text). */
  to: string;
}

const LINE = /<(p|li|h[1-6]|blockquote)(\s[^>]*)?>([^<]*)<\/\1>/g;
const decode = (s: string) => s.replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
const encode = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The text as lines a reviewer can edit, or null when it has formatting a plain edit would lose. */
export function editableText(u: Pick<TextUnit, "kind" | "text">): string | null {
  if (u.kind === "plain") return u.text;
  const lines = [...u.text.matchAll(LINE)];
  if (!lines.length) return null;
  // Everything outside the lines must be structure only (lists, whitespace).
  const rest = u.text.replace(LINE, "").replace(/<\/?(ul|ol)(\s[^>]*)?>/g, "").trim();
  if (rest) return null;
  return lines.map((m) => decode(m[3]!)).join("\n");
}

/** The unit's text with the reviewer's edit applied (HTML for rich text). Throws if the lines don't match. */
export function applyEditable(u: Pick<TextUnit, "kind" | "text">, edited: string): string {
  const text = edited.replace(/\r\n?/g, "\n");
  if (u.kind === "plain") {
    if (!text.trim()) throw new Error("The suggested text is empty.");
    // A one-line text (a title, a heading, a button) stays on one line.
    return u.text.includes("\n") ? text.trim() : text.trim().replace(/\s*\n\s*/g, " ");
  }
  const count = [...u.text.matchAll(LINE)].length;
  const lines = text.split("\n").map((l) => l.trim());
  while (lines.length > count && lines[lines.length - 1] === "") lines.pop();
  if (lines.length !== count) throw new Error(`Keep one line for each of the ${count} paragraphs or list items (you have ${lines.length}).`);
  if (lines.some((l) => !l)) throw new Error("A paragraph or list item is empty.");
  let i = 0;
  return u.text.replace(LINE, (_m, tag: string, attrs = "") => `<${tag}${attrs}>${encode(lines[i++]!)}</${tag}>`);
}

/** The texts of one block a reviewer can suggest edits to, with a short name for each. */
export function blockTexts(course: Course, blockId: string): { unit: string; name: string; text: string; editable: string | null; kind: TextUnit["kind"] }[] {
  const marker = `.blocks[${blockId}]`;
  return extractText(course, { labels: false })
    .filter((u) => u.id.includes(marker))
    .map((u) => ({ unit: u.id, kind: u.kind, text: u.text, editable: editableText(u), name: fieldName(u.id.slice(u.id.indexOf(marker) + marker.length)) }));
}

/** "content.items[i2].body" → "Item 2 · body" style names. */
function fieldName(path: string) {
  const parts = path.replace(/^\./, "").split(".").filter((p) => p !== "content");
  const nice = parts.map((p) => {
    const m = /^(\w+)\[([^\]]+)\]$/.exec(p);
    const word = (m ? m[1]! : p).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    return m ? `${word.replace(/s$/, "")} ${/^\d+$/.test(m[2]!) ? Number(m[2]) + 1 : ""}`.trim() : word;
  });
  const s = nice.join(" · ") || "text";
  return s[0]!.toUpperCase() + s.slice(1);
}

/** The suggestion as plain text, for comment bodies, CSV and notifications. */
export const suggestionSummary = (s: TextSuggestion) => `Suggested text: “${decode(s.to.replace(/<\/(p|li|h[1-6])>/g, "\n").replace(/<[^>]+>/g, "")).trim().replace(/\n+/g, " / ")}”`;

/**
 * The string fields that differ between two versions of the same value (paths of keys and array indexes), so a
 * change can be written to a live document field by field instead of replacing the whole document.
 */
export function changedStrings(a: unknown, b: unknown, path: (string | number)[] = []): { path: (string | number)[]; value: string }[] {
  if (typeof b === "string") return a === b ? [] : [{ path, value: b }];
  if (Array.isArray(a) && Array.isArray(b)) return b.flatMap((x, i) => changedStrings(a[i], x, [...path, i]));
  if (a && b && typeof a === "object" && typeof b === "object") return Object.entries(b as Record<string, unknown>).flatMap(([k, x]) => changedStrings((a as Record<string, unknown>)[k], x, [...path, k]));
  return [];
}
