import { parseXml, type XmlNode } from "@courseforge/schema";
import { strFromU8, unzipSync } from "fflate";
import { esc, htmlToCourse } from "./html.ts";
import type { BlockInput, CourseInput } from "@courseforge/schema";
import { mimeOf, Report, type ImportMedia, type ImportResult } from "./types.ts";

export interface PptxOptions {
  fileName?: string;
  /** Add each slide's speaker notes as text after its content. */
  notes?: boolean;
  /** Import as a Training Deck: one slide per slide, speaker notes kept as the slides' notes. */
  deck?: boolean;
}

/** Speaker notes (converted to HTML) → plain text, paragraphs kept. */
const notesText = (html: string) =>
  html
    .replace(/<\/(p|div|li|h\d)>\s*/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 5000);

type Rels = Map<string, { type: string; target: string }>;

const kids = (n: XmlNode | undefined, name?: string) => (n?.children ?? []).filter((c): c is XmlNode => typeof c !== "string" && (!name || c.name === name));
const kid = (n: XmlNode | undefined, ...path: string[]) => path.reduce<XmlNode | undefined>((cur, p) => kids(cur, p)[0], n);
/** A relationship attribute (r:id, r:embed). */
const rattr = (n: XmlNode | undefined, name: string) => n?.qattrs?.[`r:${name}`] ?? "";
const textIn = (n: XmlNode): string => n.children.map((c) => (typeof c === "string" ? c : textIn(c))).join("");

/** Resolve a relationship target relative to the part that references it. */
function resolve(from: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = from.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

/**
 * PowerPoint (.pptx) → course. A title slide gives the course title and
 * subtitle; PowerPoint sections (or Section Header slides) become lessons,
 * each slide a heading with its text, pictures and tables. Without sections,
 * every slide is a lesson. Hidden slides are left out, as are logos repeated
 * on most slides. Speaker notes come along if asked for.
 */
export function pptxToCourse(data: Uint8Array, opts: PptxOptions = {}): ImportResult {
  const r = new Report();
  const media = new Map<string, ImportMedia>();
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, { filter: (f) => f.name.startsWith("ppt/") });
  } catch {
    throw new Error("That doesn't look like a PowerPoint file (.pptx).");
  }
  const xml = (path: string) => (files[path] ? (kids(parseXml(strFromU8(files[path]!)))[0] ?? null) : null);
  const rels = (part: string): Rels => {
    const p = part.replace(/([^/]+)$/, "_rels/$1.rels");
    const root = xml(p);
    return new Map(kids(root ?? undefined, "Relationship").map((x) => [x.attrs.Id!, { type: x.attrs.Type ?? "", target: x.attrs.TargetMode === "External" ? (x.attrs.Target ?? "") : resolve(part, x.attrs.Target ?? "") }]));
  };
  const pres = xml("ppt/presentation.xml");
  if (!pres) throw new Error("That doesn't look like a PowerPoint file (.pptx).");
  const presRels = rels("ppt/presentation.xml");
  const slideIds = kids(kid(pres, "sldIdLst"), "sldId").map((s) => ({ id: s.qattrs?.id ?? "", path: presRels.get(rattr(s, "id"))?.target ?? "" }));

  // PowerPoint sections (p14:sectionLst inside extLst).
  const sections: { name: string; ids: string[] }[] = [];
  const findSections = (n: XmlNode) => {
    for (const c of kids(n)) {
      if (c.name === "sectionLst") for (const s of kids(c, "section")) sections.push({ name: s.attrs.name ?? "", ids: kids(kid(s, "sldIdLst"), "sldId").map((x) => x.qattrs?.id ?? "") });
      else findSections(c);
    }
  };
  const ext = kid(pres, "extLst");
  if (ext) findSections(ext);

  type Slide = { id: string; n: number; layout: string; title: string; html: string; notes: string; hidden: boolean; images: string[] };
  const slides: Slide[] = [];
  const imageUse = new Map<string, number>();

  slideIds.forEach(({ id, path }, i) => {
    const root = xml(path);
    if (!root) return;
    const sr = rels(path);
    const layoutPath = [...sr.values()].find((x) => x.type.endsWith("/slideLayout"))?.target;
    const layout = (layoutPath && xml(layoutPath)?.attrs.type) || "";
    const slide: Slide = { id, n: i + 1, layout, title: "", html: "", notes: "", hidden: root.attrs.show === "0", images: [] };

    const runs = (p: XmlNode, rl: Rels) => {
      let out = "";
      for (const c of kids(p)) {
        if (c.name === "br") out += "<br>";
        else if (c.name === "r" || c.name === "fld") {
          const t = esc(textIn(kid(c, "t") ?? { name: "", attrs: {}, children: [] }));
          if (!t) continue;
          const pr = kid(c, "rPr");
          let s = t;
          if (pr?.attrs.b === "1") s = `<strong>${s}</strong>`;
          if (pr?.attrs.i === "1") s = `<em>${s}</em>`;
          if (pr?.attrs.u && pr.attrs.u !== "none") s = `<u>${s}</u>`;
          const link = kid(pr, "hlinkClick");
          const href = link && rl.get(rattr(link, "id"))?.target;
          if (href && /^(https?:|mailto:)/.test(href)) s = `<a href="${esc(href).replace(/"/g, "&quot;")}">${s}</a>`;
          out += s;
        }
      }
      return out.trim();
    };

    /** A text body as HTML: bullets become (nested) lists. */
    const body = (tx: XmlNode, rl: Rels, bulletsByDefault: boolean) => {
      const paras = kids(tx, "p").map((p) => {
        const pr = kid(p, "pPr");
        const bullet = kid(pr, "buNone") ? false : kid(pr, "buChar") || kid(pr, "buAutoNum") ? true : bulletsByDefault;
        return { html: runs(p, rl), lvl: Number(pr?.attrs.lvl ?? 0), bullet, numbered: !!kid(pr, "buAutoNum") };
      }).filter((p) => p.html);
      const bullets = paras.filter((p) => p.bullet).length;
      // A single "bullet" in a body placeholder is just a sentence.
      if (bulletsByDefault && bullets === 1 && paras.length === 1) paras[0]!.bullet = false;
      let out = "";
      let depth = -1;
      const tags: string[] = [];
      const close = (to: number) => {
        while (depth > to) {
          out += `</li></${tags.pop()}>`;
          depth--;
        }
      };
      for (const p of paras) {
        if (!p.bullet) {
          close(-1);
          out += `<p>${p.html}</p>`;
          continue;
        }
        if (p.lvl > depth) {
          while (depth < p.lvl) {
            const tag = p.numbered ? "ol" : "ul";
            out += depth >= 0 && !out.endsWith("<li>") ? `<${tag}><li>` : `<${tag}><li>`;
            tags.push(tag);
            depth++;
          }
        } else {
          close(p.lvl);
          out += "</li><li>";
        }
        out += p.html;
      }
      close(-1);
      return out.replace(/<li><\/li>/g, "");
    };

    type Piece = { y: number; x: number; html: string };
    const pieces: Piece[] = [];
    const walk = (tree: XmlNode, order: { n: number }) => {
      for (const sh of kids(tree)) {
        const off = kid(sh, "spPr", "xfrm", "off") ?? kid(sh, "xfrm", "off") ?? kid(sh, "grpSpPr", "xfrm", "off");
        const y = off ? Number(off.attrs.y) : 1e12 + order.n;
        const x = off ? Number(off.attrs.x) : 0;
        order.n++;
        if (sh.name === "grpSp") walk(sh, order);
        else if (sh.name === "sp") {
          const ph = kid(sh, "nvSpPr", "nvPr", "ph");
          const type = ph ? (ph.attrs.type ?? "body") : "";
          if (["dt", "ftr", "sldNum", "hdr"].includes(type)) continue;
          const tx = kid(sh, "txBody");
          if (!tx) continue;
          if (type === "title" || type === "ctrTitle") {
            slide.title = kids(tx, "p").map((p) => textIn(p)).join(" ").replace(/\s+/g, " ").trim();
            if (type === "ctrTitle") slide.layout ||= "title";
            continue;
          }
          if (type === "subTitle") {
            const t = kids(tx, "p").map((p) => textIn(p)).join(" ").trim();
            if (t) pieces.push({ y: -1, x, html: `<p class="cf-subtitle">${esc(t)}</p>` });
            continue;
          }
          const html = body(tx, sr, !!ph && ["body", "obj"].includes(type));
          if (html) pieces.push({ y, x, html });
        } else if (sh.name === "pic") {
          const blip = kid(sh, "blipFill", "blip");
          const target = blip && sr.get(rattr(blip, "embed"))?.target;
          if (!target || !files[target]) continue;
          const pr = kid(sh, "nvPicPr", "cNvPr");
          const alt = (pr?.attrs.descr ?? "").replace(/\s+/g, " ").trim();
          const name = target.split("/").pop()!;
          const key = `pptx-${name}`;
          if (!media.has(key)) media.set(key, { data: files[target]!, type: mimeOf(name), name });
          imageUse.set(key, (imageUse.get(key) ?? 0) + 1);
          slide.images.push(key);
          const ext = kid(sh, "spPr", "xfrm", "ext");
          const size = ext ? ` width="${Math.round(Number(ext.attrs.cx) / 9525)}" height="${Math.round(Number(ext.attrs.cy) / 9525)}"` : "";
          pieces.push({ y, x, html: `<p><img src="media:${key}" alt="${esc(alt).replace(/"/g, "&quot;")}"${size} data-key="${key}"></p>` });
        } else if (sh.name === "graphicFrame") {
          const gd = kid(sh, "graphic", "graphicData");
          const tbl = kid(gd, "tbl");
          if (tbl) {
            const rows = kids(tbl, "tr").map((tr) => `<tr>${kids(tr, "tc").map((tc) => `<td>${kid(tc, "txBody") ? body(kid(tc, "txBody")!, sr, false) : ""}</td>`).join("")}</tr>`);
            const header = kid(tbl, "tblPr")?.attrs.firstRow === "1";
            const html = header && rows.length ? `<table><thead>${rows[0]!.replace(/<(\/?)td>/g, "<$1th>")}</thead><tbody>${rows.slice(1).join("")}</tbody></table>` : `<table><tbody>${rows.join("")}</tbody></table>`;
            pieces.push({ y, x, html });
          } else {
            const uri = gd?.attrs.uri ?? "";
            r.skip(/chart/.test(uri) ? "chart" : /diagram/.test(uri) ? "SmartArt" : "embedded object", "Not imported; recreate it with a chart, process or image block");
          }
        }
      }
    };
    const tree = kid(root, "cSld", "spTree");
    if (tree) walk(tree, { n: 0 });
    pieces.sort((a, b) => a.y - b.y || a.x - b.x);
    slide.html = pieces.map((p) => p.html).join("");

    const notesPath = [...sr.values()].find((x) => x.type.endsWith("/notesSlide"))?.target;
    const notes = notesPath && xml(notesPath);
    if (notes) {
      const nt = kid(notes, "cSld", "spTree");
      const bodyShape = kids(nt, "sp").find((s) => kid(s, "nvSpPr", "nvPr", "ph")?.attrs.type === "body");
      const tx = bodyShape && kid(bodyShape, "txBody");
      if (tx) slide.notes = body(tx, rels(notesPath), false);
    }
    slides.push(slide);
  });

  // Pictures on most slides (logos, backgrounds) are decoration.
  const visible = slides.filter((s) => !s.hidden);
  for (const [key, uses] of imageUse) {
    if (visible.length >= 4 && uses >= Math.ceil(visible.length * 0.6)) {
      for (const s of slides) s.html = s.html.replace(new RegExp(`<p><img [^>]*data-key="${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*></p>`, "g"), "");
      media.delete(key);
      r.skip("repeated picture (logo)", "A picture on most slides was treated as decoration and left out");
    }
  }
  const hidden = slides.length - visible.length;
  if (hidden) r.skip("hidden slide", "Hidden slides were left out");
  const withNotes = visible.filter((s) => s.notes).length;
  if (withNotes && !opts.notes && !opts.deck) r.note(`${withNotes} slide${withNotes === 1 ? " has" : "s have"} speaker notes. Import again with "Include speaker notes" to bring them in.`);

  // Course structure.
  let html = "";
  let rest = visible;
  const first = visible[0];
  if (first && (first.layout === "title" || first.layout === "ctrTitle") && first.title) {
    html += `<h1>${esc(first.title)}</h1>${first.html.match(/<p class="cf-subtitle">[\s\S]*?<\/p>/)?.[0] ?? ""}`;
    rest = visible.slice(1);
  }
  const slideHtml = (s: Slide, level: number) => `<h${level}>${esc(s.title || `Slide ${s.n}`)}</h${level}>${s.html.replace(/ class="cf-subtitle"/g, "")}${opts.notes && s.notes ? s.notes : ""}`;
  const named = sections.filter((s) => s.ids.length);
  const useSections = named.length > 1;
  const headers = rest.some((s) => s.layout === "secHead");
  if (opts.deck) return deckResult();
  if (useSections) {
    for (const sec of named) {
      const inSec = rest.filter((s) => sec.ids.includes(s.id));
      if (!inSec.length) continue;
      html += `<h2>${esc(sec.name || "Section")}</h2>`;
      for (const s of inSec) html += s.layout === "secHead" ? s.html : slideHtml(s, 3);
    }
  } else if (headers) {
    for (const s of rest) html += s.layout === "secHead" ? `<h2>${esc(s.title || `Section ${s.n}`)}</h2>${s.html}` : slideHtml(s, 3);
  } else for (const s of rest) html += slideHtml(s, 2);

  const { course } = htmlToCourse(html, { fileName: opts.fileName, report: r });
  return finish(course);

  /** A Training Deck: each PowerPoint slide is one slide (its blocks share it); sections are lessons. */
  function deckResult(): ImportResult {
    const meta = htmlToCourse(html || "<h1></h1>", { fileName: opts.fileName, report: r }).course;
    const blocksOf = (s: Slide) => {
      const blocks = htmlToCourse(`<h1>x</h1><h2>x</h2><h3>${esc(s.title || `Slide ${s.n}`)}</h3>${s.html.replace(/ class="cf-subtitle"/g, "")}`, { report: r }).course.lessons.flatMap((l) => l.blocks ?? []) as (BlockInput & { notes?: string })[];
      blocks.forEach((b, i) => i < blocks.length - 1 && (b.style = { ...(b.style ?? {}), joinNext: true }));
      const notes = s.notes && notesText(s.notes);
      if (notes && blocks[0]) blocks[0].notes = notes;
      return blocks;
    };
    const lessons: { title: string; slides: Slide[] }[] = [];
    if (useSections) for (const sec of named) lessons.push({ title: sec.name || "Section", slides: rest.filter((s) => sec.ids.includes(s.id) && s.layout !== "secHead") });
    else if (headers) for (const s of rest) s.layout === "secHead" ? lessons.push({ title: s.title || `Section ${s.n}`, slides: [] }) : (lessons.at(-1) ?? (lessons.push({ title: "Introduction", slides: [] }), lessons[0]!)).slides.push(s);
    else lessons.push({ title: "Slides", slides: rest });
    const course = {
      ...meta,
      format: "deck",
      lessons: lessons.filter((l) => l.slides.length).map((l, i) => ({ id: `deck-${i + 1}`, title: l.title, blocks: l.slides.flatMap(blocksOf) })),
    } as CourseInput;
    if (!course.lessons.length) course.lessons = [{ id: "deck-1", title: "Slides", blocks: [] }] as CourseInput["lessons"];
    return finish(course);
  }

  function finish(course: CourseInput): ImportResult {
  // Keep only media still referenced.
  const used = JSON.stringify(course);
  for (const k of [...media.keys()]) if (!used.includes(`media:${k}`)) media.delete(k);
  if ([...media.values()].some((m) => /emf|wmf/.test(m.type))) r.note("Some pictures are Windows metafiles (EMF/WMF), which browsers can't show. Replace them with PNG or JPEG.");
  return { course, report: r.done("pptx"), media };
  }
}
