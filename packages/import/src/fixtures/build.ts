/**
 * Builders for small but real .docx, .pptx and .pdf files, used by the unit
 * tests and the studio end-to-end test (which runs this file with Node's type
 * stripping). Hand-written OOXML / PDF keeps the fixtures readable and free of
 * binary blobs.
 */
import { strToU8, zipSync, zlibSync } from "fflate";

/** A small valid PNG (8×6, two colours), encoded here so its CRCs are right. */
export const PNG = (() => {
  const w = 8, h = 6;
  const raw = new Uint8Array(h * (1 + w * 3));
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) raw.set(i < w / 2 ? [200, 60, 40] : [40, 90, 200], y * (1 + w * 3) + 1 + i * 3);
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 0xff]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const chunk = (type: string, data: Uint8Array) => { const td = new Uint8Array([...strToU8(type), ...data]); return [...u32(data.length), ...td, ...u32(crc(td))]; };
  const ihdr = new Uint8Array([...u32(w), ...u32(h), 8, 2, 0, 0, 0]);
  return new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", ihdr), ...chunk("IDAT", zlibSync(raw)), ...chunk("IEND", new Uint8Array())]);
})();

const x = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const zip = (files: Record<string, string | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])));
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

/* -------------------------------------------------------------------- docx */

export type DocxPara =
  | { style?: "Title" | "Subtitle" | "Heading1" | "Heading2" | "Heading3" | "Quote" | "Caption"; text: string; bold?: string; link?: { text: string; url: string } }
  | { bullet: string; level?: number }
  | { image: string; alt: string }
  | { table: string[][] };

export function makeDocx(paras: DocxPara[]): Uint8Array {
  const rels: string[] = [`<Relationship Id="rIdStyles" Type="${REL}/styles" Target="styles.xml"/>`, `<Relationship Id="rIdNum" Type="${REL}/numbering" Target="numbering.xml"/>`];
  let img = 0;
  const run = (t: string, bold = false) => `<w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${x(t)}</w:t></w:r>`;
  const body = paras
    .map((p) => {
      if ("bullet" in p) return `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${p.level ?? 0}"/><w:numId w:val="1"/></w:numPr></w:pPr>${run(p.bullet)}</w:p>`;
      if ("image" in p) {
        img++;
        rels.push(`<Relationship Id="rIdImg${img}" Type="${REL}/image" Target="media/image${img}.png"/>`);
        return `<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="952500" cy="952500"/><wp:docPr id="${img}" name="Picture ${img}" descr="${x(p.alt)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${img}" name="image${img}.png" descr="${x(p.alt)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${img}"/></pic:blipFill><pic:spPr/></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      }
      if ("table" in p) return `<w:tbl>${p.table.map((row) => `<w:tr>${row.map((c) => `<w:tc><w:p>${run(c)}</w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
      let runs = run(p.text);
      if (p.bold) runs += run(p.bold, true);
      if (p.link) {
        rels.push(`<Relationship Id="rIdLink" Type="${REL}/hyperlink" Target="${x(p.link.url)}" TargetMode="External"/>`);
        runs += `<w:hyperlink r:id="rIdLink">${run(p.link.text)}</w:hyperlink>`;
      }
      return `<w:p>${p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : ""}${runs}</w:p>`;
    })
    .join("");
  const style = (id: string, name: string) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`;
  const files: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    "_rels/.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/document.xml": `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${REL}"><w:body>${body}</w:body></w:document>`,
    "word/_rels/document.xml.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`,
    "word/styles.xml": `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${style("Title", "Title")}${style("Subtitle", "Subtitle")}${style("Heading1", "heading 1")}${style("Heading2", "heading 2")}${style("Heading3", "heading 3")}${style("Quote", "Quote")}${style("Caption", "caption")}${style("ListParagraph", "List Paragraph")}</w:styles>`,
    "word/numbering.xml": `${XML}<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
  };
  for (let i = 1; i <= img; i++) files[`word/media/image${i}.png`] = PNG;
  return zip(files);
}

/* -------------------------------------------------------------------- pptx */

export interface PptxSlide {
  layout?: "title" | "secHead" | "obj";
  title?: string;
  subtitle?: string;
  bullets?: (string | { text: string; level: number; bold?: boolean })[];
  text?: string;
  image?: { alt: string; name?: string };
  table?: string[][];
  notes?: string;
  hidden?: boolean;
}

export function makePptx(slides: PptxSlide[], opts: { sections?: { name: string; slides: number[] }[] } = {}): Uint8Array {
  const P = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + REL + '" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const files: Record<string, string | Uint8Array> = {};
  const ct: string[] = [];
  const layouts = ["title", "secHead", "obj"];
  layouts.forEach((t, i) => {
    files[`ppt/slideLayouts/slideLayout${i + 1}.xml`] = `${XML}<p:sldLayout ${P} type="${t}"><p:cSld><p:spTree/></p:cSld></p:sldLayout>`;
  });
  const ph = (type: string | null, paras: string, y: number) => `<p:sp><p:nvSpPr><p:cNvPr id="${y}" name="s"/><p:cNvSpPr/><p:nvPr>${type === null ? "" : `<p:ph${type ? ` type="${type}"` : ""}/>`}</p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="100" y="${y}"/><a:ext cx="100" cy="100"/></a:xfrm></p:spPr><p:txBody>${paras}</p:txBody></p:sp>`;
  const para = (t: string, lvl = 0, bold = false) => `<a:p>${lvl ? `<a:pPr lvl="${lvl}"/>` : ""}<a:r>${bold ? '<a:rPr b="1"/>' : "<a:rPr/>"}<a:t>${x(t)}</a:t></a:r></a:p>`;
  slides.forEach((s, i) => {
    const n = i + 1;
    const rels = [`<Relationship Id="rId1" Type="${REL}/slideLayout" Target="../slideLayouts/slideLayout${layouts.indexOf(s.layout ?? "obj") + 1}.xml"/>`];
    let tree = "";
    if (s.title) tree += ph(s.layout === "title" ? "ctrTitle" : "title", para(s.title), 10);
    if (s.subtitle) tree += ph("subTitle", para(s.subtitle), 20);
    if (s.bullets) tree += ph("", s.bullets.map((b) => (typeof b === "string" ? para(b) : para(b.text, b.level, b.bold))).join(""), 30);
    if (s.text) tree += ph(null, para(s.text), 40);
    if (s.image) {
      const name = s.image.name ?? `image${n}.png`;
      rels.push(`<Relationship Id="rId2" Type="${REL}/image" Target="../media/${name}"/>`);
      files[`ppt/media/${name}`] = PNG;
      tree += `<p:pic><p:nvPicPr><p:cNvPr id="50" name="Picture" descr="${x(s.image.alt)}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/></p:blipFill><p:spPr><a:xfrm><a:off x="100" y="50"/><a:ext cx="1905000" cy="952500"/></a:xfrm></p:spPr></p:pic>`;
    }
    if (s.table) {
      tree += `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="60" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="100" y="60"/><a:ext cx="100" cy="100"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/>${s.table.map((row) => `<a:tr h="100">${row.map((c) => `<a:tc><a:txBody>${para(c)}</a:txBody></a:tc>`).join("")}</a:tr>`).join("")}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
    }
    if (s.notes) {
      rels.push(`<Relationship Id="rId3" Type="${REL}/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`);
      files[`ppt/notesSlides/notesSlide${n}.xml`] = `${XML}<p:notes ${P}><p:cSld><p:spTree>${ph("sldImg", "", 1).replace(/<p:txBody>.*<\/p:txBody>/, "<p:txBody></p:txBody>")}${ph("body", para(s.notes), 2)}</p:spTree></p:cSld></p:notes>`;
    }
    files[`ppt/slides/slide${n}.xml`] = `${XML}<p:sld ${P}${s.hidden ? ' show="0"' : ""}><p:cSld><p:spTree>${tree}</p:spTree></p:cSld></p:sld>`;
    files[`ppt/slides/_rels/slide${n}.xml.rels`] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`;
    ct.push(`<Override PartName="/ppt/slides/slide${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`);
  });
  const sections = opts.sections
    ? `<p:extLst><p:ext uri="{521415D9-36F7-43E2-AB2F-B90AF26B5E84}"><p14:sectionLst xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main">${opts.sections.map((s) => `<p14:section name="${x(s.name)}" id="{${s.name}}"><p14:sldIdLst>${s.slides.map((n) => `<p14:sldId id="${255 + n}"/>`).join("")}</p14:sldIdLst></p14:section>`).join("")}</p14:sectionLst></p:ext></p:extLst>`
    : "";
  files["ppt/presentation.xml"] = `${XML}<p:presentation ${P}><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdS${i + 1}"/>`).join("")}</p:sldIdLst>${sections}</p:presentation>`;
  files["ppt/_rels/presentation.xml.rels"] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides.map((_, i) => `<Relationship Id="rIdS${i + 1}" Type="${REL}/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}</Relationships>`;
  files["[Content_Types].xml"] = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>${ct.join("")}</Types>`;
  files["_rels/.rels"] = `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/></Relationships>`;
  return zip(files);
}

/* --------------------------------------------------------------------- pdf */

/** Lines per page, top to bottom: [text, font size, bold?]. Pages get a running footer and page number, and optionally a sideways margin stamp. */
export function makePdf(pages: [string, number, boolean?][][], opts: { footer?: string; title?: string; stamp?: string } = {}): Uint8Array {
  const objs: string[] = [];
  const add = (s: string) => objs.push(s) - 1 + 1;
  const pdfStr = (s: string) => `(${s.replace(/•/g, "\x95").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")})`;
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("PAGES");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids: number[] = [];
  pages.forEach((lines, p) => {
    let y = 760;
    let ops = "";
    for (const [t, size, bold] of lines) {
      y -= size * 1.4 + (size > 13 || bold ? 10 : 0);
      ops += `BT /F${bold ? 2 : 1} ${size} Tf 72 ${y} Td ${pdfStr(t)} Tj ET\n`;
    }
    if (opts.stamp) ops += `BT /F1 14 Tf 0 1 -1 0 30 300 Tm ${pdfStr(opts.stamp)} Tj ET\n`;
    if (opts.footer) ops += `BT /F1 9 Tf 72 40 Td ${pdfStr(opts.footer)} Tj ET\nBT /F1 9 Tf 500 40 Td ${pdfStr(String(p + 1))} Tj ET\n`;
    const content = add(`<< /Length ${ops.length} >>\nstream\n${ops}endstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`));
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  const info = opts.title ? add(`<< /Title ${pdfStr(opts.title)} >>`) : 0;
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R${info ? ` /Info ${info} 0 R` : ""} >>\nstartxref\n${xref}\n%%EOF\n`;
  return strToU8(out, true);
}

/** A minimal Rise-style export zip: scormcontent/index.html with the course + an asset. */
export function makeRiseZip(data: unknown, assets: Record<string, Uint8Array> = {}): Uint8Array {
  const b64 = btoa(String.fromCharCode(...strToU8(JSON.stringify(data))));
  const files: Record<string, string | Uint8Array> = {
    "imsmanifest.xml": `${XML}<manifest/>`,
    "scormcontent/index.html": `<!doctype html><html><body><script>window.__fetchCourse = function(){ return deserialize("${b64}"); }</script></body></html>`,
  };
  for (const [k, v] of Object.entries(assets)) files[`scormcontent/assets/${k}`] = v;
  return zip(files);
}
