/**
 * Reading the live capture document: which element is which, its ancestors and children, labels,
 * the overlay heuristic, and the data Find & replace and Up-to-date work from.
 * The document lives in a script-free same-origin iframe; this code runs in the editor's window.
 */
import { textPattern } from "./engine";

/** Elements that are never shown in the tree or selected. */
const SKIP = new Set(["HEAD", "STYLE", "SCRIPT", "META", "LINK", "TITLE", "TEMPLATE", "NOSCRIPT", "BASE"]);

export const cfId = (el: Element | null | undefined) => el?.getAttribute("data-cf") ?? null;

/** The nearest element with a data-cf id, from an event (shadow DOM included). */
export function cfFromEvent(e: Event): HTMLElement | null {
  for (const t of e.composedPath()) {
    const el = t as Element;
    if (el && el.nodeType === 1 && el.hasAttribute("data-cf") && !SKIP.has(el.tagName)) return el as HTMLElement;
  }
  return null;
}

export function cfParent(el: Element): HTMLElement | null {
  let p: Element | null = el.parentElement ?? ((el.getRootNode() as ShadowRoot).host ?? null);
  while (p && !p.hasAttribute("data-cf")) p = p.parentElement ?? ((p.getRootNode() as ShadowRoot).host ?? null);
  return p as HTMLElement | null;
}

/** Element children with ids (descending through id-less wrappers and open shadow roots). */
export function cfChildren(el: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  const walk = (parent: Element | ShadowRoot) => {
    for (const c of Array.from(parent.children)) {
      if (SKIP.has(c.tagName)) continue;
      if (c.hasAttribute("data-cf")) out.push(c as HTMLElement);
      else walk(c);
    }
  };
  walk((el as HTMLElement).shadowRoot ?? el);
  if ((el as HTMLElement).shadowRoot) walk(el);
  return out;
}

/** Root first, the element last. */
export function cfAncestors(el: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let e: HTMLElement | null = el as HTMLElement; e; e = cfParent(e)) out.unshift(e);
  return out;
}

export const tagOf = (el: Element) => el.tagName.toLowerCase();

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** An element whose content is only text (shown with a T icon). */
export function isTextOnly(el: Element): boolean {
  let text = false;
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === 1) return false;
    if (n.nodeType === 3 && n.textContent!.trim()) text = true;
  }
  return text;
}

/** Its own text (direct text children only). */
export const ownText = (el: Element) =>
  squash(
    Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent)
      .join(" "),
  );

export const isImage = (el: Element) => el.tagName === "IMG" || el.tagName === "image" || el.tagName === "PICTURE";

/** How a person would name it: `button “Add user”`, `img “Logo”`, `div`. */
export function describe(el: Element): string {
  const tag = tagOf(el);
  const name = el.getAttribute("aria-label") || el.getAttribute("alt") || el.getAttribute("placeholder") || squash(el.textContent ?? "");
  return name ? `${tag} “${name.length > 40 ? `${name.slice(0, 40)}…` : name}”` : tag;
}

/** A short label for the breadcrumb and the tree: the tag, plus text for text-only elements. */
export function shortLabel(el: Element): string {
  if (isTextOnly(el)) {
    const t = squash(el.textContent ?? "");
    return t.length > 24 ? `${t.slice(0, 24)}…` : t;
  }
  return tagOf(el);
}

/** Visible enough to select: has a box. */
export const hasBox = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 || r.height > 0;
};

/**
 * "This element is likely an overlay": it, or an ancestor, is a fixed or absolute layer covering most of
 * the viewport (a modal backdrop, a cookie wall, a loading veil). Returns that layer.
 */
export function likelyOverlay(el: Element): HTMLElement | null {
  const win = el.ownerDocument.defaultView;
  if (!win) return null;
  const vw = win.innerWidth;
  const vh = win.innerHeight;
  for (let e: HTMLElement | null = el as HTMLElement; e && e !== el.ownerDocument.body && e !== el.ownerDocument.documentElement; e = cfParent(e)) {
    const cs = win.getComputedStyle(e);
    if (cs.position !== "fixed" && cs.position !== "absolute") continue;
    const r = e.getBoundingClientRect();
    const cover = (Math.min(r.right, vw) - Math.max(r.left, 0)) * (Math.min(r.bottom, vh) - Math.max(r.top, 0));
    if (r.width >= vw * 0.85 && r.height >= vh * 0.85 && cover >= vw * vh * 0.75) return e;
  }
  return null;
}

/* ---------------------------------------------------------------- Find & replace */

export interface TextMatch {
  id: string;
  before: string;
  match: string;
  after: string;
  /** Where it is: "text" or an attribute name. */
  where: string;
}

export function findText(doc: Document, find: string, opts: { matchCase?: boolean; wholeWord?: boolean }, limit = 200): TextMatch[] {
  if (!find) return [];
  const re = textPattern(find, opts);
  const out: TextMatch[] = [];
  const root = doc.body ?? doc.documentElement;
  const w = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n && out.length < limit; n = w.nextNode()) {
    const p = n.parentElement;
    if (!p || SKIP.has(p.tagName)) continue;
    const owner = p.closest("[data-cf]");
    const id = cfId(owner);
    if (!id) continue;
    for (const m of n.textContent!.matchAll(re)) {
      const t = n.textContent!;
      out.push({ id, where: "text", match: m[0], before: squash(t.slice(Math.max(0, m.index! - 30), m.index)), after: squash(t.slice(m.index! + m[0].length, m.index! + m[0].length + 30)) });
    }
  }
  for (const e of Array.from(root.querySelectorAll("[alt],[title],[aria-label],[placeholder],input[value]"))) {
    for (const a of ["alt", "title", "aria-label", "placeholder", "value"]) {
      const v = a === "value" && (e.tagName === "INPUT" || e.tagName === "TEXTAREA") ? (e as HTMLInputElement).value : e.getAttribute(a);
      if (!v || out.length >= limit) continue;
      for (const m of v.matchAll(re)) out.push({ id: cfId(e) ?? "", where: a, match: m[0], before: v.slice(Math.max(0, m.index! - 30), m.index), after: v.slice(m.index! + m[0].length, m.index! + m[0].length + 30) });
    }
  }
  return out;
}

const SHA_IN_URL = /\/api\/captures\/assets\/([0-9a-f]{64})/;

/** The pictures in the capture (by asset), with an element that paints each one. */
export function captureImages(doc: Document): { sha: string; src: string; id: string; count: number }[] {
  const map = new Map<string, { sha: string; src: string; id: string; count: number }>();
  const add = (url: string, el: Element) => {
    const m = SHA_IN_URL.exec(url);
    if (!m) return;
    const hit = map.get(m[1]!);
    if (hit) hit.count++;
    else map.set(m[1]!, { sha: m[1]!, src: `/api/captures/assets/${m[1]}`, id: cfId(el) ?? "", count: 1 });
  };
  for (const el of Array.from(doc.querySelectorAll("img[src], image[href], [style*='/api/captures/assets/']"))) {
    add(el.getAttribute("src") ?? el.getAttribute("href") ?? "", el);
    const st = el.getAttribute("style");
    if (st) for (const m of st.matchAll(new RegExp(SHA_IN_URL, "g"))) add(m[0], el);
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}

/** Normalized #rrggbb for a computed color (null for transparent). */
export function toHex(c: string): string | null {
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/.exec(c.trim());
  if (!m) return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : null;
  if (m[4] !== undefined && Number(m[4]) === 0) return null;
  return `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}`;
}

/** The colors the capture paints (text, backgrounds, borders), most used first. */
export function captureColors(doc: Document, limit = 40): { hex: string; count: number }[] {
  const win = doc.defaultView;
  if (!win) return [];
  const counts = new Map<string, number>();
  const els = Array.from(doc.querySelectorAll("body *")).slice(0, 4000);
  for (const el of els) {
    const cs = win.getComputedStyle(el);
    for (const c of [cs.color, cs.backgroundColor, cs.borderTopColor]) {
      const h = toHex(c);
      if (h) counts.set(h, (counts.get(h) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([hex, count]) => ({ hex, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

/* ---------------------------------------------------------------- Up-to-date */

const MONTHS = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";

/** Date shapes we can recognize, with the Day.js pattern each is written in. */
const DATE_SHAPES: { re: RegExp; format: (m: string) => string }[] = [
  { re: /\b\d{4}-\d{2}-\d{2}\b/, format: () => "YYYY-MM-DD" },
  { re: new RegExp(`\\b${MONTHS}\\.? \\d{1,2}, \\d{4}\\b`), format: (m) => `${/^[A-Z][a-z]{3,}/.test(m) && !/^\w{3}\.? /.test(m) ? "MMMM" : "MMM"} D, YYYY` },
  { re: new RegExp(`\\b\\d{1,2} ${MONTHS} \\d{4}\\b`), format: (m) => `D ${/^\d{1,2} \w{4,}/.test(m) ? "MMMM" : "MMM"} YYYY` },
  { re: new RegExp(`\\b${MONTHS} \\d{1,2}\\b`), format: (m) => `${/^\w{4,}/.test(m) ? "MMMM" : "MMM"} D` },
  { re: /\b\d{1,2}\/\d{1,2}\/\d{4}\b/, format: () => "M/D/YYYY" },
  { re: /\b\d{1,2}\/\d{1,2}\/\d{2}\b/, format: () => "M/D/YY" },
];

/** The first date written in a piece of text, and its Day.js pattern. */
export function detectDate(text: string): { dateText: string; format: string } | null {
  for (const s of DATE_SHAPES) {
    const m = s.re.exec(text);
    if (m) return { dateText: m[0], format: s.format(m[0]) };
  }
  return null;
}
