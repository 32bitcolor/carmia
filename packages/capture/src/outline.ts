/**
 * Reading a capture: the outline (MCP and the editor's "Show elements"), find & replace previews, and
 * matching a described element ("the Add user button") to its id.
 */
import { parseColor, replaceColorInDecls, mapDeclBlocks } from "./css";
import { CaptureTree, isElement, isText, kids, NON_TEXT, parseHtml, tagOf } from "./dom";
import { textMatcher } from "./apply";
import { OP_ATTRS } from "./ops";

export interface OutlineNode {
  id: string;
  /** Nearest ancestor in this outline (null at the top). */
  parent: string | null;
  depth: number;
  tag: string;
  role?: string;
  /** What a person would call it: aria-label, alt, its label, or its text. */
  name?: string;
  /** Its own text (direct text children), whitespace collapsed. */
  text?: string;
  /** Form fields: the value. */
  value?: string;
  placeholder?: string;
  /**
   * Markers: hidden, blurred, redacted, passthrough, hover, scroll, tether, scroll-sync, typing, date, embed,
   * frame, shadow, overlay? (looks like an overlay blocking what's behind), checked, selected, disabled.
   */
  flags?: string[];
  /** Element children in the whole tree (not only in this outline). */
  children: number;
}

export interface OutlineOptions {
  /** Every element (the editor's element tree), not only the meaningful ones. */
  all?: boolean;
  /** Only the subtree under this id. */
  root?: string;
  /** At most this many nodes (default 2000; 20000 with all). */
  maxNodes?: number;
  /** Text longer than this is cut (default 120). */
  textLimit?: number;
}

export interface Outline {
  nodes: OutlineNode[];
  /** Elements in the capture (or under root). */
  total: number;
  truncated: boolean;
}

const INTERACTIVE = new Set(["a", "button", "input", "select", "textarea", "summary", "option", "label", "details"]);
const LANDMARK = new Set(["nav", "main", "header", "footer", "aside", "form", "dialog", "table", "ul", "ol", "li", "tr", "td", "th", "h1", "h2", "h3", "h4", "h5", "h6", "img", "svg", "iframe", "section", "article", "menu", "fieldset", "legend", "video", "canvas", "picture"]);
const ROLE_TAGS = new Set(["button", "link", "checkbox", "radio", "tab", "menuitem", "menuitemcheckbox", "menuitemradio", "option", "switch", "textbox", "searchbox", "combobox", "listbox", "dialog", "alertdialog", "menu", "menubar", "tablist", "navigation", "row", "gridcell", "columnheader", "treeitem", "slider", "heading", "img", "alert", "status", "tooltip", "banner", "search", "main"]);
const SKIP_INSIDE = new Set(["head", "style", "script", "noscript", "template", "title", "meta", "link", "base"]);
const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function implicitRole(el: Element): string | undefined {
  const r = el.getAttribute("role")?.trim().split(/\s+/)[0];
  if (r) return r;
  const t = tagOf(el);
  const type = (el.getAttribute("type") ?? "text").toLowerCase();
  switch (t) {
    case "a": return el.hasAttribute("href") ? "link" : undefined;
    case "button": case "summary": return "button";
    case "input":
      if (type === "checkbox" || type === "radio") return type;
      if (/^(button|submit|reset|image)$/.test(type)) return "button";
      if (type === "range") return "slider";
      if (type === "search") return "searchbox";
      if (type === "hidden") return undefined;
      return "textbox";
    case "select": return el.hasAttribute("multiple") ? "listbox" : "combobox";
    case "textarea": return "textbox";
    case "img": return el.getAttribute("alt") === "" ? "presentation" : "img";
    case "h1": case "h2": case "h3": case "h4": case "h5": case "h6": return "heading";
    case "nav": return "navigation";
    case "main": return "main";
    case "dialog": return "dialog";
    case "table": return "table";
    case "tr": return "row";
    case "td": return "cell";
    case "th": return "columnheader";
    case "ul": case "ol": case "menu": return "list";
    case "li": return "listitem";
    case "option": return "option";
    case "form": return "form";
    case "header": return "banner";
    case "footer": return "contentinfo";
    case "aside": return "complementary";
    case "iframe": return "frame";
    default: return undefined;
  }
}

/** Own text: the element's direct text children. */
function ownText(el: Element): string {
  if (tagOf(el) === "textarea") return "";
  let s = "";
  for (const c of kids(el)) if (isText(c)) s += c.data;
  return squash(s);
}

const looksLikeOverlay = (el: Element) => {
  const style = (el.getAttribute("style") ?? "").toLowerCase().replace(/\s+/g, "");
  const cls = `${el.getAttribute("class") ?? ""} ${el.getAttribute("id") ?? ""}`;
  const fixed = /position:(fixed|absolute)/.test(style) && (/inset:0/.test(style) || (/top:0/.test(style) && /left:0/.test(style) && /(width:100(%|vw)|right:0)/.test(style)));
  return fixed || /(^|[\s_-])(overlay|backdrop|scrim|modal-bg|modal-backdrop|curtain|blocker|mask)($|[\s_-])/i.test(cls);
};

function flagsOf(el: Element): string[] {
  const f: string[] = [];
  const has = (a: string) => el.hasAttribute(a);
  if (has(OP_ATTRS.hidden) || el.hasAttribute("hidden") || /display\s*:\s*none/i.test(el.getAttribute("style") ?? "")) f.push("hidden");
  if (has(OP_ATTRS.blur)) f.push(`blurred ${el.getAttribute(OP_ATTRS.blur)}px`);
  if (has(OP_ATTRS.redacted)) f.push("redacted");
  if (has(OP_ATTRS.overlay)) f.push("passthrough");
  if (el.getAttribute(OP_ATTRS.hover) === "self") f.push("hover");
  if (has(OP_ATTRS.scrollX) || has(OP_ATTRS.scrollY)) f.push("scroll");
  if (has(OP_ATTRS.tether)) f.push(`tether→${el.getAttribute(OP_ATTRS.tether)!.split(";")[0]}`);
  if (has(OP_ATTRS.scrollSync)) f.push(`scroll-sync→${el.getAttribute(OP_ATTRS.scrollSync)}`);
  if (has(OP_ATTRS.animate)) f.push("typing");
  if (has(OP_ATTRS.upToDate)) f.push("date");
  if (has(OP_ATTRS.embed)) f.push("embed");
  if (el.hasAttribute("checked")) f.push("checked");
  if (el.hasAttribute("selected")) f.push("selected");
  if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") f.push("disabled");
  if (el.getAttribute("aria-expanded") === "true") f.push("expanded");
  if (el.getAttribute("aria-current") && el.getAttribute("aria-current") !== "false") f.push("current");
  if (!has(OP_ATTRS.overlay) && looksLikeOverlay(el)) f.push("overlay?");
  return f;
}

const toDoc = (source: string | Document) => (typeof source === "string" ? parseHtml(source) : source);

/** The outline of a capture (a string, or a document already parsed or live). */
export function outline(source: string | Document, opts: OutlineOptions = {}): Outline {
  const tree = new CaptureTree(toDoc(source));
  const limit = opts.maxNodes ?? (opts.all ? 20_000 : 2000);
  const textLimit = opts.textLimit ?? 120;
  const start = opts.root ? tree.get(opts.root) : tree.doc.documentElement;
  if (!start) return { nodes: [], total: 0, truncated: false };
  const nodes: OutlineNode[] = [];
  let total = 0;
  const labels = new Map<string, string>();
  for (const l of tree.elements()) if (tagOf(l) === "label" && l.getAttribute("for")) labels.set(l.getAttribute("for")!, squash(l.textContent ?? ""));

  const visit = (el: Element, parent: string | null, depth: number) => {
    const t = tagOf(el);
    total++;
    const id = el.getAttribute("data-cf");
    const role = implicitRole(el);
    const text = ownText(el);
    const flags = flagsOf(el);
    const field = t === "input" || t === "textarea" || t === "select";
    const keep =
      !!id &&
      (opts.all || !!text || INTERACTIVE.has(t) || LANDMARK.has(t) || (role && ROLE_TAGS.has(role)) || flags.some((f) => !/^(checked|selected|disabled|expanded|current)$/.test(f)) || el.hasAttribute("aria-label") || (t === "div" && el.getAttribute("contenteditable") === "true"));
    let here = parent;
    let d = depth;
    if (keep && nodes.length < limit) {
      const n: OutlineNode = { id: id!, parent, depth, tag: t, children: kids(el).filter(isElement).length };
      if (role) n.role = role;
      const aria = el.getAttribute("aria-label") ?? "";
      const label = field && el.getAttribute("id") ? labels.get(el.getAttribute("id")!) : "";
      const name = squash(aria || el.getAttribute("alt") || label || "") || (role === "button" || role === "link" || role === "heading" || role === "tab" || role === "menuitem" || role === "option" ? squash(el.textContent ?? "") : "") || squash(el.getAttribute("title") ?? "");
      if (name && name !== text) n.name = cut(name, textLimit);
      if (text) n.text = cut(text, textLimit);
      if (field) {
        const v = t === "textarea" ? (el.textContent ?? "") : t === "select" ? squash((Array.from(el.querySelectorAll("option")).find((o) => o.hasAttribute("selected")) ?? el.querySelector("option"))?.textContent ?? "") : (el.getAttribute("value") ?? "");
        if (v && !/^(checkbox|radio)$/i.test(el.getAttribute("type") ?? "")) n.value = cut(v, textLimit);
        const ph = el.getAttribute("placeholder");
        if (ph) n.placeholder = cut(ph, textLimit);
      }
      if ((el as HTMLElement).shadowRoot || kids(el).some((c) => isElement(c) && tagOf(c) === "template" && c.hasAttribute("shadowrootmode"))) flags.push("shadow");
      if ((t === "iframe" || t === "frame") && tree.frameDocOf(el)) flags.push("frame");
      if (flags.length) n.flags = flags;
      nodes.push(n);
      here = id!;
      d = depth + 1;
    }
    if (SKIP_INSIDE.has(t) && t !== "template") return;
    if (t === "svg" && !opts.all) return;
    const sr = (el as HTMLElement).shadowRoot;
    if (sr) for (const c of Array.from(sr.childNodes)) if (isElement(c)) visit(c, here, d);
    for (const c of kids(el)) {
      if (!isElement(c)) continue;
      if (tagOf(c) === "template" && c.hasAttribute("shadowrootmode")) {
        for (const g of kids(c)) if (isElement(g)) visit(g, here, d);
        continue;
      }
      visit(c, here, d);
    }
    const f = tree.frameDocOf(el);
    if (f?.documentElement) visit(f.documentElement, here, d);
  };
  visit(start, null, 0);
  return { nodes, total, truncated: nodes.length >= limit };
}

/** One line per node, indented: `#12 button "Add user" [hover]`. Compact enough for an assistant. */
export function outlineText(o: Outline): string {
  const q = (s: string) => `"${s.replace(/"/g, "'")}"`;
  const lines = o.nodes.map((n) => {
    const bits = [`#${n.id}`, n.role && n.role !== n.tag ? `${n.tag}(${n.role})` : n.tag];
    if (n.name) bits.push(q(n.name));
    if (n.text) bits.push(n.name ? `text ${q(n.text)}` : q(n.text));
    if (n.value !== undefined) bits.push(`value ${q(n.value)}`);
    if (n.placeholder) bits.push(`placeholder ${q(n.placeholder)}`);
    if (n.flags?.length) bits.push(`[${n.flags.join(", ")}]`);
    return `${"  ".repeat(Math.min(n.depth, 30))}${bits.join(" ")}`;
  });
  if (o.truncated) lines.push(`… (${o.nodes.length} of ${o.total} elements shown; pass root to see a part)`);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ find & replace preview */

export interface FindMatch {
  /** The element the match is in. */
  id: string;
  /** Where: text, value, alt, title, aria-label, placeholder, href, src, srcset, style, stylesheet, fill… */
  where: string;
  before: string;
  match: string;
  after: string;
}

export interface FindOptions {
  matchCase?: boolean;
  wholeWord?: boolean;
  /** At most this many matches (default 500). */
  limit?: number;
}

/** What a FIND_REPLACE op with the same arguments would change, without changing anything. */
export function findMatches(source: string | Document, kind: "text" | "image" | "color", find: string, opts: FindOptions = {}): { matches: FindMatch[]; total: number } {
  const tree = new CaptureTree(toDoc(source));
  const limit = opts.limit ?? 500;
  const matches: FindMatch[] = [];
  let total = 0;
  const add = (m: FindMatch) => {
    total++;
    if (matches.length < limit) matches.push(m);
  };
  const ctx = (s: string, at: number, len: number, where: string, id: string) =>
    add({ id, where, before: s.slice(Math.max(0, at - 40), at).replace(/\s+/g, " ").trimStart(), match: s.slice(at, at + len), after: s.slice(at + len, at + len + 40).replace(/\s+/g, " ").trimEnd() });
  if (!find) return { matches, total };

  if (kind === "image") {
    const sha = find.replace(/^cf-asset:/, "");
    const needle = `cf-asset:${sha}`;
    for (const el of tree.elements()) {
      const id = el.getAttribute("data-cf") ?? "";
      for (const a of Array.from(el.attributes)) if (a.value.includes(needle)) add({ id, where: a.name, before: "", match: needle, after: "" });
      if (tagOf(el) === "style" && (el.textContent ?? "").includes(needle)) add({ id, where: "stylesheet", before: "", match: needle, after: "" });
    }
    return { matches, total };
  }

  if (kind === "color") {
    const c = parseColor(find);
    if (!c) return { matches, total };
    const scan = (text: string, where: string, id: string) => {
      const [, n] = replaceColorInDecls(text, c, c);
      for (let i = 0; i < n; i++) add({ id, where, before: "", match: find, after: cut(squash(text), 80) });
    };
    for (const el of tree.elements()) {
      const id = el.getAttribute("data-cf") ?? "";
      const st = el.getAttribute("style");
      if (st) scan(st, "style", id);
      for (const a of ["fill", "stroke", "stop-color", "flood-color", "lighting-color", "color", "bgcolor"]) {
        const v = el.getAttribute(a);
        if (v) scan(v, a, id);
      }
      if (tagOf(el) === "style" && !el.hasAttribute("data-cf-viewer")) mapDeclBlocks(el.textContent ?? "", (d) => (scan(d, "stylesheet", id), d));
    }
    return { matches, total };
  }

  const re = textMatcher(find, opts);
  for (const el of tree.elements()) {
    const t = tagOf(el);
    if (NON_TEXT.has(t)) continue;
    const id = el.getAttribute("data-cf") ?? "";
    for (const c of kids(el)) if (isText(c)) for (const m of c.data.matchAll(re)) ctx(c.data, m.index!, m[0].length, "text", id);
    for (const a of ["alt", "title", "aria-label", "aria-description", "placeholder", "label"]) {
      const v = el.getAttribute(a);
      if (v) for (const m of v.matchAll(re)) ctx(v, m.index!, m[0].length, a, id);
    }
    if (t === "input" && !/^(hidden|password|checkbox|radio|color|range|file)$/i.test(el.getAttribute("type") ?? "text")) {
      const v = el.getAttribute("value");
      if (v) for (const m of v.matchAll(re)) ctx(v, m.index!, m[0].length, "value", id);
    }
    const href = el.getAttribute("href");
    if (href && /^(mailto|tel):/i.test(href)) for (const m of href.matchAll(re)) ctx(href, m.index!, m[0].length, "href", id);
  }
  return { matches, total };
}

/* ------------------------------------------------------------------ anchors */

export interface AnchorCandidate {
  id: string;
  score: number;
  tag: string;
  role?: string;
  label: string;
  why: string;
}

const STOP = new Set(["the", "a", "an", "on", "in", "of", "to", "for", "and", "or", "with", "that", "this", "click", "select", "press", "tap", "open", "choose", "element", "item", "at", "top", "bottom", "left", "right", "page", "screen", "named", "called", "labeled", "labelled", "says"]);
const ROLE_WORDS: Record<string, string[]> = {
  button: ["button", "btn", "submit"],
  link: ["link", "anchor"],
  textbox: ["field", "input", "box", "textbox", "text"],
  searchbox: ["search"],
  checkbox: ["checkbox", "check", "tick"],
  radio: ["radio", "option"],
  combobox: ["dropdown", "select", "combobox", "picker"],
  tab: ["tab"],
  menuitem: ["menu", "item"],
  heading: ["heading", "title", "header"],
  img: ["image", "icon", "logo", "picture", "avatar"],
  row: ["row"],
  navigation: ["nav", "navigation", "sidebar", "menu"],
  dialog: ["dialog", "modal", "popup"],
};
const INTERACTIVE_ROLES = new Set(["button", "link", "textbox", "searchbox", "checkbox", "radio", "combobox", "tab", "menuitem", "option", "switch", "listbox", "slider"]);

/** Rank the outline's elements against a description ("the Add user button", "email field"). */
export function resolveAnchor(o: Outline, intent: string, limit = 5): AnchorCandidate[] {
  const quoted = /["“'‘]([^"”'’]{1,200})["”'’]/.exec(intent)?.[1]?.toLowerCase().trim();
  const words = intent.toLowerCase().replace(/["“”'‘’]/g, " ").split(/[^\p{L}\p{N}@._-]+/u).filter((w) => w && !STOP.has(w));
  const roleHints = new Set(Object.entries(ROLE_WORDS).filter(([, ws]) => ws.some((w) => words.includes(w))).map(([r]) => r));
  const content = words.filter((w) => !Object.values(ROLE_WORDS).flat().includes(w) || quoted?.includes(w));
  const phrase = quoted ?? content.join(" ");
  const out: AnchorCandidate[] = [];
  for (const n of o.nodes) {
    const label = (n.name ?? n.text ?? n.value ?? n.placeholder ?? "").toLowerCase();
    const hay = [n.name, n.text, n.value, n.placeholder].filter(Boolean).join(" ").toLowerCase();
    let score = 0;
    const why: string[] = [];
    if (phrase && label === phrase) (score += 100), why.push("exact text");
    else if (phrase && hay.includes(phrase)) (score += 60), why.push("contains the text");
    else if (content.length) {
      const hits = content.filter((w) => hay.includes(w)).length;
      if (hits) (score += (40 * hits) / content.length), why.push(`${hits}/${content.length} words`);
    }
    if (!score && !roleHints.size) continue;
    if (n.role && roleHints.has(n.role)) (score += score ? 20 : 5), why.push(`is a ${n.role}`);
    if (!score) continue;
    if (n.role && INTERACTIVE_ROLES.has(n.role)) score += 5;
    if (n.flags?.includes("hidden")) (score -= 50), why.push("hidden");
    // Prefer the element itself over a wrapper that only contains its text.
    if (label && phrase && label.length > phrase.length * 3) score -= 10;
    out.push({ id: n.id, score: Math.round(score), tag: n.tag, ...(n.role && { role: n.role }), label: n.name ?? n.text ?? n.value ?? n.placeholder ?? "", why: why.join(", ") });
  }
  return out.filter((c) => c.score > 0).sort((a, b) => b.score - a.score || a.label.length - b.label.length).slice(0, limit);
}
