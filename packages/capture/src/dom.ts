/**
 * The DOM layer under the capture editor engine. Works on any standards DOM: the browser's (the editor's
 * same-origin iframe, or a DOMParser document) and linkedom on the server (`@carmia/capture/server`).
 *
 * A capture is one tree spread over several documents: declarative shadow roots (`<template
 * shadowrootmode>`, or real shadow roots once a browser has attached them) and same-origin frames stored
 * as `<iframe srcdoc>` (or their live content documents). `CaptureTree` indexes every `data-cf` id across
 * all of them, and writes edited frame documents back into their `srcdoc` attribute.
 *
 * No `Node.*` constants or `instanceof` checks: neither exists in Node, and frame documents have their
 * own realms in the browser.
 */

export const ELEMENT = 1;
export const TEXT = 3;
export const COMMENT = 8;
export const DOCUMENT = 9;
export const DOCTYPE = 10;
export const FRAGMENT = 11;

export const HTML_NS = "http://www.w3.org/1999/xhtml";

/* ------------------------------------------------------------------ parsing */

type HtmlParser = (html: string) => Document;
let parser: HtmlParser | null = null;

/** Set the HTML parser used for strings and srcdoc frames (`@carmia/capture/server` sets linkedom's). */
export function setHtmlParser(p: HtmlParser) {
  parser = p;
}

/** Parse a whole document. Browsers use their own DOMParser unless another parser was set. */
export function parseHtml(html: string): Document {
  if (parser) return parser(html);
  const P = (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
  if (!P) throw new Error("No HTML parser: import @carmia/capture/server once on the server.");
  return new P().parseFromString(html, "text/html");
}

/* ------------------------------------------------------------------ tree helpers */

export const isElement = (n: Node | null | undefined): n is Element => !!n && n.nodeType === ELEMENT;
export const isText = (n: Node | null | undefined): n is Text => !!n && n.nodeType === TEXT;
export const tagOf = (el: Element) => (el.namespaceURI === HTML_NS || !el.namespaceURI ? el.localName.toLowerCase() : el.localName);
export const isHtmlEl = (el: Element) => el.namespaceURI === HTML_NS || !el.namespaceURI;

/** A template's content (both a browser's and linkedom's keep the parsed children there, not in childNodes). */
export function templateContent(el: Element): DocumentFragment | null {
  if (tagOf(el) !== "template") return null;
  const c = (el as HTMLTemplateElement).content;
  return c ?? null;
}

/** The children that belong to a node in the capture's tree (a template's are its content's). */
export function kids(n: Node): Node[] {
  if (isElement(n)) {
    const c = templateContent(n);
    if (c) return Array.from(c.childNodes);
  }
  return Array.from(n.childNodes);
}

/** Where children of a node really go (a template's content fragment, or the node itself). */
export function childHost(n: Node): Node {
  if (isElement(n)) return templateContent(n) ?? n;
  return n;
}

/** Elements that can't be removed, duplicated or have siblings inserted around them. */
export const isRootish = (el: Element) => {
  const t = tagOf(el);
  return t === "html" || t === "head" || t === "body";
};

/** Text-like content that is never visible text (CSS and the like). */
export const NON_TEXT = new Set(["style", "script", "noscript", "template", "title", "head", "xmp", "iframe", "noembed", "noframes"]);

/* ------------------------------------------------------------------ serialization */

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "param", "keygen", "basefont", "bgsound", "frame"]);
const RAW = new Set(["style", "script", "xmp", "iframe", "noembed", "noframes", "plaintext", "noscript"]);
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");
export const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\u00a0/g, "&nbsp;");

/** HTML serialization (the WHATWG algorithm), with templates' content and attached shadow roots written as declarative shadow DOM. */
export function serialize(n: Node): string {
  switch (n.nodeType) {
    case DOCUMENT: {
      let out = "";
      for (const c of Array.from(n.childNodes)) out += serialize(c);
      return out;
    }
    case DOCTYPE:
      return `<!DOCTYPE ${(n as DocumentType).name || "html"}>`;
    case TEXT: {
      const p = n.parentNode;
      const data = (n as Text).data;
      return p && isElement(p) && isHtmlEl(p) && RAW.has(tagOf(p)) ? data : escText(data);
    }
    case COMMENT:
      return `<!--${(n as Comment).data}-->`;
    case FRAGMENT:
      return Array.from(n.childNodes).map(serialize).join("");
    case ELEMENT: {
      const el = n as Element;
      const name = isHtmlEl(el) ? tagOf(el) : el.tagName;
      let out = `<${name}`;
      for (const a of Array.from(el.attributes)) out += ` ${a.name}="${escAttr(a.value)}"`;
      out += ">";
      if (isHtmlEl(el) && VOID.has(name)) return out;
      const sr = (el as HTMLElement).shadowRoot;
      if (sr) out += `<template shadowrootmode="open"${sr.delegatesFocus ? " shadowrootdelegatesfocus" : ""}>${Array.from(sr.childNodes).map(serialize).join("")}</template>`;
      for (const c of kids(el)) out += serialize(c);
      return `${out}</${name}>`;
    }
    default:
      return "";
  }
}

/** Serialize the inside of an element (its template content for a template). */
export const serializeInner = (el: Element) => kids(el).map(serialize).join("");

/* ------------------------------------------------------------------ the capture tree */

/**
 * Every element of a capture by its data-cf id, across shadow roots and frames, with fresh-id allocation
 * and write-back of frames that were parsed from srcdoc.
 */
export class CaptureTree {
  readonly doc: Document;
  private byId = new Map<string, Element>();
  /** Frames parsed from their srcdoc (not live): iframe → its document. */
  private parsed = new Map<Element, Document>();
  /** The iframe a parsed frame document belongs to. */
  private frameOf = new Map<Document, Element>();
  private dirty = new Set<Document>();
  /** How an asset reference is written: `cf-asset:<sha>` in stored HTML, the asset's URL in a rendered (live) capture. */
  ref: (v: string) => string = (v) => v;

  constructor(doc: Document) {
    this.doc = doc;
    this.index(doc);
  }

  get(id: string): Element | null {
    const el = this.byId.get(id);
    return el && this.attached(el) ? el : null;
  }

  has(id: string) {
    return this.byId.has(id);
  }

  /** Still part of the capture (not removed by an earlier op). */
  private attached(el: Element): boolean {
    let n: Node | null = el;
    while (n) {
      if (n.nodeType === DOCUMENT) {
        if (n === this.doc || this.liveDocs.has(n as Document)) return true;
        const frame = this.frameOf.get(n as Document);
        if (!frame) return false;
        n = frame;
        continue;
      }
      const host: Node | null = n.nodeType === FRAGMENT ? ((n as ShadowRoot).host ?? this.templateOf.get(n as DocumentFragment) ?? null) : null;
      n = host ?? n.parentNode;
    }
    return false;
  }
  private liveDocs = new Set<Document>();
  /** Template content fragments → their template (fragments have no parent). */
  private templateOf = new Map<DocumentFragment, Element>();

  /** The parent across tree boundaries: a shadow root's host, a template content's template, a frame document's iframe. */
  parentAcross(n: Node): Node | null {
    if (n.nodeType === FRAGMENT) return (n as ShadowRoot).host ?? this.templateOf.get(n as DocumentFragment) ?? null;
    if (n.nodeType === DOCUMENT) return this.frameOf.get(n as Document) ?? null;
    return n.parentNode;
  }

  /** Every document and fragment of the capture: the main document, template contents, shadow roots and frames. */
  roots(): ParentNode[] {
    const out: ParentNode[] = [this.doc];
    const seen = new Set<Node>([this.doc]);
    const add = (r: Node) => {
      if (!seen.has(r)) seen.add(r), out.push(r as unknown as ParentNode);
    };
    for (const el of this.byId.values()) {
      if (!this.attached(el)) continue;
      const sr = (el as HTMLElement).shadowRoot;
      if (sr) add(sr);
      const c = templateContent(el);
      if (c) add(c);
      const f = this.frameDocOf(el);
      if (f) add(f);
    }
    return out;
  }

  /** Every element of the capture in document order (main document first, then nested trees). */
  elements(): Element[] {
    const out: Element[] = [];
    this.walk(this.doc, (el) => void out.push(el));
    return out;
  }

  /** The document of a same-origin frame: live when loaded, else parsed from srcdoc (and written back later). */
  frameDocOf(el: Element): Document | null {
    const t = tagOf(el);
    if (t !== "iframe" && t !== "frame") return null;
    const known = this.parsed.get(el);
    if (known) return known;
    try {
      const live = (el as HTMLIFrameElement).contentDocument;
      if (live && live.documentElement && live.documentElement.hasAttribute("data-cf")) {
        this.liveDocs.add(live);
        return live;
      }
    } catch {
      /* cross-origin */
    }
    const src = el.getAttribute("srcdoc");
    if (!src) return null;
    const d = parseHtml(src);
    this.parsed.set(el, d);
    this.frameOf.set(d, el);
    return d;
  }

  /** Visit every element under a node (shadow roots, template contents and frames included). */
  walk(n: Node, visit: (el: Element) => void | "skip") {
    const go = (node: Node) => {
      if (isElement(node)) {
        if (visit(node) === "skip") return;
        const sr = (node as HTMLElement).shadowRoot;
        if (sr) for (const c of Array.from(sr.childNodes)) go(c);
        const tc = templateContent(node);
        if (tc) {
          this.templateOf.set(tc, node);
          for (const c of Array.from(tc.childNodes)) go(c);
          return;
        }
        const f = this.frameDocOf(node);
        if (f) go(f);
      }
      for (const c of Array.from(node.childNodes)) go(c);
    };
    go(n);
  }

  /** Index a subtree's ids (after inserting it). The first holder of an id wins. */
  index(n: Node) {
    this.walk(n, (el) => {
      const id = el.getAttribute("data-cf");
      if (id && !this.byId.has(id)) this.byId.set(id, el);
    });
  }

  /** Forget a subtree's ids (after removing it). */
  unindex(n: Node) {
    this.walk(n, (el) => {
      const id = el.getAttribute("data-cf");
      if (id && this.byId.get(id) === el) this.byId.delete(id);
      const t = tagOf(el);
      if (t === "iframe" || t === "frame") {
        const d = this.parsed.get(el);
        if (d) this.parsed.delete(el), this.frameOf.delete(d), this.dirty.delete(d);
      }
    });
  }

  /** A free id `${prefix}${k}` (smallest k ≥ 1), reserved at once. Deterministic for the same document and ops. */
  fresh(prefix: string, el: Element): string {
    let k = 1;
    while (this.byId.has(`${prefix}${k}`)) k++;
    const id = `${prefix}${k}`;
    el.setAttribute("data-cf", id);
    this.byId.set(id, el);
    return id;
  }

  /** Give every element in a new subtree (not yet indexed) a fresh id; ids it carries are kept when still free. */
  assignIds(root: Node, prefix: string, keepFree = false) {
    this.walk(root, (el) => {
      if (tagOf(el) === "template") return; // shadow root templates aren't elements of the page
      const own = el.getAttribute("data-cf");
      if (keepFree && own && !this.byId.has(own)) this.byId.set(own, el);
      else this.fresh(prefix, el), this.touch(el);
    });
  }

  /** Note that a node's document changed (so a parsed frame is written back to its srcdoc). */
  touch(n: Node) {
    let d: Document | null = n.nodeType === DOCUMENT ? (n as Document) : n.ownerDocument;
    while (d && this.frameOf.has(d)) {
      this.dirty.add(d);
      d = this.frameOf.get(d)!.ownerDocument;
    }
  }

  /** Every parsed frame document (for global ops, which may change any of them). */
  touchAll() {
    for (const d of this.frameOf.keys()) this.dirty.add(d);
  }

  /** Write changed frames back into their srcdoc, innermost first. */
  flush() {
    const depth = (d: Document) => {
      let k = 0;
      for (let x: Document | null = d; x && this.frameOf.has(x); x = this.frameOf.get(x)!.ownerDocument) k++;
      return k;
    };
    const docs = [...this.dirty].sort((a, b) => depth(b) - depth(a));
    for (const d of docs) {
      const frame = this.frameOf.get(d);
      if (frame && this.attached(frame)) frame.setAttribute("srcdoc", serialize(d));
    }
    this.dirty.clear();
  }
}

/** A deep copy that also copies template contents and attached shadow roots (cloneNode does neither reliably). */
export function cloneDeep<T extends Node>(n: T, doc: Document): T {
  if (isElement(n)) {
    const el = n as Element;
    const copy = isHtmlEl(el) ? doc.createElement(tagOf(el)) : doc.createElementNS(el.namespaceURI!, el.tagName);
    for (const a of Array.from(el.attributes)) copy.setAttribute(a.name, a.value);
    const sr = (el as HTMLElement).shadowRoot;
    if (sr) {
      try {
        const root = (copy as HTMLElement).attachShadow({ mode: "open", delegatesFocus: sr.delegatesFocus });
        for (const c of Array.from(sr.childNodes)) root.appendChild(cloneDeep(c, doc));
      } catch {
        /* not a valid shadow host here */
      }
    }
    const host = childHost(copy);
    for (const c of kids(el)) host.appendChild(cloneDeep(c, doc));
    return copy as unknown as T;
  }
  if (isText(n)) return doc.createTextNode((n as unknown as Text).data) as unknown as T;
  if (n.nodeType === COMMENT) return doc.createComment((n as unknown as Comment).data) as unknown as T;
  return n.cloneNode(true) as T;
}

/** Parse an HTML fragment in a document's context (inert: a template, so nothing loads or runs). */
export function parseFragment(doc: Document, html: string): DocumentFragment {
  const t = doc.createElement("template");
  t.innerHTML = html;
  const frag = doc.createDocumentFragment();
  for (const c of kids(t)) frag.appendChild(cloneDeep(c, doc));
  return frag;
}
