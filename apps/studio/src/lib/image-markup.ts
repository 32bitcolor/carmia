/**
 * Image markup: what the image editor draws over a picture (arrows, boxes, callouts, step numbers, blur, crop…).
 *
 * One drawing function (markupSvg) makes the picture both in the editor and when it's saved (rendered by the
 * renderer's Chromium), so a saved image is what the editor showed. The marks are kept with the image as data over
 * the untouched original, so they can be changed later, and moved onto a newer version of the same screen.
 * Coordinates are the original picture's pixels.
 */
import { z } from "zod";

const num = z.number().finite().min(-20000).max(20000);
const len = z.number().finite().min(0).max(20000);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const id = z.string().regex(/^[\w-]{1,40}$/);
const box = { id, x: num, y: num, w: len, h: len };
const text = z.string().max(2000);

export const Shape = z.discriminatedUnion("type", [
  z.object({ type: z.literal("arrow"), id, x1: num, y1: num, x2: num, y2: num, color, width: z.number().min(1).max(200) }),
  z.object({ type: z.literal("line"), id, x1: num, y1: num, x2: num, y2: num, color, width: z.number().min(1).max(200) }),
  z.object({ type: z.literal("rect"), ...box, color, width: z.number().min(0).max(200), fill: z.boolean().default(false), radius: len.default(0) }),
  z.object({ type: z.literal("ellipse"), ...box, color, width: z.number().min(0).max(200), fill: z.boolean().default(false) }),
  z.object({ type: z.literal("pen"), id, points: z.array(z.tuple([num, num])).min(1).max(5000), color, width: z.number().min(1).max(200) }),
  z.object({ type: z.literal("highlight"), ...box, color }),
  z.object({ type: z.literal("text"), id, x: num, y: num, w: len, text, size: z.number().min(4).max(600), color, bold: z.boolean().default(true) }),
  z.object({ type: z.literal("callout"), id, x: num, y: num, w: len, tx: num, ty: num, text, size: z.number().min(4).max(600), color }),
  z.object({ type: z.literal("step"), id, x: num, y: num, n: z.number().int().min(1).max(999), size: z.number().min(8).max(600), color }),
  z.object({ type: z.literal("blur"), ...box, amount: z.number().min(1).max(200) }),
  z.object({ type: z.literal("redact"), ...box, color }),
  z.object({ type: z.literal("spotlight"), ...box }),
]);
export type Shape = z.infer<typeof Shape>;
export type ShapeType = Shape["type"];

/** A font for text: one of Carmia's own, or a brand kit's files. Never any other address. */
export const MarkupFont = z.object({
  family: z.string().min(1).max(100).regex(/^[^"'\\<>{};]+$/),
  faces: z.array(z.object({ src: z.string().regex(/^\/(assets\/[a-z0-9]+|markup-fonts\/[a-z-]+)\.(woff2|woff|ttf|otf)$/), weight: z.string().regex(/^\d{3}( \d{3})?$/) })).max(20),
});
export type MarkupFont = z.infer<typeof MarkupFont>;

export const Markup = z.object({
  v: z.literal(1),
  /** The original picture's size. */
  width: z.number().int().min(1).max(20000),
  height: z.number().int().min(1).max(20000),
  crop: z.object({ x: num, y: num, w: z.number().min(1).max(20000), h: z.number().min(1).max(20000) }).nullable().default(null),
  font: MarkupFont.nullable().default(null),
  /** The brand kit its colors and font came from. */
  kitId: z.string().max(60).nullable().default(null),
  shapes: z.array(Shape).max(500).default([]),
});
export type Markup = z.infer<typeof Markup>;

export const DEFAULT_FONT: MarkupFont = { family: "Inter Variable", faces: [{ src: "/markup-fonts/inter.woff2", weight: "100 900" }] };
/** Carmia's own fonts, as files the editor and the renderer share. */
export const OWN_FONTS: Record<string, string> = { "Inter Variable": "inter", "Manrope Variable": "manrope", "Fraunces Variable": "fraunces", "Space Grotesk Variable": "space-grotesk", "DM Sans Variable": "dm-sans" };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => String(Math.round(v * 100) / 100);

/** White or near-black, whichever reads better on a color. */
export function textOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.0565 ? "#ffffff" : "#111827";
}

/** What a picture shows: its crop, or all of it. */
export const frameOf = (m: Markup) => m.crop ?? { x: 0, y: 0, w: m.width, h: m.height };

/** A size that looks the same on a small screenshot and a double-density one. */
export const unit = (m: { width: number; height: number }) => Math.max(0.5, Math.max(m.width, m.height) / 1280);

export const fontFaces = (f: MarkupFont, url: (src: string) => string = (s) => s) =>
  f.faces.map((x) => `@font-face{font-family:"${f.family}";src:url("${url(x.src)}");font-weight:${x.weight};font-display:block}`).join("");

export const LINE = 1.35;
/** A block of wrapped text. Its height is whatever the text needs; `pad` and a background make a bubble. */
function html(x: number, y: number, w: number, m: Markup, style: string, content: string) {
  const family = (m.font ?? DEFAULT_FONT).family;
  return `<foreignObject x="${n(x)}" y="${n(y)}" width="${n(Math.max(1, w))}" height="${m.height * 2}" style="overflow:visible;pointer-events:none"><div xmlns="http://www.w3.org/1999/xhtml" data-text="" style="pointer-events:auto;box-sizing:border-box;margin:0;font-family:&quot;${esc(family)}&quot;,Inter,Arial,sans-serif;line-height:${LINE};letter-spacing:normal;text-align:left;white-space:pre-wrap;overflow-wrap:break-word;${style}">${esc(content) || "&#8203;"}</div></foreignObject>`;
}

/** One shape. Outer <g> carries data-id, for picking it in the editor. */
export function shapeSvg(s: Shape, m: Markup, href: string): string {
  const g = (inner: string) => `<g data-id="${s.id}">${inner}</g>`;
  const bx = (o: { x: number; y: number; w: number; h: number }) => `x="${n(o.x)}" y="${n(o.y)}" width="${n(o.w)}" height="${n(o.h)}"`;
  switch (s.type) {
    case "line":
      return g(`<line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(s.x2)}" y2="${n(s.y2)}" stroke="${s.color}" stroke-width="${n(s.width)}" stroke-linecap="round"/>`);
    case "arrow": {
      const d = Math.hypot(s.x2 - s.x1, s.y2 - s.y1) || 1;
      const [ux, uy] = [(s.x2 - s.x1) / d, (s.y2 - s.y1) / d];
      const head = Math.min(s.width * 4.2, d);
      const half = head * 0.52;
      const [bxx, byy] = [s.x2 - ux * head, s.y2 - uy * head];
      return g(
        `<g filter="url(#lift)"><line x1="${n(s.x1)}" y1="${n(s.y1)}" x2="${n(bxx + ux * head * 0.25)}" y2="${n(byy + uy * head * 0.25)}" stroke="${s.color}" stroke-width="${n(s.width)}" stroke-linecap="round"/>` +
          `<path d="M${n(s.x2)} ${n(s.y2)}L${n(bxx - uy * half)} ${n(byy + ux * half)}L${n(bxx + ux * head * 0.18)} ${n(byy + uy * head * 0.18)}L${n(bxx + uy * half)} ${n(byy - ux * half)}Z" fill="${s.color}" stroke="${s.color}" stroke-width="${n(s.width * 0.3)}" stroke-linejoin="round"/></g>`,
      );
    }
    case "rect":
      return g(`<rect ${bx(s)} rx="${n(s.radius)}" fill="${s.fill ? s.color : "none"}" stroke="${s.color}" stroke-width="${n(s.width)}" stroke-linejoin="round"/>`);
    case "ellipse":
      return g(`<ellipse cx="${n(s.x + s.w / 2)}" cy="${n(s.y + s.h / 2)}" rx="${n(s.w / 2)}" ry="${n(s.h / 2)}" fill="${s.fill ? s.color : "none"}" stroke="${s.color}" stroke-width="${n(s.width)}"/>`);
    case "pen": {
      const [first, ...rest] = s.points;
      const d = `M${n(first![0])} ${n(first![1])}` + (rest.length ? rest.map((p, i) => { const q = rest[i + 1]; return q ? `Q${n(p[0])} ${n(p[1])} ${n((p[0] + q[0]) / 2)} ${n((p[1] + q[1]) / 2)}` : `L${n(p[0])} ${n(p[1])}`; }).join("") : "l0.01 0");
      return g(`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${n(s.width)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    }
    case "highlight":
      return g(`<rect ${bx(s)} fill="${s.color}" opacity="0.4" style="mix-blend-mode:multiply"/>`);
    case "text":
      return g(html(s.x, s.y, s.w, m, `font-size:${n(s.size)}px;font-weight:${s.bold ? 700 : 400};color:${s.color}`, s.text));
    case "callout": {
      const pad = s.size * 0.6;
      // The tail comes from behind the first line, so it meets the bubble whatever its height.
      const [cx, cy] = [Math.max(s.x + s.size, Math.min(s.x + s.w - s.size, s.tx)), s.y + pad + (s.size * LINE) / 2];
      const d = Math.hypot(s.tx - cx, s.ty - cy) || 1;
      const half = Math.min(s.size * 0.75, s.w / 4);
      const [px, py] = [(-(s.ty - cy) / d) * half, ((s.tx - cx) / d) * half];
      return g(
        `<g filter="url(#lift)"><path d="M${n(cx + px)} ${n(cy + py)}L${n(s.tx)} ${n(s.ty)}L${n(cx - px)} ${n(cy - py)}Z" fill="${s.color}" stroke="${s.color}" stroke-width="${n(s.size * 0.08)}" stroke-linejoin="round"/></g>` +
          html(s.x, s.y, s.w, m, `font-size:${n(s.size)}px;font-weight:600;color:${textOn(s.color)};background:${s.color};border-radius:${n(s.size * 0.45)}px;padding:${n(pad)}px ${n(pad * 1.3)}px`, s.text),
      );
    }
    case "step":
      return g(
        `<g filter="url(#lift)"><circle cx="${n(s.x)}" cy="${n(s.y)}" r="${n(s.size / 2)}" fill="${s.color}" stroke="#ffffff" stroke-width="${n(s.size * 0.07)}"/></g>` +
          `<text x="${n(s.x)}" y="${n(s.y)}" text-anchor="middle" dominant-baseline="central" font-family="&quot;${esc((m.font ?? DEFAULT_FONT).family)}&quot;,Inter,Arial,sans-serif" font-size="${n(s.size * (s.n > 99 ? 0.4 : s.n > 9 ? 0.48 : 0.56))}" font-weight="700" fill="${textOn(s.color)}">${s.n}</text>`,
      );
    case "blur": {
      // Blurred from the picture around it too, so the edges don't fade; then cut to the box.
      const a = n(s.amount);
      return g(`<clipPath id="c-${s.id}"><rect ${bx(s)}/></clipPath><filter id="f-${s.id}" x="0" y="0" width="${m.width}" height="${m.height}" filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="${a}" edgeMode="duplicate"/></filter><g clip-path="url(#c-${s.id})"><image href="${href}" width="${m.width}" height="${m.height}" preserveAspectRatio="none" filter="url(#f-${s.id})"/></g><rect ${bx(s)} fill="transparent"/>`);
    }
    case "redact":
      return g(`<rect ${bx(s)} fill="${s.color}"/>`);
    case "spotlight":
      return g(`<rect ${bx(s)} rx="${n(unit(m) * 8)}" fill="transparent"/>`);
  }
}

/** Effects on the picture go under the marks, whatever order they were added in: a blur never blurs an arrow. */
const LAYER: Partial<Record<ShapeType, number>> = { blur: 0, redact: 1, spotlight: 2, highlight: 3 };
export const drawOrder = (shapes: Shape[]) => shapes.map((s, i) => [LAYER[s.type] ?? 4, i, s] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);

/** Everything inside the <svg>: the picture (from `href`), then its marks. */
export function markupInner(m: Markup, href: string): string {
  const u = unit(m);
  const spots = m.shapes.filter((s) => s.type === "spotlight");
  const all = `<rect x="0" y="0" width="${m.width}" height="${m.height}"`;
  return (
    `<defs><filter id="lift" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="${n(u)}" stdDeviation="${n(u * 1.6)}" flood-color="#000" flood-opacity="0.28"/></filter>` +
    (spots.length ? `<mask id="spots">${all} fill="#fff"/>${spots.map((s) => `<rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.w)}" height="${n(s.h)}" rx="${n(u * 8)}" fill="#000"/>`).join("")}</mask>` : "") +
    `</defs><image href="${href}" width="${m.width}" height="${m.height}" preserveAspectRatio="none"/>` +
    drawOrder(m.shapes)
      .map((s, i, list) => (s.type === "spotlight" && list.findIndex((x) => x.type === "spotlight") === i ? `${all} fill="#0b1020" opacity="0.6" mask="url(#spots)" pointer-events="none"/>` : "") + shapeSvg(s, m, href))
      .join("")
  );
}

/** The same marks on another size of the picture (a screen recaptured at another density). */
export function scaleMarkup(m: Markup, width: number, height: number): Markup {
  if (m.width === width && m.height === height) return m;
  // By width: a taller or shorter screen keeps its marks where they were from the top left.
  const k = width / m.width;
  const by = <T extends object>(o: T): T =>
    Object.fromEntries(Object.entries(o).map(([key, v]) => [key, typeof v === "number" && key !== "n" ? v * k : key === "points" ? (v as [number, number][]).map(([x, y]) => [x * k, y * k]) : v])) as T;
  const crop = m.crop && by(m.crop);
  const fits = crop && crop.x < width && crop.y < height;
  return { ...m, width, height, crop: fits ? { x: crop.x, y: crop.y, w: Math.min(crop.w, width - crop.x), h: Math.min(crop.h, height - crop.y) } : null, shapes: m.shapes.map(by) };
}

/** Steps count 1, 2, 3… in the order they are, after one is taken out. */
export function renumber(shapes: Shape[]): Shape[] {
  const order = shapes.filter((s) => s.type === "step").sort((a, b) => a.n - b.n).map((s) => s.id);
  return shapes.map((s) => (s.type === "step" ? { ...s, n: order.indexOf(s.id) + 1 } : s));
}
