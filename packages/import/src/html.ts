/**
 * HTML → Carmia course. Every document importer (Markdown, Word,
 * PowerPoint, PDF, plain HTML) produces HTML and hands it here, so the rules
 * for turning a document into lessons and blocks live in one place:
 *
 *   - A heading level used once, at the very start, is the course title.
 *   - The next heading level splits the document into lessons.
 *   - Deeper headings start text blocks (heading + body).
 *   - Paragraphs and lists are body text; a paragraph that is only an image
 *     becomes an image block; tables, code, quotes, callouts and rules map to
 *     their blocks.
 *   - A question followed by a task list (- [x] right / - [ ] wrong) becomes a
 *     knowledge check.
 */
import type { BlockInput, CourseInput } from "@carmia/schema";
import { CODE_LANGUAGES, phraseLanguage } from "@carmia/schema";
import { letterCss, letterStyle, paragraphCss, paragraphStyle } from "@carmia/schema/text-style";
import type { ChildNode, Element } from "domhandler";
import { parseDocument } from "htmlparser2";
import { makeIds, Report, titleFromFile } from "./types.ts";

interface HtmlToCourseOptions {
  /** Used for the course title when the document has none. */
  fileName?: string;
  /** Title to use regardless of headings. */
  title?: string;
  /** Report to add to (importers share one). */
  report?: Report;
}

type Lesson = CourseInput["lessons"][number];

const isEl = (n: ChildNode | undefined): n is Element => !!n && (n.type === "tag" || n.type === "script" || n.type === "style");
const CONTAINERS = new Set(["html", "body", "main", "article", "section", "div", "header", "footer", "aside", "nav", "center", "span", "font"]);
const HEADING = /^h([1-6])$/;
const DROP = new Set(["script", "style", "head", "title", "meta", "link", "noscript", "template", "svg", "button", "form", "input", "select", "textarea"]);

export function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");

/** Text content, whitespace collapsed. */
export function textOf(n: ChildNode): string {
  if (n.type === "text") return n.data;
  if (isEl(n)) {
    if (n.name === "br") return " ";
    if (DROP.has(n.name)) return "";
    return n.children.map(textOf).join("");
  }
  return "";
}
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function decode(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e: string) => {
    const l = e.toLowerCase();
    if (l === "amp") return "&";
    if (l === "lt") return "<";
    if (l === "gt") return ">";
    if (l === "quot") return '"';
    if (l === "apos") return "'";
    if (l === "nbsp") return " ";
    const code = l.startsWith("#x") ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  });
}

const INLINE: Record<string, string> = { strong: "strong", b: "strong", em: "em", i: "em", u: "u", ins: "u", s: "s", del: "s", strike: "s", code: "code", kbd: "code", samp: "code", mark: "mark", sub: "sub", sup: "sup" };
const safeHref = (h: string) => (/^(https?:|mailto:|#)/i.test(h.trim()) ? h.trim() : null);

/**
 * Inline content as Carmia rich text (strong, em, u, s, a, code, mark,
 * sub, sup, br, and span[lang] for a phrase in another language). Anything else is unwrapped; images are
 * reported. Word tags every run with a language, so only one that isn't English (what imports start as) counts.
 */
/**
 * The look someone chose for some words in another authoring tool (Rise's rem is 10px). What the tool wrote by itself
 * isn't a choice: its usual text size, and the near-black or gray it sets body text in.
 */
function authorLook(style?: string): string {
  const l = letterStyle(style, 10);
  if (l.size && l.size >= 15 && l.size <= 18) delete l.size;
  if (l.color) {
    const c = [1, 3, 5].map((i) => parseInt(l.color!.slice(i, i + 2), 16));
    if (Math.max(...c) - Math.min(...c) < 16 && Math.max(...c) < 140) delete l.color;
  }
  if (l.highlight === "#ffffff") delete l.highlight;
  // A document's own fonts have no files here.
  if (l.font !== "heading" && l.font !== "body") delete l.font;
  return letterCss(l);
}
/** Alignment, line height and indent, where they were chosen. */
const paragraphLook = (style?: string) => {
  const p = paragraphStyle(style);
  if (p.align === "left") delete p.align;
  if (p.lineHeight === 1.5) delete p.lineHeight; // usual
  const css = paragraphCss(p);
  return css && ` style="${css}"`;
};

export function inline(nodes: ChildNode[], r: Report, look = false): string {
  let out = "";
  for (const n of nodes) {
    if (n.type === "text") out += esc(n.data.replace(/\s+/g, " "));
    else if (isEl(n)) {
      if (DROP.has(n.name)) continue;
      if (n.name === "br") out += "<br>";
      else if (n.name === "img") r.skip("image inside text", "Images in the middle of a paragraph were left out; move them to their own line to import them");
      else if (n.name === "a") {
        const href = safeHref(n.attribs.href ?? "");
        const inner = inline(n.children, r, look);
        // Links open in a new tab here; one that says otherwise keeps that.
        const same = /^https?:/i.test(href ?? "") && /^_(self|top|parent)$/i.test(n.attribs.target ?? "");
        out += href && inner.trim() ? `<a href="${escAttr(href)}"${same ? ' data-open="same"' : ""}>${inner}</a>` : inner;
      } else if (INLINE[n.name]) {
        const inner = inline(n.children, r, look);
        out += inner.trim() ? `<${INLINE[n.name]}>${inner}</${INLINE[n.name]}>` : inner;
      } else if (n.name === "ul" || n.name === "ol") out += list(n, r, look);
      else {
        const inner = inline(n.children, r, look);
        const lang = n.name === "span" ? phraseLanguage(n.attribs.lang) : null;
        const css = look && n.name === "span" && inner.trim() ? authorLook(n.attribs.style) : "";
        const attrs = `${lang && !/^en(-|$)/.test(lang) ? ` lang="${lang}"` : ""}${css && ` style="${css}"`}`;
        out += attrs && inner.trim() ? `<span${attrs}>${inner}</span>` : inner;
      }
    }
  }
  return out;
}
const trimInline = (s: string) => s.replace(/(?:\s|<br>)+(<\/(?:strong|em|u|s|mark|code|sub|sup|a|span)>)/g, "$1").replace(/^(\s|<br>)+|(\s|<br>)+$/g, "");

function list(n: Element, r: Report, look = false): string {
  const items = n.children.filter((c): c is Element => isEl(c) && c.name === "li");
  const lis = items.map((li) => {
    const kids = li.children.filter((c) => !(isEl(c) && c.name === "input"));
    // <li><p>…</p></li> (loose Markdown lists) reads as plain inline text.
    const parts = kids.map((c) => (isEl(c) && c.name === "p" ? inline(c.children, r, look) + " " : inline([c], r, look))).join("");
    return `<li>${trimInline(parts.replace(/\s+/g, " "))}</li>`;
  });
  return lis.length ? `<${n.name}>${lis.join("")}</${n.name}>` : "";
}

/** The element's single meaningful child if it's an image (a paragraph that is just a picture). */
function soleImage(n: Element): Element | null {
  const kids = n.children.filter((c) => !(c.type === "text" && !c.data.trim()) && !(isEl(c) && c.name === "br"));
  if (kids.length !== 1) return null;
  const k = kids[0];
  if (isEl(k) && k.name === "img") return k;
  if (isEl(k) && (k.name === "a" || k.name === "span" || k.name === "picture")) return soleImage(k);
  return null;
}

const NOTE_KINDS: Record<string, { variant: "info" | "tip" | "warning" | "success"; title: string }> = {
  NOTE: { variant: "info", title: "Note" },
  INFO: { variant: "info", title: "Note" },
  TIP: { variant: "tip", title: "Tip" },
  IMPORTANT: { variant: "info", title: "Important" },
  WARNING: { variant: "warning", title: "Warning" },
  CAUTION: { variant: "warning", title: "Caution" },
  SUCCESS: { variant: "success", title: "Success" },
};

const LANG_ALIAS: Record<string, string> = { js: "javascript", ts: "typescript", py: "python", sh: "bash", shell: "bash", zsh: "bash", ps1: "powershell", cs: "csharp", "c#": "csharp", rb: "ruby", yml: "yaml", md: "markdown", text: "plaintext", txt: "plaintext", golang: "go", rs: "rust", htm: "html", jsx: "javascript", tsx: "typescript" };

/** Flatten the document into a list of flow elements (headings, paragraphs, lists…), unwrapping containers. */
function flow(nodes: ChildNode[], out: (Element | string)[] = []) {
  for (const n of nodes) {
    if (n.type === "text") {
      if (n.data.trim()) out.push(n.data);
    } else if (isEl(n)) {
      if (DROP.has(n.name)) continue;
      if (CONTAINERS.has(n.name) && !n.attribs["data-cf-keep"]) flow(n.children, out);
      else out.push(n);
    }
  }
  return out;
}

export function htmlToCourse(html: string, opts: HtmlToCourseOptions = {}): { course: CourseInput; report: Report } {
  const r = opts.report ?? new Report();
  const id = makeIds("m");
  const doc = parseDocument(html, { decodeEntities: true });
  const items = flow(doc.children);

  // Explicit title / subtitle markers (Word's Title and Subtitle styles).
  let title = opts.title ?? "";
  let description: string | undefined;
  const titleIdx = items.findIndex((e) => typeof e !== "string" && (e.attribs.class ?? "").split(/\s+/).includes("cf-title"));
  if (titleIdx >= 0) {
    if (!title) title = clean(textOf(items[titleIdx] as Element));
    items.splice(titleIdx, 1);
  }
  const subIdx = items.findIndex((e) => typeof e !== "string" && (e.attribs.class ?? "").split(/\s+/).includes("cf-subtitle"));
  if (subIdx >= 0) {
    description = `<p>${trimInline(inline((items[subIdx] as Element).children, r))}</p>`;
    items.splice(subIdx, 1);
  }

  // Heading levels in use → title level and lesson level.
  const levelOf = (e: Element | string) => (typeof e === "string" ? 0 : Number(HEADING.exec(e.name)?.[1] ?? 0));
  const levels = [...new Set(items.map(levelOf).filter(Boolean))].sort();
  let lessonLevel = levels[0] ?? 0;
  const first = items.findIndex((e) => levelOf(e) > 0);
  if (lessonLevel && titleIdx < 0) {
    const count = items.filter((e) => levelOf(e) === lessonLevel).length;
    // A little text above the title (a date, a document code) doesn't stop it being the title.
    const before = items.slice(0, first).some((e) => typeof e !== "string" && ["img", "table", "ul", "ol", "pre", "blockquote", "figure"].includes(e.name)) || items.slice(0, first).reduce((n, e) => n + clean(typeof e === "string" ? e : textOf(e)).length, 0) > 120;
    if (count === 1 && levelOf(items[first]!) === lessonLevel && !before) {
      // One top-level heading at the start: it's the course title.
      const t = clean(textOf(items[first] as Element));
      if (!title) title = t;
      items.splice(first, 1);
      lessonLevel = levels[1] ?? 0;
    }
  }
  if (!title) title = titleFromFile(opts.fileName ?? "");

  const lessons: Lesson[] = [];
  let lesson: Lesson | null = null;
  let pending: { heading?: string; body: string[] } | null = null;

  const blocks = () => {
    if (!lesson) {
      lesson = { id: id(), title: lessonLevel ? "Introduction" : title, blocks: [] };
      lessons.push(lesson);
    }
    return lesson.blocks!;
  };
  const push = (b: BlockInput) => {
    flush();
    blocks().push(b);
    r.converted++;
  };
  const flush = () => {
    if (!pending) return;
    const p = pending;
    pending = null;
    const body = p.body.join("");
    if (!p.heading && !body) return;
    const variant = p.heading && body ? "heading-paragraph" : p.heading ? "heading" : "paragraph";
    blocks().push({ id: id(), type: "text", variant, content: { ...(p.heading && { heading: p.heading }), body } } as BlockInput);
    r.converted++;
  };
  const text = () => (pending ??= { body: [] });

  const image = (img: Element, caption?: string): BlockInput | null => {
    const src = (img.attribs.src ?? "").trim();
    if (!src || src.startsWith("data:") && !/^data:image\//.test(src)) {
      r.skip("image without a source", "Left out");
      return null;
    }
    const alt = clean(img.attribs.alt ?? "");
    if (!alt) r.note("Some images have no alt text. In the editor, select Check, then Add alt text.");
    const w = Number(img.attribs.width) || undefined;
    const h = Number(img.attribs.height) || undefined;
    const cap = caption || clean(img.attribs.title ?? "") || undefined;
    return { id: id(), type: "image", variant: "centered", content: { image: { src, alt, ...(w && h && { width: Math.round(w), height: Math.round(h) }) }, ...(cap && { caption: cap }) } } as BlockInput;
  };

  const handle = (e: Element | string) => {
    if (typeof e === "string") {
      const t = esc(clean(e));
      if (t) text().body.push(`<p>${t}</p>`);
      return;
    }
    const lvl = levelOf(e);
    if (lvl) {
      flush();
      const t = clean(textOf(e));
      if (!t) return;
      if (lvl <= lessonLevel) {
        lesson = { id: id(), title: t, blocks: [] };
        lessons.push(lesson);
      } else pending = { heading: t, body: [] };
      return;
    }
    switch (e.name) {
      case "p": {
        const img = soleImage(e);
        if (img) {
          const b = image(img);
          if (b) push(b);
          return;
        }
        const body = trimInline(inline(e.children, r));
        if (body) text().body.push(`<p>${body}</p>`);
        return;
      }
      case "img": {
        const b = image(e);
        if (b) push(b);
        return;
      }
      case "figure": {
        const img = e.children.find((c): c is Element => isEl(c) && (c.name === "img" || (c.name !== "figcaption" && !!soleImage(c))));
        const cap = e.children.find((c): c is Element => isEl(c) && c.name === "figcaption");
        const el = img && (img.name === "img" ? img : soleImage(img));
        if (el) {
          const b = image(el, cap ? clean(textOf(cap)) : undefined);
          if (b) push(b);
        } else if (e.children.some((c) => isEl(c) && c.name === "table")) e.children.filter(isEl).forEach(handle);
        return;
      }
      case "ul":
      case "ol": {
        const lis = e.children.filter((c): c is Element => isEl(c) && c.name === "li");
        const box = (li: Element) => li.children.find((c): c is Element => isEl(c) && c.name === "input" && c.attribs.type === "checkbox") ?? (li.children[0] && isEl(li.children[0]) && li.children[0].name === "p" ? li.children[0].children.find((c): c is Element => isEl(c) && c.name === "input" && c.attribs.type === "checkbox") : undefined);
        const boxes = lis.map(box);
        if (lis.length && boxes.every(Boolean)) {
          const correct = boxes.map((b) => b!.attribs.checked !== undefined);
          const choiceText = (li: Element) => trimInline(inline(li.children.filter((c) => c !== box(li)), r).replace(/\s+/g, " "));
          const prev = pending?.body.at(-1);
          if (lis.length >= 2 && correct.some(Boolean) && prev && /\?\s*(<\/[a-z]+>)*<\/p>$/.test(prev)) {
            // Question paragraph + task list → knowledge check.
            const question = pending!.body.pop()!;
            push({
              id: id(),
              type: "knowledge-check",
              content: { kind: correct.filter(Boolean).length > 1 ? "multiple" : "single", question, choices: lis.map((li, i) => ({ id: id(), text: `<p>${choiceText(li)}</p>`, correct: correct[i] })) },
            } as BlockInput);
            return;
          }
          push({ id: id(), type: "list", variant: "checklist", content: { items: lis.map((li) => ({ id: id(), text: choiceText(li) })) } } as BlockInput);
          return;
        }
        const html = list(e, r);
        if (html) text().body.push(html);
        return;
      }
      case "blockquote": {
        const inner = flow(e.children);
        const firstText = inner[0] ? clean(typeof inner[0] === "string" ? inner[0] : textOf(inner[0])) : "";
        const alert = /^\[!(\w+)\]\s*/.exec(firstText);
        const kind = alert && NOTE_KINDS[alert[1]!.toUpperCase()];
        const paras = inner.map((c) => (typeof c === "string" ? esc(clean(c)) : c.name === "ul" || c.name === "ol" ? list(c, r) : trimInline(inline(c.children, r)))).filter(Boolean);
        if (kind) {
          paras[0] = paras[0]!.replace(/^\[!\w+\]\s*(<br>)?\s*/, "");
          const body = paras.filter(Boolean).map((p) => (p.startsWith("<ul") || p.startsWith("<ol") ? p : `<p>${p}</p>`)).join("");
          push({ id: id(), type: "note", variant: kind.variant, content: { title: kind.title, body: body || "<p></p>" } } as BlockInput);
          return;
        }
        let name: string | undefined;
        const last = paras.at(-1) ?? "";
        const attr = /^(?:—|–|--|-|~)\s*(.+)$/.exec(decode(last.replace(/<[^>]+>/g, "")).trim());
        if (attr && paras.length > 1) {
          name = attr[1]!.trim();
          paras.pop();
        } else {
          // "Quote text. — Name" on one line (Markdown joins the quote's lines).
          const inlineAttr = /^([\s\S]*?\S)\s*(?:<br>)?\s*(?:—|–|--)\s*([^<>—–]{1,80})$/.exec(last);
          if (inlineAttr && !/[.!?]$/.test(inlineAttr[2]!.trim())) {
            paras[paras.length - 1] = inlineAttr[1]!;
            name = decode(inlineAttr[2]!).trim();
          }
        }
        if (!paras.length) return;
        push({ id: id(), type: "quote", variant: "classic", content: { text: paras.map((p) => (p.startsWith("<ul") || p.startsWith("<ol") ? p : `<p>${p}</p>`)).join(""), ...(name && { name }) } } as BlockInput);
        return;
      }
      case "pre": {
        const code = e.children.find((c): c is Element => isEl(c) && c.name === "code") ?? e;
        const cls = `${code.attribs.class ?? ""} ${e.attribs.class ?? ""}`;
        const raw = (/(?:language|lang)-([\w#+-]+)/.exec(cls)?.[1] ?? "").toLowerCase();
        const lang = (LANG_ALIAS[raw] ?? raw) as (typeof CODE_LANGUAGES)[number];
        const src = textOf(code).replace(/\n$/, "");
        if (!src.trim()) return;
        push({ id: id(), type: "code-snippet", content: { code: src, language: CODE_LANGUAGES.includes(lang) ? lang : "plaintext" } } as BlockInput);
        return;
      }
      case "hr":
        flush();
        if (blocks().length) push({ id: id(), type: "divider", variant: "line", content: {} } as BlockInput);
        return;
      case "table": {
        const rows: Element[] = [];
        const walk = (n: Element) => n.children.filter(isEl).forEach((c) => (c.name === "tr" ? rows.push(c) : ["thead", "tbody", "tfoot"].includes(c.name) && walk(c)));
        walk(e);
        const cells = rows.map((tr) => tr.children.filter((c): c is Element => isEl(c) && (c.name === "td" || c.name === "th")));
        const width = Math.max(0, ...cells.map((c) => c.length));
        if (!width) return;
        if (width > 8) r.skip("table columns beyond 8", "Tables keep their first 8 columns");
        if (rows.length === 1 && width === 1) {
          // A one-cell table is a layout box (common in Word): import its content as text.
          flow(cells[0]![0]!.children).forEach(handle);
          return;
        }
        const header = cells[0]!.every((c) => c.name === "th") || !!e.children.find((c) => isEl(c) && c.name === "thead");
        const cap = e.children.find((c): c is Element => isEl(c) && c.name === "caption");
        const cellHtml = (c?: Element) => {
          if (!c) return "";
          const inner = flow(c.children).map((x) => (typeof x === "string" ? esc(clean(x)) : x.name === "ul" || x.name === "ol" ? list(x, r) : trimInline(inline(x.children.length || x.name !== "img" ? x.children : [x], r)))).filter(Boolean);
          return inner.length > 1 ? inner.map((p) => (p.startsWith("<ul") || p.startsWith("<ol") ? p : `<p>${p}</p>`)).join("") : (inner[0] ?? "");
        };
        const n = Math.min(width, 8);
        push({
          id: id(),
          type: "table",
          variant: "default",
          content: { header, ...(cap && { caption: clean(textOf(cap)) }), rows: cells.map((row) => ({ id: id(), cells: Array.from({ length: n }, (_, i) => cellHtml(row[i])) })) },
        } as BlockInput);
        return;
      }
      case "dl": {
        const dl = e.children.filter(isEl);
        for (const d of dl) {
          if (d.name === "dt") text().body.push(`<p><strong>${trimInline(inline(d.children, r))}</strong></p>`);
          else if (d.name === "dd") text().body.push(`<p>${trimInline(inline(d.children, r))}</p>`);
        }
        return;
      }
      case "iframe":
      case "video":
      case "audio":
      case "object":
      case "embed":
      case "canvas":
        r.skip(e.name, "Embedded media isn't imported; add a video, audio or embed block in the editor");
        return;
      default: {
        const body = trimInline(inline(e.children, r));
        if (body) text().body.push(`<p>${body}</p>`);
      }
    }
  };

  // Content before the first lesson heading: a single paragraph is the course description; more is an introduction lesson.
  if (lessonLevel) {
    const start = items.findIndex((e) => levelOf(e) && levelOf(e) <= lessonLevel);
    const intro = start < 0 ? [] : items.slice(0, start);
    const onlyPara = intro.length === 1 && typeof intro[0] !== "string" && intro[0]!.name === "p" && !soleImage(intro[0]!);
    if (onlyPara && !description) {
      description = `<p>${trimInline(inline((intro[0] as Element).children, r))}</p>`;
      items.splice(0, 1);
    }
  }
  items.forEach(handle);
  flush();

  if (!lessons.length) lessons.push({ id: id(), title, blocks: [] });
  for (const l of lessons) if (!l.blocks?.length) r.note(`Lesson "${l.title}" is empty.`);
  const course: CourseInput = { id: id(), title, ...(description && description !== "<p></p>" && { description }), lessons } as CourseInput;
  return { course, report: r };
}

/* -------------------------------------------- rich text from other tools */

const fontSizePx = (style = "") => {
  const m = /font-size:\s*([\d.]+)\s*(rem|em|px|pt)/i.exec(style);
  if (!m) return 0;
  const v = Number(m[1]);
  return m[2]!.toLowerCase() === "px" ? v : m[2]!.toLowerCase() === "pt" ? v * 1.333 : v * 10; // Rise's rem is 10px
};
function largestFont(n: ChildNode): number {
  if (!isEl(n)) return 0;
  return Math.max(fontSizePx(n.attribs.style), ...n.children.map(largestFont), 0);
}

/**
 * Another tool's rich text (with inline styles, spans and editor wrappers) as
 * Carmia rich text: paragraphs and lists with safe inline markup.
 * With `heading`, a short first paragraph set in large type (how Rise authors
 * often write headings) is returned separately as plain text.
 */
export function richText(html: string, r: Report, opts: { heading?: boolean } = {}): { heading?: string; body: string } {
  const doc = parseDocument(html ?? "", { decodeEntities: true });
  const items = flow(doc.children);
  let heading: string | undefined;
  if (opts.heading && items.length) {
    const first = items[0]!;
    const t = clean(typeof first === "string" ? first : textOf(first));
    const size = typeof first === "string" ? 0 : Math.max(largestFont(first), HEADING.test(first.name) ? 30 : 0);
    if (t && t.length <= 120 && size >= 22) {
      heading = t;
      items.shift();
    }
  }
  const parts: string[] = [];
  for (const e of items) {
    if (typeof e === "string") {
      const t = esc(clean(e));
      if (t) parts.push(`<p>${t}</p>`);
    } else if (e.name === "ul" || e.name === "ol") {
      const l = list(e, r, true);
      if (l) parts.push(l);
    } else if (e.name === "table") {
      r.skip("table inside text", "Tables inside text were flattened to paragraphs");
      for (const row of flow(e.children)) if (typeof row !== "string") parts.push(`<p>${trimInline(inline([row], r))}</p>`);
    } else if (e.name !== "img" && e.name !== "hr") {
      const body = trimInline(inline(e.children, r, true).replace(/\s+/g, " "));
      // A heading inside the text stays one.
      const tag = /^h[2-5]$/.test(e.name) ? e.name : "p";
      if (body) parts.push(`<${tag}${paragraphLook(e.attribs.style)}>${body}</${tag}>`);
    }
  }
  return { ...(heading && { heading }), body: parts.join("") };
}

/**
 * A heading as its author set it: alignment, and the words with the colors, links and emphasis chosen for them. Its
 * weight and its usual size stay the theme's.
 */
export function headingText(html: string, r: Report): { text: string; align?: "center" | "end" } {
  const items = flow(parseDocument(html ?? "", { decodeEntities: true }).children);
  let text = trimInline(items.map((e) => (typeof e === "string" ? esc(clean(e)) : inline(e.children, r, true))).join(" ").replace(/<br>/g, " ").replace(/\s+/g, " "))
    .replace(/<\/?strong>/g, "")
    .replace(/ style="([^"]*)"/g, (_, css: string) => {
      const kept = css.split("; ").filter((d) => { const px = /^font-size: ([\d.]+)px$/.exec(d); return !px || Number(px[1]) < 24 || Number(px[1]) > 44; });
      return kept.length ? ` style="${kept.join("; ")}"` : "";
    })
    .trim();
  // A span with nothing left to say goes.
  const open: boolean[] = [];
  text = text.replace(/<(\/?)span\b[^>]*>/g, (tag, close: string) => {
    if (!close) open.push(tag !== "<span>");
    return (close ? open.pop() : open.at(-1)) ? tag : "";
  });
  if (!/<\w/.test(text)) text = plainText(html); // no formatting: plain words, not HTML
  const first = items.find((e) => typeof e !== "string");
  const align = first && typeof first !== "string" ? paragraphStyle(first.attribs.style).align : undefined;
  return { text, ...(align === "center" && { align: "center" as const }), ...(align === "right" && { align: "end" as const }) };
}

/** Plain text from rich text (titles, labels). */
export function plainText(html: string): string {
  return clean(parseDocument(html ?? "", { decodeEntities: true }).children.map(textOf).join(""));
}

/** An HTML <table> as table-block rows (header detected from <th> / <thead>). */
export function tableFromHtml(html: string, r: Report): { header: boolean; rowHeaders: boolean; rows: string[][] } | null {
  const doc = parseDocument(html ?? "", { decodeEntities: true });
  const find = (nodes: ChildNode[]): Element | null => {
    for (const n of nodes) if (isEl(n)) { if (n.name === "table") return n; const f = find(n.children); if (f) return f; }
    return null;
  };
  const table = find(doc.children);
  if (!table) return null;
  const rows: Element[] = [];
  const walk = (n: Element) => n.children.filter(isEl).forEach((c) => (c.name === "tr" ? rows.push(c) : ["thead", "tbody", "tfoot"].includes(c.name) && walk(c)));
  walk(table);
  const cells = rows.map((tr) => tr.children.filter((c): c is Element => isEl(c) && (c.name === "td" || c.name === "th")));
  const width = Math.min(8, Math.max(0, ...cells.map((c) => c.length)));
  if (!width) return null;
  const header = !!cells[0]?.length && cells[0]!.every((c) => c.name === "th");
  const cell = (c?: Element) => (c ? trimInline(inline(c.children, r).replace(/\s+/g, " ")) : "");
  // Row headers only when the source marks every body row's first cell as one.
  const body = cells.slice(header ? 1 : 0);
  const rowHeaders = body.length > 0 && body.every((row) => row[0]?.name === "th");
  return { header, rowHeaders, rows: cells.map((row) => Array.from({ length: width }, (_, i) => cell(row[i]))) };
}
