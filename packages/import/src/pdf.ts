import { getDocumentProxy, getMeta } from "unpdf";
import { esc, htmlToCourse } from "./html.ts";
import { Report, type ImportResult } from "./types.ts";

interface Line {
  text: string;
  size: number;
  bold: boolean;
  x: number;
  y: number;
  page: number;
}

const BULLET = /^(?:[•◦▪▫●○■□‣⁃∙·*–-]|(\d{1,2}|[a-z])[.)])\s+/;
const PAGE_NO = /^\s*(?:page\s*)?\d+(?:\s*(?:of|\/)\s*\d+)?\s*$/i;

/**
 * PDF → course, from the text layer. Font sizes give the structure: the
 * body size is the most common one, larger sizes become headings (largest
 * first). Running headers, footers and page numbers are removed; paragraphs
 * are rebuilt across line and page breaks; bulleted and numbered lines become
 * lists. Pictures aren't imported. Scanned PDFs (no text layer) are refused.
 */
export async function pdfToCourse(data: Uint8Array, opts: { fileName?: string } = {}): Promise<ImportResult> {
  const r = new Report();
  let doc: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    doc = await getDocumentProxy(new Uint8Array(data), { fontExtraProperties: true });
  } catch (e) {
    throw new Error(/password/i.test(String(e)) ? "That PDF is password-protected. Remove the password and try again." : "That doesn't look like a PDF file.");
  }
  const totalPages = doc.numPages;
  let metaTitle = "";
  try {
    const meta = await getMeta(doc);
    metaTitle = String((meta.info as unknown as Record<string, unknown>)?.Title ?? "").trim();
  } catch {
    /* no metadata */
  }

  // Text items → lines. Rotated text (margin stamps, axis labels) is skipped.
  const lines: Line[] = [];
  let rotated = 0;
  for (let p = 0; p < totalPages; p++) {
    const page = await doc.getPage(p + 1);
    // Loading the operator list resolves the page's fonts, so their real names (…-Bold) are known.
    await page.getOperatorList();
    const content = await page.getTextContent();
    const fontBold = new Map<string, boolean>();
    const isBold = (f: string) => {
      if (!fontBold.has(f)) {
        let name = "";
        try {
          const font = page.commonObjs.get(f) as { name?: string; bold?: boolean; black?: boolean } | undefined;
          name = font?.name ?? "";
          fontBold.set(f, !!font?.bold || !!font?.black || /bold|black|heavy|semibold|demi|medi(um)?\b|-Medi|CMBX/i.test(name));
        } catch {
          fontBold.set(f, false);
        }
      }
      return fontBold.get(f)!;
    };
    const its = (content.items as { str: string; transform: number[]; width: number; fontName: string }[])
      .filter((i) => typeof i.str === "string" && i.str.length)
      .filter((i) => {
        const [a, b, c] = i.transform;
        if (Math.abs(b!) > 0.01 || Math.abs(c!) > 0.01 || a! < 0) {
          if (i.str.trim()) rotated++;
          return false;
        }
        return true;
      })
      .map((i) => ({ str: i.str, x: i.transform[4]!, y: i.transform[5]!, size: Math.round(Math.hypot(i.transform[0]!, i.transform[1]!) * 2) / 2, width: i.width, bold: isBold(i.fontName) }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    let cur: (Line & { end: number; boldChars: number; chars: number }) | null = null;
    for (const it of its) {
      const chars = it.str.trim().length;
      if (cur && Math.abs(cur.y - it.y) < Math.max(cur.size, it.size) * 0.5) {
        const gap = it.x - cur.end;
        cur.text += (gap > it.size * 0.15 && !cur.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str;
        cur.end = it.x + it.width;
        if (chars) cur.size = Math.max(cur.size, it.size);
        cur.x = Math.min(cur.x, it.x);
        cur.chars += chars;
        if (it.bold) cur.boldChars += chars;
      } else {
        if (cur) lines.push({ ...cur, bold: cur.chars > 0 && cur.boldChars / cur.chars > 0.8 });
        cur = { text: it.str, size: chars ? it.size : 0, x: it.x, y: it.y, page: p, end: it.x + it.width, bold: false, chars, boldChars: it.bold ? chars : 0 };
      }
    }
    if (cur) lines.push({ ...cur, bold: cur.chars > 0 && cur.boldChars / cur.chars > 0.8 });
    page.cleanup();
  }
  if (rotated) r.skip("rotated text", "Sideways text (margin notes, axis labels) was left out");
  for (const l of lines) l.text = l.text.replace(/\s+/g, " ").trim();
  const text = lines.filter((l) => l.text);
  if (text.reduce((n, l) => n + l.text.length, 0) < 20) throw new Error("This PDF has no text layer (it's probably scanned). Run it through OCR first, or import the original document.");

  // Running headers / footers: the same text (digits ignored) at the same height on many pages.
  const key = (l: Line) => `${l.text.replace(/\d+/g, "#").toLowerCase()}@${Math.round(l.y / 8)}`;
  const pagesWith = new Map<string, Set<number>>();
  for (const l of text) (pagesWith.get(key(l)) ?? pagesWith.set(key(l), new Set()).get(key(l))!).add(l.page);
  const kept = text.filter((l) => !PAGE_NO.test(l.text) && !(totalPages >= 3 && (pagesWith.get(key(l))?.size ?? 0) >= Math.max(3, totalPages * 0.5)));
  if (kept.length < text.length) r.note("Running headers, footers and page numbers were removed.");

  // Body size = the size with the most characters; larger sizes are heading levels.
  const chars = new Map<number, number>();
  for (const l of kept) chars.set(l.size, (chars.get(l.size) ?? 0) + l.text.length);
  const body = [...chars].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 10;
  const headingSizes = [...new Set(kept.filter((l) => l.size >= body * 1.12 && l.text.length < 160).map((l) => l.size))].sort((a, b) => b - a);
  const level = (size: number) => {
    const i = headingSizes.indexOf(size);
    return i < 0 ? 0 : Math.min(i + 1, 4);
  };

  // Lines → HTML blocks.
  const out: string[] = [];
  let para: string[] = [];
  let listTag: "ul" | "ol" | null = null;
  let li: string[] | null = null;
  let liX = 0;
  const closeLi = () => {
    if (li) out.push(`<li>${esc(join(li))}</li>`);
    li = null;
  };
  const closeList = () => {
    closeLi();
    if (listTag) out.push(`</${listTag}>`);
    listTag = null;
  };
  const closePara = () => {
    if (para.length) out.push(`<p>${esc(join(para))}</p>`);
    para = [];
  };
  const join = (parts: string[]) => parts.reduce((acc, s) => (acc.endsWith("-") && /^[a-z]/.test(s) ? acc.slice(0, -1) + s : acc ? `${acc} ${s}` : s), "");

  let prev: Line | null = null;
  let heading: { lvl: number; parts: string[]; last: Line } | null = null;
  const closeHeading = () => {
    if (heading) out.push(`<h${heading.lvl}>${esc(heading.parts.join(" "))}</h${heading.lvl}>`);
    heading = null;
  };
  // Body-size bold lines standing alone are headings too (common in reports and papers), below the size-based levels;
  // "2.1 Title" numbering nests them.
  const near = (a: Line | undefined, b: Line | undefined) => !!a && !!b && a.page === b.page && a.y - b.y < Math.max(a.size, b.size) * 1.75;
  const boldLevel = (l: Line, i: number) => {
    if (!l.bold || Math.abs(l.size - body) > 1.5 || l.text.length > 90 || l.text.split(" ").length > 14 || /[.,;]$/.test(l.text) || BULLET.test(l.text)) return 0;
    const before = kept[i - 1];
    const after = kept[i + 1];
    if ((before?.bold && near(before, l)) || (after?.bold && near(l, after))) return 0;
    const num = /^(\d+(?:\.\d+)*)\.?\s+\S/.exec(l.text);
    const depth = num ? num[1]!.split(".").length - 1 : 0;
    return Math.min(headingSizes.length + 1 + depth, 6);
  };
  for (const [i, l] of kept.entries()) {
    const lvl = level(l.size) || boldLevel(l, i);
    const gap = prev && prev.page === l.page ? prev.y - l.y : Infinity;
    if (lvl) {
      // Multi-line headings: same size, close together.
      if (heading && heading.lvl === lvl && heading.last.page === l.page && heading.last.y - l.y < l.size * 1.6) {
        heading.parts.push(l.text);
        heading.last = l;
      } else {
        closeHeading();
        closePara();
        closeList();
        heading = { lvl, parts: [l.text], last: l };
      }
      prev = l;
      continue;
    }
    closeHeading();
    const bullet = BULLET.exec(l.text);
    const spacing = prev ? Math.max(prev.size, l.size) : l.size;
    const newBlock = gap > spacing * 1.75 || (prev && prev.page !== l.page && /[.!?:]$/.test(prev.text));
    if (bullet) {
      closePara();
      const tag = bullet[1] ? "ol" : "ul";
      if (listTag !== tag) {
        closeList();
        out.push(`<${tag}>`);
        listTag = tag;
      }
      closeLi();
      li = [l.text.slice(bullet[0].length)];
      liX = l.x;
    } else if (li && !newBlock && l.x >= liX - 1) {
      li.push(l.text);
    } else {
      closeList();
      if (newBlock) closePara();
      para.push(l.text);
    }
    prev = l;
  }
  closeHeading();
  closePara();
  closeList();

  r.note("Pictures in PDFs aren't imported. Add them in the editor, or import the original Word or PowerPoint file instead.");
  const html = out.join("");
  const { course } = htmlToCourse(html, { fileName: opts.fileName, report: r, ...(metaTitle && !/^(untitled|microsoft word|document\d*)/i.test(metaTitle) && !headingSizes.length && { title: metaTitle }) });
  return { course, report: r.done("pdf"), media: new Map() };
}
