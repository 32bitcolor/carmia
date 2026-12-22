/**
 * Recapture: carry a capture's edits over to a new capture of the same screen.
 *
 * Edits (ops.ts) point at elements by data-cf id, and a new capture numbers its elements afresh. So each element an
 * edit refers to is found again in the new capture: an element of the same tag that best matches it by stable
 * attributes (id, data-testid, name, aria-label…), its own text, its text, classes, ancestors and place on the page.
 * Each new element is used at most once. Ids made by edits (`12-h1`, `12-d1`) follow their root (`12`).
 *
 * An edit whose element can't be found is left out and reported, never applied to a wrong element: matches below
 * a minimum score don't count.
 */
import { isElement, parseHtml, tagOf } from "./dom";
import type { CaptureOp } from "./ops";

const TEXT_CAP = 300;
const MIN_SCORE = 28;

/** An edit carried over could not be: which one, and what it was on. */
export interface LostEdit {
  index: number;
  op: CaptureOp["op"];
  /** The element it was on, in words ("button “Add user”"). */
  element: string;
}

export interface ReanchorResult {
  /** The edits, now on the new capture's ids, in their order (lost ones left out). */
  ops: CaptureOp[];
  lost: LostEdit[];
  /** Old id → new id, for every element found again. */
  map: Record<string, string>;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();
const tokens = (s: string) => new Set(norm(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size && !b.size) return 1;
  let n = 0;
  for (const x of a) if (b.has(x)) n++;
  return n / (a.size + b.size - n);
}

/** Generated-looking tokens (React ids, CSS-in-JS hashes, long numbers) say nothing across captures. */
const stable = (s: string | null | undefined): s is string =>
  !!s && s.length <= 80 && !/\d{3,}/.test(s) && !/^:|:$/.test(s) && !/^(css|sc|jsx|emotion|jss|makeStyles|svelte|ng-tns|ember)[-_]/i.test(s) && !/[a-z][0-9][a-z0-9]*[0-9][a-z]|[0-9a-f]{6,}/i.test(s.replace(/^[a-z-]+$/i, ""));
const stableClass = (c: string) => stable(c) && (!/\d/.test(c) || /^[a-z]+(-[a-z]+)*-\d{1,2}$/i.test(c));

interface Print {
  el: Element;
  tag: string;
  attrs: Record<string, string>;
  classes: Set<string>;
  own: string;
  text: string;
  textTokens: Set<string>;
  /** The text around it: its nearest ancestor (up to 4 up) with more text than itself (a table row, a card). */
  context: Set<string>;
  path: string[];
  order: number;
  kids: string;
}

const ATTRS = ["id", "data-testid", "data-test", "data-cy", "data-qa", "name", "type", "role", "aria-label", "title", "alt", "placeholder", "for", "value"] as const;
const WEIGHTS: Record<string, number> = { id: 45, "data-testid": 50, "data-test": 50, "data-cy": 50, "data-qa": 50, name: 15, type: 3, role: 5, "aria-label": 20, title: 8, alt: 10, placeholder: 10, for: 8, value: 4 };

function urlKey(v: string | null): string {
  if (!v) return "";
  try {
    const u = new URL(v, "https://x.invalid/");
    return (u.pathname.split("/").filter(Boolean).pop() ?? "") + u.hash;
  } catch {
    return v;
  }
}

/** How to walk a document: a stored capture (elements with data-cf), or a live page (every element, shadow roots included). */
interface Walk {
  els: Element[];
  shadowOf?: (el: Element) => ShadowRoot | null;
}

/** Every element of a document with what identifies it, in document order. */
function prints(doc: Document, live?: Walk): { all: Print[]; byTag: Map<string, Print[]>; byCf: Map<string, Print> } {
  const all: Print[] = [];
  const own = new Map<Element, string>();
  const text = new Map<Element, string>();
  // One pass from the bottom up: each element's text, capped, from its children's.
  const walk = (el: Element): string => {
    let t = "";
    let o = "";
    const shadow = live?.shadowOf?.(el);
    for (const n of [...(shadow ? Array.from(shadow.childNodes) : []), ...Array.from(el.childNodes)]) {
      if (isElement(n)) {
        const tg = tagOf(n);
        if (tg === "script" || tg === "style" || tg === "template") continue;
        if (t.length < TEXT_CAP) t += " " + walk(n);
        else walk(n);
      } else if (n.nodeType === 3) {
        o += n.nodeValue ?? "";
        if (t.length < TEXT_CAP) t += n.nodeValue ?? "";
      }
    }
    const s = norm(t).slice(0, TEXT_CAP);
    own.set(el, norm(o).slice(0, 120));
    text.set(el, s);
    return s;
  };
  if (doc.documentElement) walk(doc.documentElement);
  const els = live?.els ?? Array.from(doc.querySelectorAll("[data-cf]"));
  const up = (el: Element): Element | null => el.parentElement ?? ((el.getRootNode() as Partial<ShadowRoot>).host ?? null);
  const total = Math.max(1, els.length - 1);
  els.forEach((el, i) => {
    const attrs: Record<string, string> = {};
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v != null && v !== "" && (a !== "id" || stable(v))) attrs[a] = norm(v).slice(0, 200);
    }
    const href = urlKey(el.getAttribute("href"));
    if (href) attrs.href = href;
    const src = urlKey(el.getAttribute("src"));
    if (src && !/^cf-asset:/.test(el.getAttribute("src") ?? "")) attrs.src = src;
    const path: string[] = [];
    for (let p = up(el), d = 0; p && d < 5; p = up(p), d++) {
      const id = p.getAttribute("id");
      const cls = (p.getAttribute("class") ?? "").split(/\s+/).filter(stableClass).slice(0, 2);
      path.push([tagOf(p), stable(id) ? `#${id}` : "", ...cls.map((c) => `.${c}`)].join(""));
    }
    const tx = text.get(el) ?? "";
    let ctx = "";
    for (let p = up(el), d = 0; p && d < 4; p = up(p), d++) {
      const pt = text.get(p) ?? "";
      if (pt.length > tx.length) {
        ctx = pt;
        break;
      }
    }
    all.push({
      el,
      tag: tagOf(el),
      attrs,
      classes: new Set((el.getAttribute("class") ?? "").split(/\s+/).filter(stableClass)),
      own: own.get(el) ?? "",
      text: tx,
      textTokens: tokens(tx),
      context: tokens(ctx),
      path,
      order: i / total,
      kids: Array.from(el.children).map(tagOf).slice(0, 12).join(","),
    });
  });
  const byTag = new Map<string, Print[]>();
  const byCf = new Map<string, Print>();
  for (const p of all) {
    (byTag.get(p.tag) ?? byTag.set(p.tag, []).get(p.tag)!).push(p);
    const cf = p.el.getAttribute("data-cf");
    if (cf !== null) byCf.set(cf, p);
  }
  return { all, byTag, byCf };
}

function score(a: Print, b: Print): number {
  let s = 0;
  for (const [k, v] of Object.entries(a.attrs)) {
    const w = k === "href" ? 15 : k === "src" ? 12 : (WEIGHTS[k] ?? 0);
    if (b.attrs[k] === v) s += w;
    else if (b.attrs[k] && (k === "id" || k.startsWith("data-"))) s -= w / 2; // a different stable id: likely another element
  }
  if (a.own) s += b.own === a.own ? 30 : b.own ? jaccard(tokens(a.own), tokens(b.own)) * 18 : -6;
  else if (b.own) s -= 3;
  if (a.text) s += b.text === a.text ? 15 : jaccard(a.textTokens, b.textTokens) * 12;
  if (a.context.size) s += jaccard(a.context, b.context) * 14;
  if (a.classes.size || b.classes.size) s += jaccard(a.classes, b.classes) * 15;
  let same = 0;
  for (let i = 0; i < Math.min(a.path.length, b.path.length); i++) if (a.path[i] === b.path[i]) same++;
  s += (same / Math.max(1, a.path.length)) * 15;
  s += (1 - Math.min(1, Math.abs(a.order - b.order) * 4)) * 10;
  if (a.kids === b.kids) s += 5;
  return s;
}

/** Find each old element (by data-cf id) in the new document. Ids not found are left out of the map. */
export function matchElements(oldDoc: Document, newDoc: Document, ids: string[]): Record<string, string> {
  const o = prints(oldDoc);
  const n = prints(newDoc);
  type Cand = { id: string; to: string; s: number };
  const cands: Cand[] = [];
  for (const id of new Set(ids)) {
    const a = o.byCf.get(id);
    if (!a) continue;
    // The root elements are always themselves.
    if (a.tag === "html" || a.tag === "body" || a.tag === "head") {
      const b = n.byTag.get(a.tag)?.[0];
      if (b) cands.push({ id, to: b.el.getAttribute("data-cf")!, s: 1000 });
      continue;
    }
    for (const b of n.byTag.get(a.tag) ?? []) {
      const s = score(a, b);
      if (s >= MIN_SCORE) cands.push({ id, to: b.el.getAttribute("data-cf")!, s });
    }
  }
  // Best pairs first; each old and new element used once.
  cands.sort((x, y) => y.s - x.s);
  const map: Record<string, string> = {};
  const used = new Set<string>();
  for (const c of cands) {
    if (c.id in map || used.has(c.to)) continue;
    map[c.id] = c.to;
    used.add(c.to);
  }
  return map;
}

/** What identifies one element, as plain data: made from a stored capture, looked for on the live page. */
export interface ElementPrint {
  tag: string;
  attrs: Record<string, string>;
  classes: string[];
  own: string;
  text: string;
  context: string[];
  path: string[];
  order: number;
  kids: string;
}

/** The identity of a capture's element (by data-cf id), or null when it isn't there. */
export function printOf(doc: Document, id: string): ElementPrint | null {
  const p = prints(doc).byCf.get(id);
  return p ? { tag: p.tag, attrs: p.attrs, classes: [...p.classes], own: p.own, text: p.text, context: [...p.context], path: p.path, order: p.order, kids: p.kids } : null;
}

/** The element of a live page that best matches, by the same rules as edits are carried over; null when none is close enough. */
export function findElement(print: ElementPrint, doc: Document, els: Element[], shadowOf?: (el: Element) => ShadowRoot | null): Element | null {
  const want: Print = { ...print, el: doc.documentElement, classes: new Set(print.classes), textTokens: tokens(print.text), context: new Set(print.context) };
  let best: Print | null = null;
  let top = MIN_SCORE + 7;
  for (const p of prints(doc, { els, shadowOf }).byTag.get(print.tag) ?? []) {
    // What's around it counts for more here than where it is: every row has the same menu button, and rows move.
    const s = score(want, p) + (want.context.size ? jaccard(want.context, p.context) * 25 : 0);
    if (s >= top) (best = p), (top = s + 1e-9);
  }
  return best?.el ?? null;
}

/** The ids an op refers to. */
export function opIds(op: CaptureOp): string[] {
  const ids: string[] = [];
  if ("id" in op && typeof op.id === "string") ids.push(op.id);
  if (op.op === "TETHER" && op.to) ids.push(op.to);
  if (op.op === "SCROLL_SYNC" && op.with) ids.push(op.with);
  return ids;
}

/** `12-h1` → `12`: the element an edit-made id hangs off. */
const rootOf = (id: string) => id.split("-")[0]!;

/** An element in words, for a list of edits that didn't carry over. */
export function describe(doc: Document, id: string): string {
  const el = doc.querySelector(`[data-cf="${CSS_escape(id)}"]`);
  if (!el) return "an element added by an edit";
  const label = norm(el.getAttribute("aria-label") ?? el.getAttribute("alt") ?? el.getAttribute("title") ?? el.getAttribute("placeholder") ?? el.textContent ?? "").slice(0, 60);
  const tag = tagOf(el);
  const kind = tag === "a" ? "link" : tag === "img" ? "image" : tag === "button" || el.getAttribute("role") === "button" ? "button" : /^h[1-6]$/.test(tag) ? "heading" : tag === "input" || tag === "textarea" ? "field" : tag;
  return label ? `${kind} “${label}”` : kind;
}
const CSS_escape = (s: string) => s.replace(/["\\]/g, "\\$&");

/**
 * Carry edits from the capture they were made on (oldHtml: the capture as taken, before any edit) to a new
 * capture of the same screen (newHtml, as taken).
 */
export function reanchorOps(oldHtml: string, newHtml: string, ops: CaptureOp[], opts: { also?: string[] } = {}): ReanchorResult {
  const also = opts.also ?? [];
  if (!ops.length && !also.length) return { ops: [], lost: [], map: {} };
  const oldDoc = parseHtml(oldHtml);
  const newDoc = parseHtml(newHtml);
  const roots = [...ops.flatMap(opIds), ...also].map(rootOf);
  const map = matchElements(oldDoc, newDoc, roots);
  const swap = (id: string): string | null => {
    const r = rootOf(id);
    const to = map[r];
    return to === undefined ? null : to + id.slice(r.length);
  };
  const out: CaptureOp[] = [];
  const lost: LostEdit[] = [];
  ops.forEach((op, index) => {
    const ids = opIds(op);
    const missing = ids.find((id) => swap(id) === null);
    if (missing !== undefined) {
      lost.push({ index, op: op.op, element: describe(oldDoc, rootOf(missing)) });
      return;
    }
    const next = { ...op } as CaptureOp & Record<string, unknown>;
    if ("id" in next && typeof next.id === "string") next.id = swap(next.id)!;
    if (next.op === "DUPLICATE") next.newId = swap(next.newId) ?? next.newId;
    if (next.op === "TETHER" && next.to) next.to = swap(next.to)!;
    if (next.op === "SCROLL_SYNC" && next.with) next.with = swap(next.with)!;
    out.push(next);
  });
  return { ops: out, lost, map };
}
