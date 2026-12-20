/** Inline style and CSS text helpers for the editor engine (pure string work). */

/** Split a declaration list on `;` outside parentheses and quotes. */
export function parseDecls(style: string): [string, string][] {
  const out: [string, string][] = [];
  let depth = 0;
  let quote = "";
  let start = 0;
  const push = (part: string) => {
    const i = part.indexOf(":");
    if (i <= 0) return;
    const prop = part.slice(0, i).trim();
    const value = part.slice(i + 1).trim();
    if (prop) out.push([prop.startsWith("--") ? prop : prop.toLowerCase(), value]);
  };
  for (let i = 0; i < style.length; i++) {
    const ch = style[i]!;
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (ch === ";" && depth === 0) push(style.slice(start, i)), (start = i + 1);
  }
  push(style.slice(start));
  return out;
}

export const formatDecls = (decls: [string, string][]) => decls.map(([p, v]) => `${p}: ${v}`).join("; ");

/** Set (or remove, value null) declarations in an inline style string; later duplicates of a property are dropped. */
export function setDecls(style: string, set: { property: string; value: string | null }[]): string {
  let decls = parseDecls(style);
  for (const { property, value } of set) {
    const p = property.startsWith("--") ? property : property.toLowerCase();
    const at = decls.findIndex(([k]) => k === p);
    decls = decls.filter(([k], j) => k !== p || j === at); // later duplicates go (entries before `at` keep their index)
    if (value === null) decls = decls.filter(([k]) => k !== p);
    else if (at >= 0) decls[at] = [p, value];
    else decls.push([p, value]);
  }
  return formatDecls(decls);
}

export const CSS_PROPERTY = /^(--[A-Za-z0-9_-]+|-?[a-z][a-z0-9-]*)$/;

/** A value safe to put in an inline style: no breaking out of the declaration, no outside URLs, no legacy script hooks. */
export function safeCssValue(v: string): boolean {
  if (v.length > 4000 || /[;{}<>\\]/.test(v.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""'))) return false;
  if (/expression\s*\(|javascript:|behavior\s*:|-moz-binding/i.test(v)) return false;
  for (const m of v.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) if (!/^(cf-asset:[0-9a-f]{64}|data:image\/|#)/i.test(m[2]!.trim())) return false;
  return true;
}

/* ------------------------------------------------------------------ colors */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, "0");

/** #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba() (comma or space syntax) → color; else null. */
export function parseColor(s: string): Rgba | null {
  const v = s.trim().toLowerCase();
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    const h = m[1]!;
    if (h.length === 3 || h.length === 4) {
      const [r, g, b, a] = [...h].map((c) => parseInt(c + c, 16));
      return { r: r!, g: g!, b: b!, a: a === undefined ? 1 : a / 255 };
    }
    if (h.length === 6 || h.length === 8) return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1 };
    return null;
  }
  m = /^rgba?\(\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*[, ]\s*([\d.]+%?)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(v);
  if (m) {
    const ch = (x: string) => (x.endsWith("%") ? (parseFloat(x) * 255) / 100 : parseFloat(x));
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: ch(m[1]!), g: ch(m[2]!), b: ch(m[3]!), a };
  }
  return null;
}

/** Normalized hex: #rrggbb, or #rrggbbaa when not opaque. */
export function toHex(c: Rgba): string {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a < 1 ? hex2(c.a * 255) : ""}`;
}

export const normalizeColor = (s: string): string | null => {
  const c = parseColor(s);
  return c ? toHex(c) : null;
};

/** Colors written in CSS text: hex (not url(#id) references or selectors) and rgb()/rgba(). */
const COLOR_IN_CSS = /(?<!url\(\s*['"]?)(?<![\w-])#[0-9a-fA-F]{3,8}(?![\w-])|rgba?\([^()]*\)/g;

/**
 * Replace a color in a declaration list. `find` matches on RGB (and alpha when find has one); a match
 * with its own alpha keeps it. Returns the new text and the number of replacements.
 */
export function replaceColorInDecls(text: string, find: Rgba, replace: Rgba): [string, number] {
  let count = 0;
  const out = text.replace(COLOR_IN_CSS, (m) => {
    const c = parseColor(m);
    if (!c || !sameColor(c, find)) return m;
    count++;
    return toHex({ ...replace, a: replace.a < 1 ? replace.a : c.a });
  });
  return [out, count];
}

export const sameColor = (c: Rgba, find: Rgba) =>
  Math.round(c.r) === Math.round(find.r) && Math.round(c.g) === Math.round(find.g) && Math.round(c.b) === Math.round(find.b) && (find.a >= 1 || Math.abs(c.a - find.a) < 0.01);

/** Apply fn to the declaration blocks of a stylesheet (innermost `{…}`), leaving selectors and at-rule preludes alone. */
export function mapDeclBlocks(css: string, fn: (decls: string) => string): string {
  return css.replace(/\{([^{}]*)\}/g, (_m, body: string) => `{${fn(body)}}`);
}

/** Make every :hover rule also match [data-cf-hover] (Force hover), unless the sheet already does. */
export function hoverRewrite(css: string): string {
  if (css.includes("[data-cf-hover]") || !css.includes(":hover")) return css;
  // Only in selectors: the text before each `{`, after the previous `}` or `;` (skipping strings and declarations).
  return css.replace(/(^|[{};])([^{};]*)(?=\{)/g, (_m, lead: string, sel: string) => (sel.trim().startsWith("@") ? lead + sel : lead + sel.replace(/:hover(?![\w-])/g, ":is(:hover,[data-cf-hover])")));
}
