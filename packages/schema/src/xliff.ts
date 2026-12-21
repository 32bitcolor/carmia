import type { TextKind, TextUnit } from "./translate.ts";

/*
 * XLIFF 2.0 (OASIS, urn:oasis:names:tc:xliff:document:2.0) for translation
 * tools such as Trados, memoQ, Phrase, Crowdin and Weblate.
 *
 *   one <unit> per text field; its Carmia path is the unit's name
 *   plain text → one <segment>
 *   rich text  → one <segment> per paragraph / list item; the block tags
 *                between them sit in <ignorable>; inline formatting and links
 *                are <pc>/<ph> codes pointing at <originalData>, so translators
 *                move them but can't break the HTML, and it comes back exact.
 *
 * No dependencies: a small XML reader is included for import.
 */

const NS = "urn:oasis:names:tc:xliff:document:2.0";
const GLS = "urn:oasis:names:tc:xliff:glossary:2.0";
const BLOCK = new Set(["p", "ul", "ol", "li", "h1", "h2", "h3", "h4", "blockquote", "div"]);
const VOID = new Set(["br", "hr", "img"]);

const xmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attrEscape = (s: string) => xmlEscape(s).replace(/"/g, "&quot;");
const htmlEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

/* ------------------------------------------------------------------ export */

type HtmlToken = { kind: "text"; text: string } | { kind: "open" | "close" | "void"; name: string; raw: string };

function tokenizeHtml(html: string): HtmlToken[] {
  const out: HtmlToken[] = [];
  const re = /<\/?([a-zA-Z][\w-]*)\b[^>]*?\/?>|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m[2] !== undefined || m[3] !== undefined) {
      const text = decodeEntities(m[2] ?? "<");
      const last = out[out.length - 1];
      if (last?.kind === "text") last.text += text;
      else out.push({ kind: "text", text });
      continue;
    }
    const raw = m[0];
    const name = m[1]!.toLowerCase();
    out.push({ kind: raw.startsWith("</") ? "close" : VOID.has(name) || raw.endsWith("/>") ? "void" : "open", name, raw });
  }
  return out;
}

interface UnitBuild {
  data: string[];
  parts: { segment: boolean; xml: string }[];
}

/** Inline tokens → XLIFF inline content (<pc> for matched pairs, <ph> otherwise). */
function inlineXml(tokens: HtmlToken[], b: UnitBuild, ids: { n: number }): string {
  const ref = (raw: string) => (b.data.push(raw), `d${b.data.length}`);
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.kind === "text") {
      out += xmlEscape(t.text);
      continue;
    }
    if (t.kind === "open") {
      // Find its matching close at the same depth.
      let depth = 0;
      let j = i + 1;
      for (; j < tokens.length; j++) {
        const u = tokens[j]!;
        if (u.kind === "open" && u.name === t.name) depth++;
        else if (u.kind === "close" && u.name === t.name && depth-- === 0) break;
      }
      if (j < tokens.length) {
        const start = ref(t.raw);
        const end = ref((tokens[j] as { raw: string }).raw);
        const inner = inlineXml(tokens.slice(i + 1, j), b, ids);
        out += `<pc id="${++ids.n}" dataRefStart="${start}" dataRefEnd="${end}">${inner}</pc>`;
        i = j;
        continue;
      }
    }
    out += `<ph id="${++ids.n}" dataRef="${ref(t.raw)}"/>`;
  }
  return out;
}

function richUnit(html: string): UnitBuild {
  const b: UnitBuild = { data: [], parts: [] };
  const ids = { n: 0 };
  const tokens = tokenizeHtml(html);
  let run: HtmlToken[] = [];
  let skeleton = "";
  const flushRun = () => {
    if (!run.length) return;
    const hasText = run.some((t) => t.kind === "text" && t.text.trim());
    if (!hasText) {
      // Formatting or whitespace with no words: keep it out of the translator's way.
      skeleton += inlineXml(run, b, ids);
    } else {
      // Leading/trailing whitespace stays outside the segment.
      const first = run[0]!;
      const last = run[run.length - 1]!;
      let lead = "";
      let trail = "";
      if (first.kind === "text") (lead = first.text.match(/^\s*/)![0]), (first.text = first.text.slice(lead.length));
      if (last.kind === "text") (trail = last.text.match(/\s*$/)![0]), (last.text = last.text.slice(0, last.text.length - trail.length));
      skeleton += xmlEscape(lead);
      if (skeleton) b.parts.push({ segment: false, xml: skeleton });
      b.parts.push({ segment: true, xml: inlineXml(run, b, ids) });
      skeleton = xmlEscape(trail);
    }
    run = [];
  };
  for (const t of tokens) {
    if (t.kind !== "text" && BLOCK.has(t.name)) {
      flushRun();
      b.data.push(t.raw);
      skeleton += `<ph id="${++ids.n}" dataRef="d${b.data.length}"/>`;
    } else run.push(t);
  }
  flushRun();
  if (skeleton) b.parts.push({ segment: false, xml: skeleton });
  return b;
}

export interface XliffOptions {
  srcLang: string;
  trgLang: string;
  /** The source course id (comes back on import). */
  original: string;
  /** Prefilled targets by unit id (an existing translation). */
  targets?: Map<string, string>;
  /** Shown to translators as the file's note. */
  title?: string;
  /**
   * Glossary terms a unit uses (XLIFF 2.0 Glossary module, which translation tools show beside the segment):
   * the approved translation, if any, and a note (e.g. "Don't translate").
   */
  glossary?: (unit: TextUnit) => { term: string; translation?: string; note?: string }[];
}

/** An XLIFF 2.0 document for these units. */
export function buildXliff(units: TextUnit[], o: XliffOptions): string {
  const lines: string[] = [];
  lines.push(`<?xml version="1.0" encoding="UTF-8"?>`);
  lines.push(`<xliff xmlns="${NS}"${o.glossary ? ` xmlns:gls="${GLS}"` : ""} version="2.0" srcLang="${attrEscape(o.srcLang)}" trgLang="${attrEscape(o.trgLang)}">`);
  lines.push(`  <file id="f1" original="${attrEscape(o.original)}">`);
  if (o.title) lines.push(`    <notes><note category="title">${xmlEscape(o.title)}</note></notes>`);
  units.forEach((u, i) => {
    const target = o.targets?.get(u.id);
    const isLabel = u.id.startsWith("labels.");
    lines.push(`    <unit id="u${i + 1}" name="${attrEscape(u.id)}">`);
    // Module elements come first in a unit (before notes and originalData).
    const gloss = o.glossary?.(u) ?? [];
    if (gloss.length)
      lines.push(
        `      <gls:glossary>${gloss.map((g) => `<gls:glossEntry><gls:term source="source">${xmlEscape(g.term)}</gls:term>${g.translation ? `<gls:translation>${xmlEscape(g.translation)}</gls:translation>` : ""}${g.note ? `<gls:definition>${xmlEscape(g.note)}</gls:definition>` : ""}</gls:glossEntry>`).join("")}</gls:glossary>`,
      );
    const notes = [isLabel ? "Player interface text. Keep {placeholders} and ICU plural syntax ({n, plural, one {…} other {…}}) as they are." : "", /\{\{[^}]+\}\}/.test(u.text) ? "Keep {{variable}} names as they are." : ""].filter(Boolean);
    if (notes.length) lines.push(`      <notes>${notes.map((n) => `<note>${xmlEscape(n)}</note>`).join("")}</notes>`);
    if (u.kind === "plain") {
      lines.push(`      <segment id="s1"><source>${xmlEscape(u.text)}</source>${target !== undefined ? `<target>${xmlEscape(target)}</target>` : ""}</segment>`);
    } else {
      const b = richUnit(u.text);
      const t = target !== undefined ? richUnit(target) : undefined;
      // A prefilled target only when its structure lines up with the source.
      const tSegs = t && t.parts.filter((p) => p.segment).length === b.parts.filter((p) => p.segment).length ? t.parts.filter((p) => p.segment) : undefined;
      if (b.data.length) lines.push(`      <originalData>${b.data.map((d, k) => `<data id="d${k + 1}">${xmlEscape(d)}</data>`).join("")}</originalData>`);
      let s = 0;
      for (const p of b.parts) {
        if (p.segment) {
          const tx = tSegs?.[s]?.xml;
          lines.push(`      <segment id="s${++s}"><source>${p.xml}</source>${tx !== undefined && t!.data.join("") === b.data.join("") ? `<target>${tx}</target>` : ""}</segment>`);
        } else lines.push(`      <ignorable><source>${p.xml}</source></ignorable>`);
      }
    }
    lines.push(`    </unit>`);
  });
  lines.push(`  </file>`);
  lines.push(`</xliff>`);
  return lines.join("\n") + "\n";
}

/* ------------------------------------------------------------------ import */

export interface XmlNode {
  name: string;
  /** Attributes by local name (prefix dropped). */
  attrs: Record<string, string>;
  /** Attributes by qualified name (e.g. r:id), for formats where prefixes matter. */
  qattrs?: Record<string, string>;
  children: (XmlNode | string)[];
}

/** A small, strict-enough XML reader (elements, attributes, text, CDATA, comments, PIs; no DTDs). */
export function parseXml(xml: string): XmlNode {
  const root: XmlNode = { name: "#root", attrs: {}, children: [] };
  const stack = [root];
  let i = 0;
  const top = () => stack[stack.length - 1]!;
  const local = (n: string) => n.slice(n.indexOf(":") + 1);
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      top().children.push(decodeEntities(xml.slice(i)));
      break;
    }
    if (lt > i) top().children.push(decodeEntities(xml.slice(i, lt)));
    if (xml.startsWith("<!--", lt)) {
      const e = xml.indexOf("-->", lt);
      if (e < 0) throw new Error("Unclosed comment.");
      i = e + 3;
    } else if (xml.startsWith("<![CDATA[", lt)) {
      const e = xml.indexOf("]]>", lt);
      if (e < 0) throw new Error("Unclosed CDATA section.");
      top().children.push(xml.slice(lt + 9, e));
      i = e + 3;
    } else if (xml.startsWith("<?", lt)) {
      const e = xml.indexOf("?>", lt);
      if (e < 0) throw new Error("Unclosed processing instruction.");
      i = e + 2;
    } else if (xml.startsWith("<!", lt)) {
      throw new Error("Document type declarations aren't allowed.");
    } else if (xml[lt + 1] === "/") {
      const e = xml.indexOf(">", lt);
      const name = local(xml.slice(lt + 2, e).trim());
      const open = stack.pop();
      if (!open || open.name !== name) throw new Error(`Unexpected </${name}>.`);
      i = e + 1;
    } else {
      const m = /^<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/.exec(xml.slice(lt, lt + 10000));
      if (!m) throw new Error(`Malformed tag near "${xml.slice(lt, lt + 40)}".`);
      const node: XmlNode = { name: local(m[1]!), attrs: {}, qattrs: {}, children: [] };
      for (const a of m[2]!.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) node.attrs[local(a[1]!)] = node.qattrs![a[1]!] = decodeEntities(a[2] ?? a[3] ?? "");
      top().children.push(node);
      if (!m[3]) stack.push(node);
      i = lt + m[0].length;
    }
  }
  if (stack.length > 1) throw new Error(`<${top().name}> is never closed.`);
  return root;
}

const kids = (n: XmlNode, name: string) => n.children.filter((c): c is XmlNode => typeof c !== "string" && c.name === name);
const first = (n: XmlNode | undefined, name: string) => (n ? kids(n, name)[0] : undefined);

export interface ParsedXliff {
  srcLang: string;
  trgLang: string;
  original: string;
  /** Translated text by Carmia unit id (units with every segment translated). */
  targets: Map<string, string>;
  /** The source text in the file, by unit id (to spot text that changed since export). */
  sources: Map<string, string>;
  /** Unit ids with at least one untranslated segment. */
  untranslated: string[];
}

/**
 * Read an XLIFF 2.0 file exported by Carmia (and translated anywhere).
 * `kindOf` says which units are rich text (their text is HTML-escaped); by
 * default, units with inline codes are.
 */
export function parseXliff(xml: string, kindOf?: (id: string) => TextKind | undefined): ParsedXliff {
  const doc = parseXml(xml.replace(/^﻿/, ""));
  const x = first(doc, "xliff");
  if (!x) throw new Error("This isn't an XLIFF file.");
  if (!x.attrs.version?.startsWith("2.")) throw new Error(`This is XLIFF ${x.attrs.version ?? "1.x"}; Carmia reads XLIFF 2.0. Export XLIFF 2.0 from your translation tool.`);
  const file = first(x, "file");
  if (!file) throw new Error("The XLIFF file has no <file>.");
  const out: ParsedXliff = { srcLang: x.attrs.srcLang ?? "", trgLang: x.attrs.trgLang ?? "", original: file.attrs.original ?? "", targets: new Map(), sources: new Map(), untranslated: [] };

  const units: XmlNode[] = [];
  const collect = (n: XmlNode) => n.children.forEach((c) => typeof c !== "string" && (c.name === "unit" ? units.push(c) : c.name === "group" && collect(c)));
  collect(file);
  for (const u of units) {
    const id = u.attrs.name;
    if (!id) continue;
    const data = new Map(kids(first(u, "originalData") ?? { name: "", attrs: {}, children: [] }, "data").map((d) => [d.attrs.id!, d.children.filter((c): c is string => typeof c === "string").join("")]));
    const rich = (kindOf?.(id) ?? (data.size > 0 ? "rich" : "plain")) === "rich";
    const inline = (n: XmlNode): string =>
      n.children
        .map((c) => {
          if (typeof c === "string") return rich ? htmlEscape(c) : c;
          if (c.name === "pc") return (data.get(c.attrs.dataRefStart!) ?? "") + inline(c) + (data.get(c.attrs.dataRefEnd!) ?? "");
          if (c.name === "ph" || c.name === "sc" || c.name === "ec") return data.get(c.attrs.dataRef!) ?? "";
          if (c.name === "mrk" || c.name === "sm" || c.name === "em") return inline(c);
          return "";
        })
        .join("");
    let source = "";
    let target = "";
    let complete = true;
    for (const part of u.children) {
      if (typeof part === "string") continue;
      if (part.name === "ignorable") {
        const s = inline(first(part, "source") ?? part);
        source += s;
        target += s;
      } else if (part.name === "segment") {
        const s = first(part, "source");
        const t = first(part, "target");
        const sx = s ? inline(s) : "";
        source += sx;
        if (t && (t.children.length || !sx.trim())) target += inline(t);
        else {
          complete = false;
          target += sx;
        }
      }
    }
    out.sources.set(id, source);
    if (complete) out.targets.set(id, target);
    else out.untranslated.push(id);
  }
  return out;
}
