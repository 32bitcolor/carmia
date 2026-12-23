/**
 * The formatting rich text may carry beyond its tags: a short list of CSS, read strictly and written back in one
 * form. Everything that reads rich text (the player, the editor, importers) goes through here, so nothing else in a
 * style attribute ever reaches a learner.
 *
 * On a paragraph, heading or list item: text-align, line-height, margin-left (indent).
 * On a span: color, background-color, font-size, font-family (heading, body, or one named font), letter-spacing.
 *
 * A formula inside a sentence is an empty <span data-math="LaTeX"></span>.
 */
export interface ParagraphStyle {
  align?: "left" | "center" | "right" | "justify";
  lineHeight?: number;
  /** Steps in from the edge. */
  indent?: number;
}
export interface LetterStyle {
  /** #rrggbb. Shown as close to this as contrast allows. */
  color?: string;
  highlight?: string;
  /** Pixels at the usual text size of 16. */
  size?: number;
  /** The theme's heading or body font, or a font by name (its files are the theme's `textFonts`). */
  font?: string;
  /** Pixels between letters. */
  spacing?: number;
}

export const LINE_HEIGHTS = [1, 1.5, 2, 2.5, 3] as const;
export const LETTER_SPACINGS = [-2, -1.5, -1, -0.5, 0.5, 1, 1.5, 2, 3, 5] as const;
export const TEXT_SIZE = { min: 8, max: 120 } as const;
export const MAX_INDENT = 6;
const INDENT_EM = 2;

const NAMED: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500", purple: "#800080", gray: "#808080", grey: "#808080" };
/** Any CSS color authors' tools write, as #rrggbb; null for none, a transparent one, or anything else. */
export function hexColor(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${[...s.slice(1)].map((c) => c + c).join("")}`;
  const m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(s);
  if (m && (m[4] === undefined || Number(m[4]) > 0)) return `#${[m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("")}`;
  return Object.hasOwn(NAMED, s) ? NAMED[s]! : null;
}

const read = (style: string | null | undefined) =>
  new Map(
    (style ?? "").split(";").flatMap((d) => {
      const i = d.indexOf(":");
      return i > 0 ? [[d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim()] as const] : [];
    }),
  );
/** A length in pixels. `rem`: what one is worth where the text came from. */
function px(v: string | undefined, rem = 16): number | null {
  const m = /^(-?[\d.]+)(px|pt|rem|em)$/i.exec(v ?? "");
  const n = m ? Number(m[1]) * { px: 1, pt: 4 / 3, rem, em: 16 }[m[2]!.toLowerCase() as "px"] : NaN;
  return Number.isFinite(n) ? n : null;
}

export function paragraphStyle(style: string | null | undefined): ParagraphStyle {
  const s = read(style);
  const out: ParagraphStyle = {};
  const align = s.get("text-align");
  if (align === "left" || align === "center" || align === "right" || align === "justify") out.align = align;
  const lh = Number(/^([\d.]+)(%?)$/.exec(s.get("line-height") ?? "")?.[1]);
  if (Number.isFinite(lh) && lh > 0) out.lineHeight = LINE_HEIGHTS.reduce((a, b) => (Math.abs(b - (lh > 10 ? lh / 100 : lh)) < Math.abs(a - (lh > 10 ? lh / 100 : lh)) ? b : a));
  const m = /^([\d.]+)(em|px)$/.exec(s.get("margin-left") ?? s.get("padding-left") ?? "");
  const steps = m ? Math.round(m[2] === "em" ? Number(m[1]) / INDENT_EM : Number(m[1]) / 40) : 0;
  if (steps > 0) out.indent = Math.min(MAX_INDENT, steps);
  return out;
}
export function paragraphCss(p: ParagraphStyle): string {
  return [p.align && `text-align: ${p.align}`, p.lineHeight && `line-height: ${p.lineHeight}`, p.indent && `margin-left: ${p.indent * INDENT_EM}em`].filter(Boolean).join("; ");
}

const GENERIC_FONT = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|math|emoji|inherit|initial|unset|revert|revert-layer|var\b.*)$/i;
/** One font by name; null for a list of them, a generic family, or anything that isn't a name. */
function fontName(raw: string | undefined): string | null {
  const m = /^(["']?)([\p{L}\p{N}][\p{L}\p{N} ._&+-]{0,63})\1$/u.exec((raw ?? "").trim());
  const name = m?.[2]!.trim();
  if (!name || GENERIC_FONT.test(name)) return null;
  return /^(heading|body)$/i.test(name) ? name.toLowerCase() : name;
}
/** A font as CSS writes it: the two theme roles bare, a name in single quotes (the attribute has the double ones). */
const isRole = (font: string) => font === "heading" || font === "body";

export function letterStyle(style: string | null | undefined, rem?: number): LetterStyle {
  const s = read(style);
  const out: LetterStyle = {};
  const color = hexColor(s.get("color"));
  if (color) out.color = color;
  const highlight = hexColor(s.get("background-color") ?? s.get("background"));
  if (highlight) out.highlight = highlight;
  const size = px(s.get("font-size"), rem);
  if (size) out.size = Math.round(Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, size)));
  const font = fontName(s.get("font-family"));
  if (font) out.font = font;
  const spacing = px(s.get("letter-spacing"), rem);
  if (spacing) out.spacing = Math.round(Math.min(20, Math.max(-5, spacing)) * 2) / 2;
  if (!out.spacing) delete out.spacing;
  return out;
}
export function letterCss(l: LetterStyle): string {
  return [l.color && `color: ${l.color}`, l.highlight && `background-color: ${l.highlight}`, l.size && `font-size: ${l.size}px`, l.font && `font-family: ${isRole(l.font) ? l.font : `'${l.font}'`}`, l.spacing && `letter-spacing: ${l.spacing}px`].filter(Boolean).join("; ");
}

/** The text colors and highlights anywhere in this JSON of rich text, for the theme to solve. */
export function textColors(json: string): { ink: string[]; highlight: string[] } {
  const ink = new Set<string>(), highlight = new Set<string>();
  if (json.includes("style="))
    for (const l of looks(json)) {
      if (l.color) ink.add(l.color);
      if (l.highlight) highlight.add(l.highlight);
    }
  return { ink: [...ink], highlight: [...highlight] };
}
/** Every span's look in this JSON of rich text. */
const looks = (json: string) => [...json.matchAll(/<span\b[^>]*?style=(?:\\?"([^"\\]*)|'([^'\\]*))/g)].map((m) => letterStyle(m[1] ?? m[2]));
/** The fonts chosen by name for some words, anywhere in this JSON of rich text. */
export const namedFonts = (json: string): string[] => (json.includes("font-family") ? [...new Set(looks(json).flatMap((l) => (l.font && !isRole(l.font) ? [l.font] : [])))] : []);

/** A formula's LaTeX as it's stored: short, and without the characters that would end a tag. */
export const MAX_MATH = 500;
export const mathSource = (latex: string | null | undefined) => (latex ?? "").replace(/</g, "\\lt ").replace(/>/g, "\\gt ").replace(/\s+/g, " ").trim().slice(0, MAX_MATH);
/** Rich text with each formula as its LaTeX, for wherever only the words count. */
export const mathAsText = (html: string) => (html.includes("data-math") ? html.replace(/<span\b[^>]*?\sdata-math="([^"]*)"[^>]*>[^<]*<\/span>/g, "$1") : html);

/**
 * A heading, name or caption is plain words until someone formats it; only then does it hold markup. (So "a < b"
 * and "Q&A" stay as typed.) These tell the two apart, and get the words back.
 */
export const hasMarkup = (s: string | null | undefined) => /<\/?(?:strong|b|em|i|u|s|code|mark|sub|sup|a|span|br|p)(?:\s[^<>]*)?\/?>/i.test(s ?? "");
export function plainWords(s: string | null | undefined): string {
  if (!s || !hasMarkup(s)) return s ?? "";
  return mathAsText(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
