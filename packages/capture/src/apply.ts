/**
 * The capture editor engine: applies typed ops (ops.ts) to a capture's DOM.
 *
 * `applyOpsToDocument` runs on a real DOM: the editor's same-origin iframe (live preview) or a parsed
 * document on the server (`applyOps` in `@carmia/capture/server`). Both give the same result, including
 * the fresh data-cf ids of new elements, which depend only on the document and the ops.
 *
 * Rules every op follows:
 * - An op whose target id doesn't resolve, or whose arguments are invalid, is skipped (reported, not fatal).
 * - Markup that comes in (HTML, INSERT) is sanitized twice: the string sanitizer, then a DOM pass.
 * - New elements get fresh ids `${target}-<letter><k>`: the smallest free k, so replaying gives the same ids.
 * - Ops are idempotent where they can be: applying the same op twice is the same as once.
 */
import { safeCssValue, CSS_PROPERTY, hoverRewrite, mapDeclBlocks, parseColor, replaceColorInDecls, setDecls } from "./css";
import { parseDate, type DateSpec } from "./dates";
import { CaptureTree, cloneDeep, isElement, isRootish, isText, kids, NON_TEXT, parseFragment, tagOf, childHost, TEXT, ELEMENT } from "./dom";
import { OP_ATTRS, type CaptureOp } from "./ops";
import { sanitize } from "./render";

const SHA = /^[0-9a-f]{64}$/;
const MAX_BLUR = 30;
const MAX_TYPE_DELAY = 60;

/* ------------------------------------------------------------------ validation */

const str = (v: unknown, max = 100_000): v is string => typeof v === "string" && v.length <= max;
const id = (v: unknown): v is string => typeof v === "string" && /^[\w.:-]{1,80}$/.test(v);
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
const POSITIONS = ["before", "after", "prepend", "append"] as const;

/** Is this a well-formed op? (Shape only: whether its target exists is decided when applying.) */
export function isCaptureOp(o: unknown): o is CaptureOp {
  if (!o || typeof o !== "object") return false;
  const x = o as Record<string, unknown>;
  switch (x.op) {
    case "TEXT": return id(x.id) && str(x.text) && (x.field === undefined || oneOf(x.field, ["value", "placeholder"] as const));
    case "HTML": return id(x.id) && str(x.html, 2_000_000);
    case "STYLE": return id(x.id) && Array.isArray(x.set) && x.set.length <= 200 && x.set.every((s) => s && str(s.property, 200) && (s.value === null || str(s.value, 4000)));
    case "ATTR": return id(x.id) && Array.isArray(x.set) && x.set.length <= 100 && x.set.every((s) => s && str(s.name, 200) && (s.value === null || str(s.value, 100_000)));
    case "HIDE": return id(x.id) && typeof x.hidden === "boolean";
    case "BLUR": return id(x.id) && num(x.px);
    case "REDACT": case "DELETE": return id(x.id);
    case "DUPLICATE": return id(x.id) && id(x.newId);
    case "IMAGE": return id(x.id) && str(x.sha256) && str(x.mime, 200);
    case "BACKGROUND": return id(x.id) && (x.sha256 === null || str(x.sha256)) && [x.position, x.size, x.repeat].every((v) => v === undefined || str(v, 200));
    case "INSERT": return id(x.id) && oneOf(x.position, POSITIONS) && str(x.html, 2_000_000);
    case "EMBED": return id(x.id) && oneOf(x.position, POSITIONS) && str(x.url, 2000);
    case "FIND_REPLACE": return oneOf(x.kind, ["text", "image", "color"] as const) && str(x.find, 10_000) && x.find.length > 0 && str(x.replace, 10_000) && [x.matchCase, x.wholeWord].every((v) => v === undefined || typeof v === "boolean");
    case "UP_TO_DATE": {
      const off = x.offset as Record<string, unknown> | undefined;
      return id(x.id) && str(x.dateText, 200) && str(x.format, 200) && (off === undefined || (oneOf(off?.unit, ["hour", "day", "week", "month", "year"] as const) && num(off.count) && oneOf(off.direction, ["past", "future"] as const))) && (x.rangeStartText === undefined || str(x.rangeStartText, 200)) && (x.rangeStartFormat === undefined || str(x.rangeStartFormat, 200));
    }
    case "FORCE_HOVER": case "OVERLAY": return id(x.id) && typeof x.on === "boolean";
    case "SCROLL": return id(x.id) && oneOf(x.axis, ["x", "y"] as const) && (x.offset === undefined || num(x.offset)) && (x.lock === undefined || typeof x.lock === "boolean");
    case "TETHER": return id(x.id) && (x.to === null || id(x.to)) && (x.dx === undefined || num(x.dx)) && (x.dy === undefined || num(x.dy));
    case "SCROLL_SYNC": return id(x.id) && (x.with === null || id(x.with));
    case "ANIMATE_TEXT": return id(x.id) && (x.delay === null || num(x.delay));
    default: return false;
  }
}

/** Validate a list of ops from outside (an API body, an assistant). Errors name the index and op. */
export function parseOps(input: unknown, max = 5000): { ops: CaptureOp[]; errors: string[] } {
  if (!Array.isArray(input)) return { ops: [], errors: ["ops must be an array."] };
  if (input.length > max) return { ops: [], errors: [`Too many ops (${input.length}; at most ${max}).`] };
  const errors: string[] = [];
  input.forEach((o, i) => {
    if (!isCaptureOp(o)) errors.push(`ops[${i}]: not a valid ${typeof (o as { op?: unknown })?.op === "string" ? (o as { op: string }).op : "op"} (see the CaptureOp types).`);
  });
  return { ops: errors.length ? [] : (input as CaptureOp[]), errors };
}

/* ------------------------------------------------------------------ helpers */

/** Remove anything executable or out of place from markup that comes in (after the string sanitizer). */
function scrub(root: Node, opts: { insert: boolean }) {
  const BANNED = new Set(["script", "noscript", "iframe", "frame", "frameset", "object", "embed", "applet", "base", "meta", "link", "portal", "template"]);
  if (opts.insert) for (const t of ["form", "input", "select", "textarea", "button"]) BANNED.add(t);
  const bad: Element[] = [];
  const walk = (n: Node) => {
    for (const c of kids(n)) {
      if (!isElement(c)) continue;
      if (BANNED.has(tagOf(c))) {
        bad.push(c);
        continue;
      }
      for (const a of Array.from(c.attributes)) {
        const name = a.name.toLowerCase();
        const v = a.value.replace(/[\u0000-\u0020]/g, "");
        if (name.startsWith("on") || name === "srcdoc" || name === "formaction" || name === "action" || /^(javascript|vbscript|data:text\/html)/i.test(v) || (name === "style" && !safeStyle(a.value))) c.removeAttribute(a.name);
      }
      walk(c);
    }
  };
  walk(root);
  for (const el of bad) el.parentNode?.removeChild(el);
}

const safeStyle = (style: string) => !/expression\s*\(|javascript:|-moz-binding|behavior\s*:/i.test(style) && ![...style.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)].some((m) => !/^(cf-asset:[0-9a-f]{64}|data:image\/|#)/i.test(m[2]!.trim()));

/** Write the asset references in new markup the way the document needs them (see ApplyOptions.assetUrl). */
function refAssets(tree: CaptureTree, root: Node) {
  tree.walk(root, (el) => {
    for (const a of Array.from(el.attributes)) if (a.value.includes("cf-asset:")) el.setAttribute(a.name, tree.ref(a.value));
    if (tagOf(el) === "style" && (el.textContent ?? "").includes("cf-asset:")) el.textContent = tree.ref(el.textContent ?? "");
  });
}

const ATTR_NAME = /^[a-zA-Z_:][-a-zA-Z0-9_:.]*$/;
const URL_ATTRS = new Set(["href", "src", "xlink:href", "action", "formaction", "poster", "background", "srcset", "data", "cite", "ping"]);

function setStyle(tree: CaptureTree, el: Element, set: { property: string; value: string | null }[]) {
  const next = setDecls(el.getAttribute("style") ?? "", set.map((s) => ({ property: s.property, value: s.value === null ? null : tree.ref(s.value) })));
  if (next) el.setAttribute("style", next);
  else el.removeAttribute("style");
}

/** Placeholder glyphs of about the same width: letters keep their case, digits become 0, punctuation stays. */
export function redactText(s: string): string {
  return s.replace(/[\p{L}\p{N}\p{S}]/gu, (c) => (/\p{N}/u.test(c) ? "0" : /\p{Lu}/u.test(c) ? "X" : /\p{L}/u.test(c) ? "x" : "•"));
}

const REDACT_ATTRS = ["alt", "title", "aria-label", "aria-description", "aria-valuetext", "placeholder", "label", "value", "content", "data-tooltip", "data-title", "data-original-title"];

/** The parent node a sibling insert needs, or null when the target can't have siblings. */
const siblingParent = (el: Element) => (isRootish(el) ? null : el.parentNode);

function insertAt(el: Element, position: (typeof POSITIONS)[number], node: Node): boolean {
  if (position === "before" || position === "after") {
    const p = siblingParent(el);
    if (!p) return false;
    p.insertBefore(node, position === "before" ? el : el.nextSibling);
    return true;
  }
  const host = childHost(el);
  if (tagOf(el) === "html") return false;
  host.insertBefore(node, position === "prepend" ? host.firstChild : null);
  return true;
}

/** YouTube, Vimeo, Loom, Wistia or Vidyard page/share URL → { provider, embed URL }. */
export function videoEmbed(raw: string): { provider: string; src: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.replace(/^www\.|^m\./, "");
  const seg = u.pathname.split("/").filter(Boolean);
  const ok = (s: string | undefined) => (s && /^[\w-]{4,64}$/.test(s) ? s : null);
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const v = ok(u.searchParams.get("v") ?? undefined) ?? (["embed", "shorts", "live", "v"].includes(seg[0] ?? "") ? ok(seg[1]) : null);
    return v ? { provider: "youtube", src: `https://www.youtube-nocookie.com/embed/${v}` } : null;
  }
  if (host === "youtu.be") {
    const v = ok(seg[0]);
    return v ? { provider: "youtube", src: `https://www.youtube-nocookie.com/embed/${v}` } : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const v = seg.find((s) => /^\d{5,12}$/.test(s));
    return v ? { provider: "vimeo", src: `https://player.vimeo.com/video/${v}` } : null;
  }
  if (host === "loom.com") {
    const v = ["share", "embed"].includes(seg[0] ?? "") ? ok(seg[1]) : null;
    return v ? { provider: "loom", src: `https://www.loom.com/embed/${v}` } : null;
  }
  if (host.endsWith("wistia.com") || host.endsWith("wistia.net") || host === "wi.st") {
    const i = seg.findIndex((s) => s === "medias" || s === "iframe");
    const v = ok(i >= 0 ? seg[i + 1] : seg[seg.length - 1]);
    return v ? { provider: "wistia", src: `https://fast.wistia.net/embed/iframe/${v}` } : null;
  }
  if (host === "vidyard.com" || host.endsWith(".vidyard.com")) {
    const v = ok(seg[seg.length - 1]?.replace(/\.html$/, ""));
    return v ? { provider: "vidyard", src: `https://play.vidyard.com/${v}` } : null;
  }
  return null;
}

/** Text-ish attributes find & replace looks at (besides visible text and input values). */
const TEXT_ATTRS = ["alt", "title", "aria-label", "aria-description", "placeholder", "label"];

export function textMatcher(find: string, opts: { matchCase?: boolean; wholeWord?: boolean }): RegExp {
  const e = find.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(opts.wholeWord ? `(?<![\\p{L}\\p{N}_])${e}(?![\\p{L}\\p{N}_])` : e, `gu${opts.matchCase ? "" : "i"}`);
}

/** Inside CSS, script or a template's inert markup (not visible text)? */
function inNonText(n: Node): boolean {
  for (let p = n.parentNode; p && isElement(p); p = p.parentNode) if (NON_TEXT.has(tagOf(p)) && tagOf(p) !== "template") return true;
  return false;
}

/* ------------------------------------------------------------------ the engine */

export interface ApplyOptions {
  /**
   * For a rendered capture (the editor's live preview): the URL assets are served at, as in renderCapture.
   * Asset references the ops write (`cf-asset:<sha>`) are written as these URLs, and image find & replace
   * finds them in either form.
   */
  assetUrl?: (sha256: string) => string;
  /** Called for each op that was skipped, with why (for MCP feedback and the editor's toasts). */
  onSkip?: (index: number, reason: string) => void;
}

/** Apply ops in order to a capture document. Returns the indexes of skipped ops. */
export function applyOpsToDocument(doc: Document, ops: CaptureOp[], opts: ApplyOptions = {}): { skipped: number[] } {
  const tree = new CaptureTree(doc);
  // A rendered capture (renderCapture marks its CSP <meta>) loads assets from Carmia's asset route: write that form there.
  const rendered = !!doc.querySelector("meta[data-cf-render]");
  const assetUrl = opts.assetUrl ?? (rendered ? (sha: string) => `/api/captures/assets/${sha}` : undefined);
  if (assetUrl) tree.ref = (v) => v.replace(/cf-asset:([0-9a-f]{64})/g, (_m, sha: string) => assetUrl(sha));
  const skipped: number[] = [];
  ops.forEach((op, i) => {
    let reason: string | true;
    try {
      reason = isCaptureOp(op) ? applyOne(tree, op) : "not a valid op";
    } catch (e) {
      reason = e instanceof Error ? e.message : "failed";
    }
    if (reason !== true) {
      skipped.push(i);
      opts.onSkip?.(i, reason);
    }
  });
  tree.flush();
  return { skipped };
}

/** Apply one op; true, or why it was skipped. */
function applyOne(tree: CaptureTree, op: CaptureOp): true | string {
  if (op.op === "FIND_REPLACE") return findReplace(tree, op);
  const el = tree.get(op.id);
  if (!el) return `no element with id ${op.id}`;
  const doc = el.ownerDocument;
  tree.touch(el);
  const t = tagOf(el);

  switch (op.op) {
    case "TEXT": {
      if (op.field === "placeholder") {
        if (t !== "input" && t !== "textarea") return "placeholder needs an input or textarea";
        el.setAttribute("placeholder", op.text);
        return true;
      }
      if (t === "input") {
        el.setAttribute("value", op.text);
        try {
          (el as HTMLInputElement).value = op.text;
        } catch {
          /* not a live input */
        }
        return true;
      }
      if (t === "textarea") {
        el.textContent = op.text;
        return true;
      }
      if (t === "select") {
        const opt = Array.from(el.querySelectorAll("option")).find((o) => o.hasAttribute("selected")) ?? el.querySelector("option");
        if (!opt) return "the dropdown has no options";
        opt.textContent = op.text;
        return true;
      }
      if (field(op) === "value") return "value needs an input or textarea";
      // The element's own text: one text node where its first non-blank text was, element children kept.
      const own = Array.from(el.childNodes).filter((c): c is Text => isText(c));
      const first = own.find((c) => c.data.trim());
      const node = doc.createTextNode(op.text);
      if (first) el.insertBefore(node, first);
      else el.appendChild(node);
      for (const c of own) if (c.data.trim()) el.removeChild(c);
      return true;
    }

    case "HTML": {
      const frag = parseFragment(doc, sanitize(op.html));
      scrub(frag, { insert: false });
      refAssets(tree, frag);
      const host = childHost(el);
      for (const c of kids(el)) tree.unindex(c), host.removeChild(c);
      // Ids already in the markup are kept when free (the editor's HTML tab shows them), so anchors survive edits.
      tree.assignIds(frag, `${op.id}-h`, true);
      host.appendChild(frag);
      return true;
    }

    case "STYLE": {
      for (const s of op.set) {
        if (!CSS_PROPERTY.test(s.property)) return `bad CSS property ${s.property}`;
        if (s.value !== null && !safeCssValue(s.value)) return `unsafe CSS value for ${s.property}`;
      }
      setStyle(tree, el, op.set);
      return true;
    }

    case "ATTR": {
      for (const s of op.set) {
        const n = s.name.toLowerCase();
        if (!ATTR_NAME.test(s.name) || n.startsWith("on") || n === "data-cf" || n === "srcdoc" || n === "is" || n.startsWith("data-cf-")) return `attribute ${s.name} can't be set`;
        if (s.value !== null && URL_ATTRS.has(n) && /^(javascript|vbscript|data:text\/html)/i.test(s.value.replace(/[\u0000-\u0020]/g, ""))) return `unsafe URL in ${s.name}`;
        if (s.value !== null && n === "style" && !safeStyle(s.value)) return "unsafe style";
      }
      for (const s of op.set) s.value === null ? el.removeAttribute(s.name) : el.setAttribute(s.name, tree.ref(s.value));
      return true;
    }

    case "HIDE":
      op.hidden ? el.setAttribute(OP_ATTRS.hidden, "") : el.removeAttribute(OP_ATTRS.hidden);
      return true;

    case "BLUR": {
      const px = Math.max(0, Math.min(MAX_BLUR, Math.round(op.px)));
      px ? el.setAttribute(OP_ATTRS.blur, String(px)) : el.removeAttribute(OP_ATTRS.blur);
      return true;
    }

    case "REDACT": {
      tree.walk(el, (e) => {
        if (NON_TEXT.has(tagOf(e)) && tagOf(e) !== "template" && tagOf(e) !== "title" && tagOf(e) !== "iframe") return "skip";
        tree.touch(e);
        for (const a of REDACT_ATTRS) {
          const v = e.getAttribute(a);
          if (v !== null && !(a === "value" && /^(checkbox|radio|hidden|submit|reset|button|image|color|range)$/i.test(e.getAttribute("type") ?? ""))) e.setAttribute(a, redactText(v));
        }
        const href = e.getAttribute("href");
        if (href && /^(mailto|tel|sms):/i.test(href)) e.setAttribute("href", href.replace(/^(\w+:)(.*)$/, (_m, s: string, rest: string) => s + redactText(rest)));
        for (const c of kids(e)) if (isText(c)) c.data = redactText(c.data);
        return;
      });
      el.setAttribute(OP_ATTRS.redacted, "");
      if (t === "input" || t === "textarea") {
        try {
          (el as HTMLInputElement).value = redactText((el as HTMLInputElement).value ?? "");
        } catch {
          /* not live */
        }
      }
      return true;
    }

    case "DELETE": {
      if (isRootish(el)) return "the page's root can't be deleted";
      tree.unindex(el);
      el.parentNode?.removeChild(el);
      return true;
    }

    case "DUPLICATE": {
      if (tree.has(op.newId)) return tree.get(op.newId) ? true : `id ${op.newId} was used before`; // already done
      if (isRootish(el) || !el.parentNode) return "the page's root can't be duplicated";
      tree.flush(); // frames inside carry their current srcdoc into the copy
      const copy = cloneDeep(el, doc);
      copy.removeAttribute("data-cf");
      copy.setAttribute("data-cf", op.newId);
      // Every element in the copy (frames' contents too) gets a fresh id derived from the copy's.
      const inner: Element[] = [];
      tree.walk(copy, (e) => void (e !== copy && inner.push(e)));
      tree.index(copy); // registers newId; nested ids collide and are re-assigned next
      for (const e of inner) {
        const own = e.getAttribute("data-cf");
        if (!own || tree.get(own) === e) continue; // templates and the like carry no id
        tree.fresh(`${op.newId}-`, e);
        tree.touch(e);
      }
      el.parentNode.insertBefore(copy, el.nextSibling);
      return true;
    }

    case "IMAGE": {
      if (!SHA.test(op.sha256)) return "sha256 must be 64 hex characters";
      const url = tree.ref(`cf-asset:${op.sha256}`);
      const img = t === "picture" ? el.querySelector("img") : el;
      if (!img) return "no image there";
      const it = tagOf(img);
      if (it === "img" || (it === "input" && img.getAttribute("type") === "image")) {
        img.setAttribute("src", url);
        img.removeAttribute("srcset");
        img.removeAttribute("sizes");
        const pic = img.parentNode && isElement(img.parentNode) && tagOf(img.parentNode) === "picture" ? img.parentNode : null;
        if (pic) for (const s of Array.from(pic.children)) if (tagOf(s) === "source") s.setAttribute("srcset", url), s.removeAttribute("media"), s.removeAttribute("type");
      } else if (it === "image") {
        img.setAttribute("href", url);
        img.removeAttribute("xlink:href");
      } else if (it === "source") {
        img.setAttribute("srcset", url);
        img.removeAttribute("type");
      } else if (it === "video") img.setAttribute("poster", url);
      else return "not an image";
      return true;
    }

    case "BACKGROUND": {
      if (op.sha256 !== null && !SHA.test(op.sha256)) return "sha256 must be 64 hex characters";
      const layout = (v: string | undefined) => (v === undefined || /^[\w\s%.,-]{0,100}$/.test(v) ? true : false);
      if (![op.position, op.size, op.repeat].every(layout)) return "bad background layout";
      if (op.sha256 === null) setStyle(tree, el, [{ property: "background-image", value: "none" }, { property: "background-position", value: null }, { property: "background-size", value: null }, { property: "background-repeat", value: null }]);
      else
        setStyle(tree, el, [
          { property: "background-image", value: `url("cf-asset:${op.sha256}")` },
          ...(op.position !== undefined ? [{ property: "background-position", value: op.position || null }] : []),
          ...(op.size !== undefined ? [{ property: "background-size", value: op.size || null }] : []),
          ...(op.repeat !== undefined ? [{ property: "background-repeat", value: op.repeat || null }] : []),
        ]);
      return true;
    }

    case "INSERT": {
      const frag = parseFragment(doc, sanitize(op.html));
      scrub(frag, { insert: true });
      refAssets(tree, frag);
      if (!Array.from(frag.childNodes).some((c) => isElement(c) || (isText(c) && c.data.trim()))) return "nothing to insert";
      tree.assignIds(frag, `${op.id}-i`);
      return insertAt(el, op.position, frag) ? true : "can't insert there";
    }

    case "EMBED": {
      const v = videoEmbed(op.url);
      if (!v) return "not a YouTube, Vimeo, Loom, Wistia or Vidyard link";
      // A placeholder: the capture frame runs no script, so the player lays the real player over it (player.ts).
      const box = doc.createElement("div");
      box.setAttribute(OP_ATTRS.embed, v.src);
      box.setAttribute("data-cf-embed-provider", v.provider);
      box.setAttribute("role", "img");
      box.setAttribute("aria-label", "Video");
      tree.fresh(`${op.id}-v`, box);
      return insertAt(el, op.position, box) ? true : (tree.unindex(box), "can't insert there");
    }

    case "UP_TO_DATE":
      return upToDate(tree, el, op);

    case "FORCE_HOVER": {
      if (op.on) {
        // Make the capture's :hover rules also match the marker (captures taken before the extension did it).
        for (const root of tree.roots())
          for (const s of Array.from(root.querySelectorAll("style:not([data-cf-viewer])"))) {
            const css = s.textContent ?? "";
            const next = hoverRewrite(css);
            if (next !== css) (s.textContent = next), tree.touch(s);
          }
        tree.touchAll();
        el.setAttribute(OP_ATTRS.hover, "self");
      } else if (el.getAttribute(OP_ATTRS.hover) === "self") el.removeAttribute(OP_ATTRS.hover);
      refreshHoverChain(tree, el);
      return true;
    }

    case "SCROLL": {
      const attr = op.axis === "x" ? OP_ATTRS.scrollX : OP_ATTRS.scrollY;
      const [o, l] = (el.getAttribute(attr) ?? "").split(";");
      const offset = op.offset !== undefined ? Math.max(0, Math.round(op.offset)) : Number(o) || 0;
      const lock = op.lock !== undefined ? op.lock : l === "lock";
      if (!offset && !lock) el.removeAttribute(attr);
      else el.setAttribute(attr, `${offset}${lock ? ";lock" : ""}`);
      return true;
    }

    case "OVERLAY":
      op.on ? el.setAttribute(OP_ATTRS.overlay, "") : el.removeAttribute(OP_ATTRS.overlay);
      return true;

    case "TETHER": {
      if (op.to === null) {
        el.removeAttribute(OP_ATTRS.tether);
        return true;
      }
      if (op.to === op.id || !tree.get(op.to)) return `no element with id ${op.to} to tether to`;
      el.setAttribute(OP_ATTRS.tether, `${op.to};${Math.round(op.dx ?? 0)};${Math.round(op.dy ?? 0)}`);
      return true;
    }

    case "SCROLL_SYNC": {
      if (op.with === null) {
        el.removeAttribute(OP_ATTRS.scrollSync);
        return true;
      }
      if (op.with === op.id || !tree.get(op.with)) return `no element with id ${op.with} to sync with`;
      el.setAttribute(OP_ATTRS.scrollSync, op.with);
      return true;
    }

    case "ANIMATE_TEXT": {
      if (op.delay === null) {
        el.removeAttribute(OP_ATTRS.animate);
        return true;
      }
      const hasText = (el.textContent ?? "").trim() || ((t === "input" || t === "textarea") && (el.getAttribute("value") ?? el.textContent ?? "").trim());
      if (!hasText || t === "svg" || NON_TEXT.has(t)) return "only elements with text can be animated";
      el.setAttribute(OP_ATTRS.animate, String(Math.max(0, Math.min(MAX_TYPE_DELAY, Math.round(op.delay * 10) / 10))));
      return true;
    }
  }
  return "unknown op";
}

const field = (op: { field?: string }) => op.field;

/** Ancestors carry data-cf-hover="in" while a descendant (or they themselves) is forced to hover. */
function refreshHoverChain(tree: CaptureTree, el: Element) {
  const chain: Element[] = [];
  for (let p: Node | null = el; p; p = tree.parentAcross(p)) if (isElement(p)) chain.push(p);
  for (const a of chain) {
    if (a.getAttribute(OP_ATTRS.hover) === "self") continue;
    let anySelf = false;
    tree.walk(a, (e) => {
      if (anySelf) return "skip";
      if (e !== a && e.getAttribute(OP_ATTRS.hover) === "self") anySelf = true;
      return;
    });
    if (anySelf) a.setAttribute(OP_ATTRS.hover, "in");
    else a.removeAttribute(OP_ATTRS.hover);
    tree.touch(a);
  }
}

/* ------------------------------------------------------------------ UP_TO_DATE */

function upToDate(tree: CaptureTree, el: Element, op: Extract<CaptureOp, { op: "UP_TO_DATE" }>): true | string {
  const end = parseDate(op.dateText, op.format);
  if (!end) return `"${op.dateText}" doesn't match the format ${op.format}`;
  const offset = op.offset ? { ...op.offset, count: Math.max(0, Math.min(1000, Math.round(op.offset.count))) } : undefined;
  const endSpan = wrapText(tree, el, op.dateText, `${op.id}-t`);
  if (!endSpan) return `"${op.dateText}" isn't in the element's text`;
  const endId = endSpan.getAttribute("data-cf")!;
  const spec: DateSpec = { format: op.format, ...(offset && { offset }) };
  endSpan.setAttribute(OP_ATTRS.upToDate, JSON.stringify(spec));
  if (op.rangeStartText) {
    const fmt = op.rangeStartFormat ?? op.format;
    const start = parseDate(op.rangeStartText, fmt);
    if (!start) return `"${op.rangeStartText}" doesn't match the format ${fmt}`;
    const startSpan = wrapText(tree, el, op.rangeStartText, `${op.id}-t`, endSpan);
    if (!startSpan) return `"${op.rangeStartText}" isn't in the element's text`;
    startSpan.setAttribute(OP_ATTRS.upToDate, JSON.stringify({ format: fmt, of: endId, minus: end.getTime() - start.getTime() } satisfies DateSpec));
  }
  return true;
}

/** Wrap the first occurrence of `text` in the element's text in a span (or reuse the span that already holds exactly it). */
function wrapText(tree: CaptureTree, el: Element, text: string, prefix: string, not?: Element): Element | null {
  const existing = Array.from(el.querySelectorAll(`[${OP_ATTRS.upToDate}]`)).find((s) => s !== not && s.textContent === text);
  if (existing) return existing;
  if (el.getAttribute(OP_ATTRS.upToDate) !== null && el !== not && el.textContent === text) return el;
  const texts: Text[] = [];
  tree.walk(el, (e) => {
    if (NON_TEXT.has(tagOf(e)) || e.hasAttribute(OP_ATTRS.upToDate)) return "skip";
    for (const c of kids(e)) if (isText(c)) texts.push(c);
    return;
  });
  for (const tn of texts) {
    const at = tn.data.indexOf(text);
    if (at < 0) continue;
    const doc = tn.ownerDocument!;
    const span = doc.createElement("span");
    span.textContent = text;
    tree.fresh(prefix, span);
    const after = doc.createTextNode(tn.data.slice(at + text.length));
    tn.data = tn.data.slice(0, at);
    tn.parentNode!.insertBefore(span, tn.nextSibling);
    span.parentNode!.insertBefore(after, span.nextSibling);
    if (!after.data) after.parentNode!.removeChild(after);
    if (!tn.data) tn.parentNode!.removeChild(tn);
    return span;
  }
  return null;
}

/* ------------------------------------------------------------------ FIND_REPLACE */

function findReplace(tree: CaptureTree, op: Extract<CaptureOp, { op: "FIND_REPLACE" }>): true | string {
  tree.touchAll();
  if (op.kind === "image") {
    const find = op.find.replace(/^cf-asset:/, "");
    const rep = op.replace.replace(/^cf-asset:/, "");
    if (!SHA.test(find) || !SHA.test(rep)) return "image find and replace take sha256 values";
    // Match by sha in either form: stored (cf-asset:) and rendered (the asset route, or whatever assetUrl gives).
    const pairs = [[`cf-asset:${find}`, `cf-asset:${rep}`], [tree.ref(`cf-asset:${find}`), tree.ref(`cf-asset:${rep}`)], [`/api/captures/assets/${find}`, `/api/captures/assets/${rep}`]] as const;
    const swap = (v: string) => pairs.reduce((acc, [from, to]) => acc.split(from).join(to), v);
    for (const el of tree.elements()) {
      for (const a of Array.from(el.attributes)) if (pairs.some(([f]) => a.value.includes(f))) el.setAttribute(a.name, swap(a.value));
      if (tagOf(el) === "style" && pairs.some(([f]) => (el.textContent ?? "").includes(f))) el.textContent = swap(el.textContent ?? "");
    }
    return true;
  }
  if (op.kind === "color") {
    const find = parseColor(op.find), rep = parseColor(op.replace);
    if (!find || !rep) return "colors must be hex (#rrggbb) or rgb()";
    for (const el of tree.elements()) {
      const style = el.getAttribute("style");
      if (style) {
        const [next, n] = replaceColorInDecls(style, find, rep);
        if (n) el.setAttribute("style", next);
      }
      for (const a of ["fill", "stroke", "stop-color", "flood-color", "lighting-color", "color", "bgcolor"]) {
        const v = el.getAttribute(a);
        if (v) {
          const [next, n] = replaceColorInDecls(v, find, rep);
          if (n) el.setAttribute(a, next);
        }
      }
      if (tagOf(el) === "style" && !el.hasAttribute("data-cf-viewer")) {
        const css = el.textContent ?? "";
        let total = 0;
        const next = mapDeclBlocks(css, (d) => {
          const [o, n] = replaceColorInDecls(d, find, rep);
          total += n;
          return o;
        });
        if (total) el.textContent = next;
      }
    }
    return true;
  }
  const re = textMatcher(op.find, op);
  const rep = () => op.replace;
  for (const el of tree.elements()) {
    const tg = tagOf(el);
    if (NON_TEXT.has(tg) && tg !== "template" && tg !== "title") continue;
    if (tg !== "title")
      for (const c of kids(el)) if (isText(c) && !inNonText(c) && re.test((re.lastIndex = 0, c.data))) c.data = c.data.replace(re, rep);
    for (const a of TEXT_ATTRS) {
      const v = el.getAttribute(a);
      if (v && (re.lastIndex = 0, re.test(v))) el.setAttribute(a, v.replace(re, rep));
    }
    if (tg === "input") {
      const v = el.getAttribute("value");
      const type = (el.getAttribute("type") ?? "text").toLowerCase();
      if (v && !/^(hidden|password|checkbox|radio|color|range|file)$/.test(type) && (re.lastIndex = 0, re.test(v))) {
        el.setAttribute("value", v.replace(re, rep));
        try {
          (el as HTMLInputElement).value = v.replace(re, rep);
        } catch {
          /* not live */
        }
      }
    }
    const href = el.getAttribute("href");
    if (href && /^(mailto|tel):/i.test(href) && (re.lastIndex = 0, re.test(href))) el.setAttribute("href", href.replace(re, rep));
  }
  return true;
}

