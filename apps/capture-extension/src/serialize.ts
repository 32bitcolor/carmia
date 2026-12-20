/**
 * Serialize the live page into a static, script-free HTML document (cf-capture/1).
 *
 * Runs synchronously so a click-to-capture snapshot shows the page exactly as it was before the
 * click. Every element gets a stable id in `data-cf` (document order, across shadow roots and
 * same-origin frames), which anchors and edits refer to.
 *
 * - CSS is read from the CSSOM (what's in effect, including adopted and JS-inserted sheets) and
 *   written as <style> where each sheet was. Cross-origin sheets can't be read here: they become
 *   <style data-cf-href="…"> placeholders the service worker fills.
 * - URLs are made absolute (<base> is dropped); the server swaps known asset URLs for its copies.
 * - Form state is written into attributes; password fields are always emptied.
 * - Open and closed shadow roots become declarative shadow DOM.
 * - Same-origin iframes are captured recursively into srcdoc; cross-origin ones become placeholders.
 * - <canvas> becomes an <img> of its pixels; <video> becomes its current frame as the poster.
 * - Scripts, event handlers, javascript: URLs, meta refresh and <base> are left out.
 */

export interface Serialized {
  html: string;
  /** Elements scrolled away from 0 (the document's scrolling element included). */
  scroll: { cf: string; x: number; y: number }[];
  /** Cross-origin stylesheets to fetch and inline into their placeholders. */
  sheets: string[];
  /** Count of elements given an id. */
  elements: number;
  /** The id given to a live element (for the click-to-capture anchor). */
  idOf: (el: Element) => string | undefined;
}

export interface SerializeOptions {
  /** Elements to leave out entirely (the capture bar's host). */
  ignore?: (el: Element) => boolean;
  /** Closed shadow roots (chrome.dom.openOrClosedShadowRoot in a content script). */
  shadowRootOf?: (el: Element) => ShadowRoot | null;
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const SKIP = new Set(["script", "noscript", "base", "object", "applet"]);
const URL_ATTRS = new Set(["src", "href", "poster", "action", "formaction", "background", "data", "xlink:href"]);
/** Raw-text elements whose content isn't escaped. */
const RAW = new Set(["style", "xmp", "iframe", "noembed", "noframes", "plaintext"]);

/**
 * What browser agents draw on top of the page while they work, never part of the app: Claude in Chrome's glowing
 * frame, its "Claude is working here" tag and its pointer (all ids claude-…), and the stylesheets they bring.
 */
const AGENT_ID = /^claude-(agent-glow-border|page-tag|cursor|phantom-cursor)/;
const AGENT_CSS = /#claude-(agent-glow-border|page-tag|cursor|phantom-cursor)/;
export function isAgentOverlay(el: Element): boolean {
  if (el.id && AGENT_ID.test(el.id)) return true;
  return el.tagName === "STYLE" && AGENT_CSS.test(el.textContent ?? "");
}

const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\u00a0/g, "&nbsp;");
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\u00a0/g, "&nbsp;");

function absolute(url: string, base: string): string {
  const u = url.trim();
  if (!u || u.startsWith("#") || /^(data|blob|about|mailto|tel):/i.test(u)) return u;
  try {
    return new URL(u, base).href;
  } catch {
    return u;
  }
}

/** Make every url(…) in CSS text absolute against the sheet's own address. */
export function absoluteCssUrls(css: string, base: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_m, q: string, u: string) => `url(${q || '"'}${absolute(u, base)}${q || '"'})`);
}

function srcsetAbsolute(v: string, base: string): string {
  return v
    .split(",")
    .map((part) => {
      const [u, ...d] = part.trim().split(/\s+/);
      return u ? [absolute(u, base), ...d].join(" ") : "";
    })
    .filter(Boolean)
    .join(", ");
}

/** A stylesheet's rules as text, or null when its rules can't be read (cross-origin). */
function sheetText(sheet: CSSStyleSheet, base: string, depth = 0): string | null {
  let rules: CSSRuleList;
  try {
    rules = sheet.cssRules;
  } catch {
    return null;
  }
  const own = sheet.href ?? base;
  let out = "";
  for (const rule of Array.from(rules)) {
    // Inline @import'ed sheets (their rules are readable when same-origin) so nothing is fetched at view time.
    if (rule instanceof CSSImportRule && rule.styleSheet && depth < 8) {
      const inner = sheetText(rule.styleSheet, own, depth + 1);
      const media = rule.media?.mediaText;
      if (inner !== null) {
        out += media ? `@media ${media}{${inner}}\n` : inner + "\n";
        continue;
      }
    }
    out += absoluteCssUrls(rule.cssText, own) + "\n";
  }
  return out;
}

export function serialize(doc: Document, opts: SerializeOptions = {}): Serialized {
  let next = 1;
  const ids = new WeakMap<Node, string>();
  const scroll: Serialized["scroll"] = [];
  const sheets = new Set<string>();
  const shadowOf = (el: Element) => (el as HTMLElement).shadowRoot ?? opts.shadowRootOf?.(el) ?? null;

  const idOf = (el: Element) => {
    let id = ids.get(el);
    if (!id) ids.set(el, (id = String(next++)));
    return id;
  };

  /** <style> for a sheet owned by <link> or <style>, or a placeholder when it can't be read. */
  const styleFor = (sheet: CSSStyleSheet | null, base: string, media: string, owner: Element) => {
    const m = media ? ` media="${escAttr(media)}"` : "";
    if (!sheet) {
      // A <style> with no sheet (disabled, or not parsed yet): keep its text.
      return owner.tagName === "STYLE" ? `<style${m}>${absoluteCssUrls(owner.textContent ?? "", base)}</style>` : "";
    }
    if (sheet.disabled) return "";
    const text = sheetText(sheet, base);
    if (text === null && sheet.href) {
      sheets.add(sheet.href);
      return `<style${m} data-cf-href="${escAttr(sheet.href)}"></style>`;
    }
    return `<style${m}>${text ?? ""}</style>`;
  };

  const adopted = (root: Document | ShadowRoot, base: string) =>
    (root.adoptedStyleSheets ?? [])
      .map((s) => sheetText(s, base) ?? "")
      .filter((css) => !AGENT_CSS.test(css))
      .map((css) => `<style data-cf-adopted>${css}</style>`)
      .join("");

  function attrs(el: Element, base: string, skip: Set<string> = new Set()): string {
    let out = "";
    for (const a of Array.from(el.attributes)) {
      const name = a.name.toLowerCase();
      if (skip.has(name) || name.startsWith("on") || name === "data-cf" || name === "nonce" || name === "integrity") continue;
      let v = a.value;
      if (URL_ATTRS.has(name)) {
        if (/^\s*javascript:/i.test(v)) continue;
        v = absolute(v, base);
      } else if (name === "srcset" || name === "imagesrcset") v = srcsetAbsolute(v, base);
      else if (name === "style") {
        if (!v.trim()) continue;
        v = absoluteCssUrls(v, base);
      }
      out += ` ${a.name}="${escAttr(v)}"`;
    }
    return out;
  }

  function frameDoc(frame: HTMLIFrameElement | HTMLFrameElement): Document | null {
    try {
      const d = frame.contentDocument;
      return d && d.documentElement ? d : null;
    } catch {
      return null;
    }
  }

  function canvasImage(c: HTMLCanvasElement): string | null {
    try {
      return c.width && c.height ? c.toDataURL("image/png") : null;
    } catch {
      return null; // tainted by cross-origin pixels
    }
  }

  function videoFrame(v: HTMLVideoElement): string | null {
    try {
      if (!v.videoWidth || v.readyState < 2) return null;
      const c = v.ownerDocument.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0);
      return c.toDataURL("image/jpeg", 0.85);
    } catch {
      return null;
    }
  }

  function children(parent: Node, base: string): string {
    let out = "";
    for (let n = parent.firstChild; n; n = n.nextSibling) out += node(n, base);
    return out;
  }

  function shadow(root: ShadowRoot, base: string): string {
    const mode = "open"; // closed roots are written open: nothing runs, so the difference doesn't matter
    const deleg = root.delegatesFocus ? " shadowrootdelegatesfocus" : "";
    return `<template shadowrootmode="${mode}"${deleg}>${adopted(root, base)}${children(root, base)}</template>`;
  }

  function node(n: Node, base: string): string {
    if (n.nodeType === Node.TEXT_NODE) {
      const p = n.parentNode as Element | null;
      const t = n.nodeValue ?? "";
      return p && p.nodeType === Node.ELEMENT_NODE && RAW.has(p.tagName.toLowerCase()) ? t : escText(t);
    }
    if (n.nodeType === Node.COMMENT_NODE || n.nodeType !== Node.ELEMENT_NODE) return "";
    const el = n as Element;
    if (opts.ignore?.(el) || isAgentOverlay(el)) return "";
    const tag = el.tagName.toLowerCase();
    const isHtml = el.namespaceURI === "http://www.w3.org/1999/xhtml";
    const name = isHtml ? tag : el.tagName; // keep SVG camelCase (foreignObject, linearGradient…)
    if (isHtml && SKIP.has(tag)) return "";
    if (isHtml && tag === "template") return ""; // inert content; shadow roots are written from the live root
    if (isHtml && tag === "meta" && /refresh/i.test(el.getAttribute("http-equiv") ?? "")) return "";

    // Stylesheets: written from the CSSOM where they sit.
    if (isHtml && tag === "link") {
      const rel = (el.getAttribute("rel") ?? "").toLowerCase();
      if (/\bstylesheet\b/.test(rel)) return styleFor((el as HTMLLinkElement).sheet as CSSStyleSheet | null, base, el.getAttribute("media") ?? "", el);
      if (!/\b(icon|apple-touch-icon)\b/.test(rel)) return ""; // preload, modulepreload, manifest…: nothing to keep
    }
    if (isHtml && tag === "style") {
      const out = styleFor((el as HTMLStyleElement).sheet as CSSStyleSheet | null, base, el.getAttribute("media") ?? "", el);
      return AGENT_CSS.test(out) ? "" : out;
    }

    const id = idOf(el);
    const sx = el.scrollLeft, sy = el.scrollTop;
    if ((sx || sy) && el !== el.ownerDocument.documentElement && el !== el.ownerDocument.body) scroll.push({ cf: id, x: sx, y: sy });

    // Replaced content.
    if (isHtml && tag === "canvas") {
      const img = canvasImage(el as HTMLCanvasElement);
      const r = el.getBoundingClientRect();
      const size = `width:${r.width}px;height:${r.height}px;`;
      const style = escAttr(size + absoluteCssUrls(el.getAttribute("style") ?? "", base));
      return `<img data-cf="${id}" data-cf-canvas${attrs(el, base, new Set(["style", "width", "height"]))} style="${style}"${img ? ` src="${img}"` : ""} alt="${escAttr(el.getAttribute("aria-label") ?? "")}">`;
    }
    if (isHtml && (tag === "iframe" || tag === "frame")) {
      const d = frameDoc(el as HTMLIFrameElement);
      const skip = new Set(["src", "srcdoc", "sandbox", "allow"]);
      if (!d) return `<iframe data-cf="${id}" data-cf-crossorigin${attrs(el, base, skip)}></iframe>`;
      const inner = documentHtml(d);
      return `<iframe data-cf="${id}"${attrs(el, base, skip)} srcdoc="${escAttr(inner)}"></iframe>`;
    }

    let extra = "";
    const skip = new Set<string>();
    if (isHtml && tag === "input") {
      const i = el as HTMLInputElement;
      skip.add("value").add("checked");
      if (i.type === "password") extra += ` value=""`;
      else if (i.type === "checkbox" || i.type === "radio") extra += i.checked ? " checked" : "";
      else if (i.type !== "file") extra += ` value="${escAttr(i.value)}"`;
    } else if (isHtml && tag === "option") {
      skip.add("selected");
      if ((el as HTMLOptionElement).selected) extra += " selected";
    } else if (isHtml && tag === "details") {
      skip.add("open");
      if ((el as HTMLDetailsElement).open) extra += " open";
    } else if (isHtml && tag === "dialog") {
      skip.add("open");
      if ((el as HTMLDialogElement).open) extra += " open";
    } else if (isHtml && tag === "video") {
      const poster = videoFrame(el as HTMLVideoElement);
      skip.add("autoplay").add("src");
      if (poster) skip.add("poster"), (extra += ` poster="${poster}"`);
      extra += " preload=\"none\"";
    } else if (isHtml && tag === "audio") {
      skip.add("autoplay");
    } else if (isHtml && tag === "img") {
      // A lazy image that never loaded would stay empty: ask for it eagerly.
      skip.add("loading");
      const img = el as HTMLImageElement;
      if (img.currentSrc && !el.getAttribute("srcset")) skip.add("src"), (extra += ` src="${escAttr(absolute(img.currentSrc, base))}"`);
    }

    const open = `<${name} data-cf="${id}"${attrs(el, base, skip)}${extra}>`;
    if (isHtml && VOID.has(tag)) return open;

    let inner = "";
    if (isHtml && tag === "textarea") inner = escText((el as HTMLTextAreaElement).value);
    else {
      const root = shadowOf(el);
      if (root) inner += shadow(root, base);
      inner += children(el, base);
    }
    return open + inner + `</${name}>`;
  }

  function documentHtml(d: Document): string {
    const base = d.baseURI;
    const root = d.documentElement;
    const se = (d.scrollingElement ?? root) as Element;
    if (se.scrollTop || se.scrollLeft) scroll.push({ cf: idOf(root), x: se.scrollLeft, y: se.scrollTop });
    const dt = d.doctype ? "<!doctype html>" : "";
    // Adopted sheets apply after every other sheet: put them at the end of <head>.
    const html = node(root, base);
    const extra = adopted(d, base);
    return dt + (extra ? html.replace(/<\/head>/i, extra + "</head>") : html);
  }

  const html = documentHtml(doc);
  return { html, scroll, sheets: [...sheets], elements: next - 1, idOf: (el) => ids.get(el) };
}
