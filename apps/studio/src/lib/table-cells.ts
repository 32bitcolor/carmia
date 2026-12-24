/** Cells copied from a spreadsheet, a document or a web page, for a table on the canvas. */

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Plain words as a cell's text: a paragraph for each line. */
export const cellHtml = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => l.replace(/\u00a0/g, " ").trim())
    .filter(Boolean)
    .map((l) => `<p>${escape(l)}</p>`)
    .join("");

/** Rows of cells in tab- or comma-separated text. A cell in quotes may hold the separator, line breaks and "" for a quote. */
export function parseDelimited(text: string, sep: "\t" | ","): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const src = text.replace(/\r\n?/g, "\n");
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') (cell += '"', i++);
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) (row.push(cell), (cell = ""));
    else if (c === "\n") (row.push(cell), rows.push(row), (row = []), (cell = ""));
    else cell += c;
  }
  // The last line, unless the text just ended with a line break. (A quote that never closed is only a quote mark.)
  if (quoted) return parseDelimited(src.replaceAll('"', "\u201d"), sep).map((r) => r.map((x) => x.replaceAll("\u201d", '"')));
  if (cell !== "" || row.length) (row.push(cell), rows.push(row));
  return rows;
}

/** Text typed or pasted into the settings' box: tabs if it has any, else commas. Blank lines are left out. */
export const parseCells = (text: string) => parseDelimited(text, text.includes("\t") ? "\t" : ",").filter((r) => r.some((c) => c.trim()));

/** The cells in a copied HTML table, when the copy is a table and little else. */
function fromHtml(html: string): string[][] | null {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const table = doc.querySelector("table");
  if (!table) return null;
  const length = (el: Element) => (el.textContent ?? "").replace(/\s+/g, "").length;
  doc.querySelectorAll("style, script, title, meta").forEach((x) => x.remove());
  if (length(table) < length(doc.body) * 0.9) return null;
  const words = (cell: Element) => {
    cell.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
    const parts = [...cell.querySelectorAll("p, li, div")].filter((x) => !x.querySelector("p, li, div"));
    // Line breaks in the markup itself are only spaces; those made from <br> are kept.
    return parts.length ? parts.map((p) => p.textContent ?? "").join("\n") : (cell.textContent ?? "");
  };
  // Far more than any table takes, so a whole spreadsheet pasted by mistake costs nothing.
  return [...table.rows].slice(0, 200).map((r) => [...r.cells].flatMap((c) => [words(c), ...Array<string>(Math.min(8, Math.max(1, c.colSpan)) - 1).fill("")]));
}

/** What's on the clipboard, if it's more than one cell. */
export function clipboardCells(data: DataTransfer): string[][] | null {
  const html = data.getData("text/html"), text = data.getData("text/plain");
  const cells = (html && fromHtml(html)) || (text.includes("\t") ? parseDelimited(text, "\t") : null);
  return cells && (cells.length > 1 || (cells[0]?.length ?? 0) > 1) ? cells : null;
}
