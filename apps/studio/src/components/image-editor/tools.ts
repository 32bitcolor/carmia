import { unit, type Markup, type Shape, type ShapeType } from "../../lib/image-markup";

export type Tool = "select" | "crop" | ShapeType;
export interface Style {
  color: string;
  /** Line thickness and text size, as steps: 1 = the usual for this picture. */
  weight: number;
  textSize: number;
  bold: boolean;
  fill: boolean;
}

let count = 0;
export const newId = () => `m${Date.now().toString(36)}${(count++).toString(36)}`;
export const isBox = (s: Shape): s is Extract<Shape, { w: number; h: number }> => "h" in s;
export const isLine = (s: Shape): s is Extract<Shape, { x1: number }> => "x1" in s;
export const hasText = (s: Shape): s is Extract<Shape, { text: string }> => "text" in s;

export const strokeOf = (m: Markup, st: Style) => Math.round(unit(m) * 6 * st.weight * 10) / 10;
export const textOf = (m: Markup, st: Style) => Math.round(unit(m) * 22 * st.textSize * 10) / 10;

/** A shape from where the pointer went down (a) to where it is (b). A plain click makes one of a usual size. */
export function make(tool: Tool, m: Markup, st: Style, a: [number, number], b: [number, number], opts: { even?: boolean } = {}): Shape | null {
  const id = newId();
  const u = unit(m);
  const click = Math.hypot(b[0] - a[0], b[1] - a[1]) < 6 * u;
  let [bx, by] = b;
  if (opts.even && (tool === "arrow" || tool === "line")) {
    // Shift: straight across, down, or at 45°.
    const ang = Math.round(Math.atan2(by - a[1], bx - a[0]) / (Math.PI / 4)) * (Math.PI / 4);
    const d = Math.hypot(bx - a[0], by - a[1]);
    [bx, by] = [a[0] + Math.cos(ang) * d, a[1] + Math.sin(ang) * d];
  } else if (opts.even) {
    const d = Math.max(Math.abs(bx - a[0]), Math.abs(by - a[1]));
    [bx, by] = [a[0] + d * (Math.sign(bx - a[0]) || 1), a[1] + d * (Math.sign(by - a[1]) || 1)];
  }
  const box = click ? { x: a[0] - 80 * u, y: a[1] - 45 * u, w: 160 * u, h: 90 * u } : { x: Math.min(a[0], bx), y: Math.min(a[1], by), w: Math.abs(bx - a[0]), h: Math.abs(by - a[1]) };
  const width = strokeOf(m, st);
  const size = textOf(m, st);
  switch (tool) {
    case "arrow":
    case "line":
      return click ? null : { type: tool, id, x1: a[0], y1: a[1], x2: bx, y2: by, color: st.color, width };
    case "rect":
      return { type: "rect", id, ...box, color: st.color, width, fill: st.fill, radius: 6 * u };
    case "ellipse":
      return { type: "ellipse", id, ...box, color: st.color, width, fill: st.fill };
    case "highlight":
      return { type: "highlight", id, ...box, color: st.color };
    case "blur":
      return { type: "blur", id, ...box, amount: 9 * u };
    case "redact":
      return { type: "redact", id, ...box, color: "#111827" };
    case "spotlight":
      return { type: "spotlight", id, ...box };
    case "text":
      return { type: "text", id, x: click ? a[0] : box.x, y: click ? a[1] - size * 0.67 : box.y, w: click ? size * 11 : Math.max(size * 3, box.w), text: "", size, color: st.color, bold: st.bold };
    case "callout": {
      // Drag from what it points at to where the words go.
      const w = size * 12;
      const at = click ? ([a[0] + size * 2, a[1] - size * 4] as const) : ([bx - w / 2, by - size] as const);
      return { type: "callout", id, x: Math.max(0, Math.min(m.width - w, at[0])), y: Math.max(0, at[1]), w, tx: a[0], ty: a[1], text: "", size, color: st.color };
    }
    case "step":
      return { type: "step", id, x: bx, y: by, n: Math.max(0, ...m.shapes.map((s) => (s.type === "step" ? s.n : 0))) + 1, size: 40 * u * st.textSize, color: st.color };
    default:
      return null;
  }
}

export function moveBy<T extends Shape>(s: T, dx: number, dy: number, whole = true): T {
  if (isLine(s)) return { ...s, x1: s.x1 + dx, y1: s.y1 + dy, x2: s.x2 + dx, y2: s.y2 + dy };
  if (s.type === "pen") return { ...s, points: s.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
  // A callout keeps pointing at the same thing when its words are dragged; copies and arrow keys move all of it.
  if (s.type === "callout") return { ...s, x: s.x + dx, y: s.y + dy, ...(whole ? { tx: s.tx + dx, ty: s.ty + dy } : {}) };
  return { ...s, x: (s as { x: number }).x + dx, y: (s as { y: number }).y + dy };
}

export interface Handle {
  id: string;
  x: number;
  y: number;
  cursor: string;
  label: string;
}
/** Where a selected shape can be pulled. */
export function handles(s: Shape, h: number): Handle[] {
  if (isLine(s)) return [{ id: "a", x: s.x1, y: s.y1, cursor: "move", label: "Start" }, { id: "b", x: s.x2, y: s.y2, cursor: "move", label: "End" }];
  if (isBox(s)) {
    const [r, b, cx, cy] = [s.x + s.w, s.y + s.h, s.x + s.w / 2, s.y + s.h / 2];
    return [["nw", s.x, s.y], ["ne", r, s.y], ["sw", s.x, b], ["se", r, b], ["n", cx, s.y], ["s", cx, b], ["w", s.x, cy], ["e", r, cy]].map(([id, x, y]) => ({ id: id as string, x: x as number, y: y as number, cursor: `${id}-resize`, label: "Resize" }));
  }
  if (s.type === "text") return [{ id: "e", x: s.x + s.w, y: s.y + h / 2, cursor: "ew-resize", label: "Width" }];
  if (s.type === "callout") return [{ id: "e", x: s.x + s.w, y: s.y + h / 2, cursor: "ew-resize", label: "Width" }, { id: "tail", x: s.tx, y: s.ty, cursor: "move", label: "Points at" }];
  if (s.type === "step") return [{ id: "size", x: s.x + s.size / 2, y: s.y, cursor: "ew-resize", label: "Size" }];
  return [];
}

/** A box pulled by one of its handles; past the opposite side it turns over. */
export function resizeBox(o: { x: number; y: number; w: number; h: number }, id: string, x: number, y: number, even = false) {
  let [l, t, r, b] = [o.x, o.y, o.x + o.w, o.y + o.h];
  if (id.includes("w")) l = x;
  if (id.includes("e")) r = x;
  if (id.includes("n")) t = y;
  if (id.includes("s")) b = y;
  if (even && id.length === 2 && o.w && o.h) {
    const k = Math.max(Math.abs(r - l) / o.w, Math.abs(b - t) / o.h);
    if (id.includes("w")) l = r - o.w * k;
    else r = l + o.w * k;
    if (id.includes("n")) t = b - o.h * k;
    else b = t + o.h * k;
  }
  return { x: Math.min(l, r), y: Math.min(t, b), w: Math.max(1, Math.abs(r - l)), h: Math.max(1, Math.abs(b - t)) };
}
/** A mark in the middle of what's shown, for adding one by keyboard. (The pen follows a hand: it has none.) */
export function makeInMiddle(tool: Tool, m: Markup, st: Style, f: { x: number; y: number; w: number; h: number }): Shape | null {
  const [cx, cy, dx, dy] = [f.x + f.w / 2, f.y + f.h / 2, f.w / 8, f.h / 8];
  if (tool === "select" || tool === "pen" || tool === "crop") return null;
  if (tool === "text" || tool === "step") return make(tool, m, st, [cx, cy], [cx, cy]);
  if (tool === "arrow" || tool === "line") return make(tool, m, st, [cx - dx, cy + dy], [cx + dx, cy - dy]);
  if (tool === "callout") return make(tool, m, st, [cx - dx, cy + dy], [cx, cy - dy]);
  return make(tool, m, st, [cx - dx, cy - dy], [cx + dx, cy + dy]);
}

/** Wider and taller by keyboard: a line's end moves, a box's far corner, a number grows. */
export function growBy(s: Shape, dx: number, dy: number): Shape {
  if (isLine(s)) return pull(s, "b", s.x2 + dx, s.y2 + dy, false);
  if (isBox(s)) return { ...s, w: Math.max(4, s.w + dx), h: Math.max(4, s.h + dy) };
  if (s.type === "text" || s.type === "callout") return pull(s, "e", s.x + s.w + dx, s.y, false);
  if (s.type === "step") return { ...s, size: Math.max(12, Math.min(600, s.size + dx - dy)) };
  return s;
}

export function pull(s: Shape, id: string, x: number, y: number, even: boolean): Shape {
  if (isLine(s)) return id === "a" ? { ...s, x1: x, y1: y } : { ...s, x2: x, y2: y };
  if (isBox(s)) return { ...s, ...resizeBox(s, id, x, y, even) };
  if (s.type === "callout" && id === "tail") return { ...s, tx: x, ty: y };
  if (s.type === "text" || s.type === "callout") return { ...s, w: Math.max(s.size * 2, x - s.x) };
  if (s.type === "step") return { ...s, size: Math.max(12, Math.min(600, Math.hypot(x - s.x, y - s.y) * 2)) };
  return s;
}
