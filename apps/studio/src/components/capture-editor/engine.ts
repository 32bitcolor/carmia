/**
 * The editor's door to the capture engine (`@carmia/capture`, docs/capture/EDITOR-CONTRACT.md).
 *
 * The editor applies ops to the live, same-origin iframe document for preview. When the engine's
 * `applyOpsToDocument` is exported by `@carmia/capture` it is used; until then a minimal stand-in
 * below does the same job for preview only (the server is what makes versions).
 *
 * Everything marked `// TEMP until engine merges` is deleted once the engine lands.
 */
import * as capture from "@carmia/capture";
import { OP_ATTRS, sanitize, type CaptureOp } from "@carmia/capture";

export type { CaptureOp } from "@carmia/capture";

/** Where an uploaded capture asset is served (the editor's iframe CSP allows 'self'). */
export const assetUrl = (sha256: string) => `/api/captures/assets/${sha256}`;

type ApplyFn = (doc: Document, ops: CaptureOp[]) => { skipped: number[] };
const engineApply = (capture as unknown as { applyOpsToDocument?: ApplyFn }).applyOpsToDocument;

/** True once the real engine is merged (the stand-in is unused from then on). */
export const hasEngine = typeof engineApply === "function";

/**
 * Apply ops to a live document. Returns the indexes of skipped ops.
 * cf-asset: references written by IMAGE/BACKGROUND ops are pointed at the asset route so they load in the preview.
 */
export function applyOps(doc: Document, ops: CaptureOp[]): number[] {
  if (!ops.length) return [];
  const skipped = engineApply ? engineApply(doc, ops).skipped : tempApply(doc, ops);
  if (engineApply) resolveAssetRefs(doc);
  return skipped;
}

/** The engine stores `cf-asset:<sha>`; in the live preview those must be real URLs. */
function resolveAssetRefs(doc: Document) {
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>("[src^='cf-asset:'], [style*='cf-asset:']"))) {
    const src = el.getAttribute("src");
    if (src?.startsWith("cf-asset:")) el.setAttribute("src", assetUrl(src.slice(9)));
    const st = el.getAttribute("style");
    if (st?.includes("cf-asset:")) el.setAttribute("style", st.replace(/cf-asset:([0-9a-f]{64})/g, (_m, s: string) => assetUrl(s)));
  }
}

/**
 * Styles for the attributes ops write (OP_ATTRS). The renderer will add these to every rendered capture;
 * until it does, the editor adds them to its own preview.
 */
// TEMP until engine merges (renderCapture styles OP_ATTRS itself)
export const TEMP_OP_CSS = `
[${OP_ATTRS.hidden}]{display:none!important}
[${OP_ATTRS.overlay}]{pointer-events:none!important}
[${OP_ATTRS.overlay}] *{pointer-events:none!important}
[data-cf-embed]{display:grid;place-items:center;min-height:180px;aspect-ratio:16/9;background:#111;color:#fff;font:600 14px system-ui;border-radius:8px}
`;

export function ensureTempCss(doc: Document) {
  if (hasEngine || doc.querySelector("style[data-cf-editor-temp]")) return;
  const s = doc.createElement("style");
  s.setAttribute("data-cf-editor-temp", "");
  s.textContent = TEMP_OP_CSS;
  (doc.head ?? doc.documentElement).appendChild(s);
}

/* ------------------------------------------------------------------------------------------------ */
// TEMP until engine merges: a preview-only implementation of the contract's ops on a live DOM.

const BLOCK = "█";
const VIDEO_HOSTS = /^(https?:\/\/)?([\w-]+\.)*(youtube\.com|youtu\.be|vimeo\.com|loom\.com|wistia\.(com|net)|vidyard\.com)\//i;

function tempApply(doc: Document, ops: CaptureOp[]): number[] {
  const skipped: number[] = [];
  ops.forEach((op, i) => {
    try {
      if (!tempOne(doc, op)) skipped.push(i);
    } catch {
      skipped.push(i);
    }
  });
  return skipped;
}

/** Elements live in the iframe's realm, so `instanceof` against this window's classes never matches: check tags. */
export const isField = (el: Element): el is HTMLInputElement | HTMLTextAreaElement => el.tagName === "INPUT" || el.tagName === "TEXTAREA";

const byId = (doc: Document, id: string) => capture.findCf(doc, id) as HTMLElement | null;

/** Give every element under root without an id (or with one already used elsewhere) a fresh one. */
function freshIds(doc: Document, root: Element, prefix: string) {
  let n = 0;
  for (const el of Array.from(root.querySelectorAll("*"))) {
    const id = el.getAttribute("data-cf");
    if (id && doc.querySelectorAll(`[data-cf="${CSS.escape(id)}"]`).length === 1) continue;
    let next: string;
    do next = `${prefix}-n${++n}`;
    while (doc.querySelector(`[data-cf="${CSS.escape(next)}"]`));
    el.setAttribute("data-cf", next);
  }
}

function textNodes(root: Node): Text[] {
  const out: Text[] = [];
  const w = root.ownerDocument!.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement?.tagName;
    if (p !== "STYLE" && p !== "SCRIPT") out.push(n as Text);
  }
  return out;
}

function tempOne(doc: Document, op: CaptureOp): boolean {
  if (op.op === "FIND_REPLACE") return tempFindReplace(doc, op);
  const el = byId(doc, op.id);
  if (!el) return false;
  switch (op.op) {
    case "TEXT": {
      if (isField(el)) {
        if (op.field === "placeholder") el.setAttribute("placeholder", op.text);
        else if (el.tagName === "TEXTAREA") el.textContent = op.text;
        else el.setAttribute("value", op.text);
        if (op.field !== "placeholder") el.value = op.text;
        return true;
      }
      const own = Array.from(el.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE);
      const t = doc.createTextNode(op.text);
      if (own[0]) el.replaceChild(t, own[0]);
      else el.appendChild(t);
      own.slice(1).forEach((n) => n.remove());
      return true;
    }
    case "HTML":
      el.innerHTML = sanitize(op.html);
      freshIds(doc, el, op.id);
      return true;
    case "STYLE":
      for (const s of op.set) {
        if (s.value === null) el.style.removeProperty(s.property);
        else {
          const imp = /!important\s*$/.test(s.value);
          el.style.setProperty(s.property, s.value.replace(/\s*!important\s*$/, ""), imp ? "important" : "");
        }
      }
      return true;
    case "ATTR":
      for (const a of op.set) {
        if (/^on/i.test(a.name) || a.name === "data-cf") continue;
        if (a.value === null) el.removeAttribute(a.name);
        else if (!/^\s*javascript:/i.test(a.value)) el.setAttribute(a.name, a.value);
      }
      return true;
    case "HIDE":
      if (op.hidden) el.setAttribute(OP_ATTRS.hidden, "");
      else el.removeAttribute(OP_ATTRS.hidden);
      return true;
    case "BLUR":
      if (op.px > 0) {
        el.setAttribute(OP_ATTRS.blur, String(op.px));
        el.style.setProperty("filter", `blur(${op.px}px)`);
      } else {
        el.removeAttribute(OP_ATTRS.blur);
        el.style.removeProperty("filter");
      }
      return true;
    case "REDACT":
      for (const t of textNodes(el)) t.data = t.data.replace(/\S/g, BLOCK);
      for (const e of [el, ...Array.from(el.querySelectorAll("*"))]) {
        for (const a of ["alt", "title", "aria-label", "placeholder", "value"]) {
          const v = e.getAttribute(a);
          if (v) e.setAttribute(a, v.replace(/\S/g, BLOCK));
        }
        if (isField(e)) e.value = e.value.replace(/\S/g, BLOCK);
      }
      return true;
    case "DELETE":
      el.remove();
      return true;
    case "DUPLICATE": {
      if (doc.querySelector(`[data-cf="${CSS.escape(op.newId)}"]`)) return true; // idempotent
      const copy = el.cloneNode(true) as HTMLElement;
      copy.setAttribute("data-cf", op.newId);
      let n = 0;
      for (const d of Array.from(copy.querySelectorAll("[data-cf]"))) d.setAttribute("data-cf", `${op.newId}-${++n}`);
      el.after(copy);
      return true;
    }
    case "IMAGE":
      el.removeAttribute("srcset");
      el.setAttribute(el.tagName === "image" ? "href" : "src", assetUrl(op.sha256));
      return true;
    case "BACKGROUND":
      if (op.sha256 === null) {
        for (const p of ["background-image", "background-position", "background-size", "background-repeat"]) el.style.removeProperty(p);
        return true;
      }
      el.style.setProperty("background-image", `url("${assetUrl(op.sha256)}")`);
      if (op.position) el.style.setProperty("background-position", op.position);
      if (op.size) el.style.setProperty("background-size", op.size);
      if (op.repeat) el.style.setProperty("background-repeat", op.repeat);
      return true;
    case "INSERT":
    case "EMBED": {
      const html =
        op.op === "INSERT"
          ? sanitize(op.html)
          : VIDEO_HOSTS.test(op.url)
            ? `<div data-cf-embed="${op.url.replace(/"/g, "&quot;")}">▶ Video: ${new URL(op.url.startsWith("http") ? op.url : `https://${op.url}`).hostname}</div>`
            : null;
      if (html === null) return false;
      const where = { before: "beforebegin", after: "afterend", prepend: "afterbegin", append: "beforeend" } as const;
      const tpl = doc.createElement("template");
      tpl.innerHTML = html;
      const wrap = doc.createElement("div");
      wrap.append(tpl.content);
      freshIds(doc, wrap, `${op.id}-i`);
      const kids = Array.from(wrap.children);
      // afterend/afterbegin insert at a fixed point: add the last first to keep the order.
      for (const c of op.position === "after" || op.position === "prepend" ? kids.reverse() : kids) el.insertAdjacentElement(where[op.position], c);
      return true;
    }
    case "UP_TO_DATE": {
      for (const t of textNodes(el)) {
        const at = t.data.indexOf(op.dateText);
        if (at < 0) continue;
        const rest = t.splitText(at);
        rest.splitText(op.dateText.length);
        const span = doc.createElement("span");
        span.setAttribute(OP_ATTRS.upToDate, JSON.stringify({ format: op.format, offset: op.offset ?? null }));
        rest.replaceWith(span);
        span.append(rest);
        return true;
      }
      return !!el.querySelector(`[${OP_ATTRS.upToDate}]`);
    }
    case "FORCE_HOVER":
      if (op.on) el.setAttribute(OP_ATTRS.hover, "");
      else el.removeAttribute(OP_ATTRS.hover);
      return true;
    case "SCROLL": {
      const attr = op.axis === "x" ? OP_ATTRS.scrollX : OP_ATTRS.scrollY;
      el.setAttribute(attr, `${op.offset ?? 0}${op.lock ? ";lock" : ""}`);
      const target = el === doc.documentElement || el === doc.body ? (doc.scrollingElement as HTMLElement) : el;
      if (op.offset !== undefined) {
        if (op.axis === "x") target.scrollLeft = op.offset;
        else target.scrollTop = op.offset;
      }
      return true;
    }
    case "OVERLAY":
      if (op.on) el.setAttribute(OP_ATTRS.overlay, "");
      else el.removeAttribute(OP_ATTRS.overlay);
      return true;
    case "TETHER":
      if (op.to === null) el.removeAttribute(OP_ATTRS.tether);
      else el.setAttribute(OP_ATTRS.tether, `${op.to};${op.dx ?? 0};${op.dy ?? 0}`);
      return true;
    case "SCROLL_SYNC":
      if (op.with === null) el.removeAttribute(OP_ATTRS.scrollSync);
      else el.setAttribute(OP_ATTRS.scrollSync, op.with);
      return true;
    case "ANIMATE_TEXT":
      if (op.delay === null) el.removeAttribute(OP_ATTRS.animate);
      else el.setAttribute(OP_ATTRS.animate, String(Math.max(0, Math.min(60, op.delay))));
      return true;
  }
  return false;
}

function tempFindReplace(doc: Document, op: Extract<CaptureOp, { op: "FIND_REPLACE" }>): boolean {
  if (!op.find) return false;
  if (op.kind === "text") {
    const re = textPattern(op.find, op);
    for (const t of textNodes(doc.body ?? doc.documentElement)) if (re.test(t.data)) t.data = t.data.replace(re, op.replace);
    for (const e of Array.from(doc.querySelectorAll("[alt],[title],[aria-label],[placeholder],input[value]"))) {
      for (const a of ["alt", "title", "aria-label", "placeholder", "value"]) {
        const v = e.getAttribute(a);
        if (v && re.test(v)) e.setAttribute(a, v.replace(re, op.replace));
      }
      if (isField(e) && re.test(e.value)) e.value = e.value.replace(re, op.replace);
    }
    return true;
  }
  if (op.kind === "image") {
    const from = assetUrl(op.find);
    const to = assetUrl(op.replace);
    for (const e of Array.from(doc.querySelectorAll<HTMLElement>("[src],[style],[srcset]"))) {
      for (const a of ["src", "style", "srcset"]) {
        const v = e.getAttribute(a);
        if (v?.includes(from)) e.setAttribute(a, v.split(from).join(to));
      }
    }
    for (const s of Array.from(doc.querySelectorAll("style"))) if (s.textContent?.includes(from)) s.textContent = s.textContent.split(from).join(to);
    return true;
  }
  // color: inline styles and stylesheets, in hex and rgb() spellings.
  const hex = op.find.toLowerCase();
  const rgb = hexToRgb(hex);
  const pats = [new RegExp(escapeRe(hex), "gi")];
  if (rgb) pats.push(new RegExp(`rgba?\\(\\s*${rgb[0]}\\s*,\\s*${rgb[1]}\\s*,\\s*${rgb[2]}\\s*(,\\s*1\\s*)?\\)`, "gi"), new RegExp(`rgb\\(\\s*${rgb[0]}\\s+${rgb[1]}\\s+${rgb[2]}\\s*\\)`, "gi"));
  const swap = (s: string) => pats.reduce((acc, p) => acc.replace(p, op.replace), s);
  for (const e of Array.from(doc.querySelectorAll<HTMLElement>("[style]"))) e.setAttribute("style", swap(e.getAttribute("style")!));
  for (const s of Array.from(doc.querySelectorAll("style"))) if (s.textContent) s.textContent = swap(s.textContent);
  return true;
}

/* ------------------------------------------------------------------------------------------------ */

export const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function textPattern(find: string, opts: { matchCase?: boolean; wholeWord?: boolean }) {
  const body = escapeRe(find);
  return new RegExp(opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${body}(?![\\p{L}\\p{N}_])` : body, opts.matchCase ? "gu" : "giu");
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1]!.length === 3 ? m[1]!.replace(/./g, (c) => c + c) : m[1]!;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
