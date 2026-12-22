import { describe, expect, it } from "vitest";
import { drawOrder, Markup, markupInner, renumber, scaleMarkup, type Shape, textOn } from "./image-markup";
import { make, moveBy, pull } from "../components/image-editor/tools";

const doc = (shapes: unknown[] = [], extra = {}) => Markup.parse({ v: 1, width: 1280, height: 800, shapes, ...extra });
const style = { color: "#0f766e", weight: 1, textSize: 1, bold: true, fill: false };

describe("image markup", () => {
  it("words can't become markup, and nothing but plain values gets into the drawing", () => {
    const svg = markupInner(doc([{ type: "text", id: "t", x: 0, y: 0, w: 100, text: `</div></foreignObject><script>alert(1)</script><img src=x onerror="1">`, size: 20, color: "#111827" }]), "/assets/a.png");
    expect(svg).not.toMatch(/<script|<img /);
    expect(svg).toContain("&lt;script&gt;");
    const bad = (s: unknown) => Markup.safeParse({ v: 1, width: 10, height: 10, shapes: [s] }).success;
    expect(bad({ type: "rect", id: "a", x: 0, y: 0, w: 1, h: 1, color: `red" onload="x`, width: 1 })).toBe(false);
    expect(bad({ type: "rect", id: `a"><script>`, x: 0, y: 0, w: 1, h: 1, color: "#ffffff", width: 1 })).toBe(false);
    const font = (src: string, family = "Brand") => Markup.safeParse({ v: 1, width: 10, height: 10, font: { family, faces: [{ src, weight: "400" }] } }).success;
    expect([font("/assets/abc123.woff2"), font("/markup-fonts/inter.woff2"), font("https://evil.example/f.woff2"), font("/assets/../../etc/passwd"), font("/assets/a.woff2", `x"}</style>`)]).toEqual([true, true, false, false, false]);
  });

  it("effects on the picture go under the marks: a blur added last never blurs an arrow", () => {
    const m = doc([
      { type: "arrow", id: "a", x1: 0, y1: 0, x2: 50, y2: 50, color: "#e11d48", width: 5 },
      { type: "redact", id: "r", x: 0, y: 0, w: 9, h: 9, color: "#111827" },
      { type: "blur", id: "b", x: 0, y: 0, w: 9, h: 9, amount: 5 },
    ]);
    expect(drawOrder(m.shapes).map((s) => s.id)).toEqual(["b", "r", "a"]);
  });

  it("moves onto the same screen at another density, and drops a crop that no longer fits", () => {
    const m = doc([{ type: "step", id: "s", x: 100, y: 50, n: 2, size: 40, color: "#e11d48" }], { crop: { x: 10, y: 10, w: 200, h: 100 } });
    const big = scaleMarkup(m, 2560, 1600);
    expect(big.shapes[0]).toMatchObject({ x: 200, y: 100, size: 80, n: 2 });
    expect(big.crop).toEqual({ x: 20, y: 20, w: 400, h: 200 });
    expect(scaleMarkup({ ...m, crop: { x: 0, y: 700, w: 100, h: 90 } }, 1280, 400).crop).toBeNull();
    expect(Markup.safeParse(big).success).toBe(true);
  });

  it("steps count on, and close the gap when one goes", () => {
    let m = doc();
    for (let i = 0; i < 3; i++) m = { ...m, shapes: [...m.shapes, make("step", m, style, [i, i], [i, i])!] };
    expect(m.shapes.map((s) => (s as { n: number }).n)).toEqual([1, 2, 3]);
    expect(renumber(m.shapes.filter((_, i) => i !== 0)).map((s) => (s as { n: number }).n)).toEqual([1, 2]);
  });

  it("everything a tool can draw is valid to save, dragged either way or just clicked", () => {
    const m = doc();
    for (const t of ["arrow", "line", "rect", "ellipse", "highlight", "spotlight", "blur", "redact", "text", "callout", "step"] as const)
      for (const to of [[300, 200], [10, 10], [101, 101]] as [number, number][]) {
        const s = make(t, m, style, [100, 100], to);
        if (s) expect(Markup.safeParse({ ...m, shapes: [s] }).success, `${t} to ${to}`).toBe(true);
      }
  });

  it("dragging a callout's words leaves it pointing at the same thing; a box pulled past its side turns over", () => {
    const c = { type: "callout", id: "c", x: 10, y: 10, w: 100, tx: 300, ty: 300, text: "Hi", size: 20, color: "#0f766e" } as Shape;
    expect(moveBy(c, 5, 5, false)).toMatchObject({ x: 15, y: 15, tx: 300, ty: 300 });
    expect(moveBy(c, 5, 5)).toMatchObject({ x: 15, tx: 305 });
    expect(pull({ type: "spotlight", id: "s", x: 100, y: 100, w: 50, h: 50 }, "nw", 200, 180, false)).toMatchObject({ x: 150, y: 150, w: 50, h: 30 });
  });

  it("picks readable words on a color", () => {
    expect([textOn("#111827"), textOn("#fde047"), textOn("#ffffff"), textOn("#0f766e")]).toEqual(["#ffffff", "#111827", "#111827", "#ffffff"]);
  });
});
