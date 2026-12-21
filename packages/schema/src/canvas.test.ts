import { describe, expect, it } from "vitest";
import { CanvasBlock } from "./blocks.ts";
import { analyzeCanvas, canvasReadingOrder, canvasRatio, cleanFocusOrder, frameOn, isDecorative, moveInReadingOrder, readingOrderInfo, hiddenOn, stackedPhoneLayout, canvasText, clickElement, completionRule, initialCanvasState, interactiveIds, readingOrder, runTriggers } from "./canvas.ts";
import { starterBlock } from "./starters.ts";

const make = (content: unknown) => CanvasBlock.parse({ id: "b", type: "canvas", content }).content;
const f = (x: number, y: number) => ({ x, y, w: 10, h: 10 });

describe("canvas logic", () => {
  const c = make({
    variables: [{ id: "n", name: "Found", initial: 0 }],
    elements: [
      { id: "a", kind: "button", text: "A", frame: f(10, 10) },
      { id: "b", kind: "button", text: "B", frame: f(30, 11) },
      { id: "card", kind: "shape", text: "<p>Card</p>", frame: f(50, 50), hidden: true },
      { id: "done", kind: "text", text: "<p>{{found}} found</p>", frame: f(0, 80), hidden: true },
    ],
    triggers: [
      { id: "t1", on: "click", element: "a", actions: [{ do: "toggle", target: "card" }, { do: "add-variable", variableId: "n", value: 1 }] },
      { id: "t2", on: "click", element: "b", when: [{ variableId: "n", op: "gte", value: 1 }], actions: [{ do: "toggle-selected", target: "b" }, { do: "add-variable", variableId: "n", value: 1 }] },
      { id: "t3", on: "variable", when: [{ variableId: "n", op: "eq", value: 2 }], actions: [{ do: "show", target: "done" }, { do: "complete" }] },
    ],
  });

  it("clicks run actions, mark visited and respect conditions", () => {
    let s = initialCanvasState(c);
    expect(s.visible).toEqual({ a: true, b: true, card: false, done: false });
    // B's trigger needs Found ≥ 1: nothing happens yet, but B still counts as visited.
    let r = clickElement(c, s, "b");
    expect(r.state.selected.b).toBeFalsy();
    expect(r.state.visited.b).toBe(true);
    s = clickElement(c, r.state, "a").state;
    expect(s.visible.card).toBe(true);
    expect(s.values.n).toBe(1);
    r = clickElement(c, s, "b");
    expect(r.state.selected.b).toBe(true);
    // Found reached 2: the variable trigger fires once, in the same step.
    expect(r.state.visible.done).toBe(true);
    expect(r.effects).toEqual([{ kind: "complete" }]);
    expect(canvasText(c.elements[3]!.text, c, r.state.values)).toBe("<p>2 found</p>");
    // Staying at 2 doesn't fire it again.
    expect(runTriggers(c, r.state, () => false).effects).toEqual([]);
  });

  it("variable triggers can't loop forever", () => {
    const loop = make({
      variables: [{ id: "x", name: "X", initial: 0 }],
      triggers: [
        { id: "p", on: "variable", when: [{ variableId: "x", op: "eq", value: 1 }], actions: [{ do: "set-variable", variableId: "x", value: 0 }] },
        { id: "q", on: "variable", when: [{ variableId: "x", op: "eq", value: 0 }], actions: [{ do: "set-variable", variableId: "x", value: 1 }] },
        { id: "go", on: "enter-view", actions: [{ do: "set-variable", variableId: "x", value: 1 }] },
      ],
    });
    expect(() => runTriggers(loop, initialCanvasState(loop), (t) => t.on === "enter-view")).not.toThrow();
  });

  it("reading order, interactivity and completion", () => {
    expect(readingOrder(c.elements).map((e) => e.id)).toEqual(["a", "b", "card", "done"]);
    expect([...interactiveIds(c)].sort()).toEqual(["a", "b"]);
    expect(completionRule(c)).toBe("action");
    expect(completionRule(make({ elements: [{ id: "a", kind: "shape", label: "A", frame: f(0, 0) }], triggers: [{ id: "t", on: "click", element: "a", actions: [{ do: "replay" }] }] }))).toBe("visit-all");
    expect(completionRule(make({ elements: [{ id: "a", kind: "text", text: "<p>Hi</p>", frame: f(0, 0) }] }))).toBe("view");
  });

  it("finds broken references and accessibility gaps", () => {
    const bad = make({
      elements: [
        { id: "i", kind: "image", image: { src: "x.jpg" }, frame: f(0, 0) },
        { id: "s", kind: "shape", frame: { x: 95, y: 0, w: 10, h: 10 } },
        { id: "h", kind: "text", text: "<p>Secret</p>", frame: f(0, 50), hidden: true },
      ],
      triggers: [
        { id: "t", on: "click", element: "s", actions: [{ do: "show", target: "nope" }, { do: "add-variable", variableId: "v", value: 1 }, { do: "open-url", url: "javascript:alert(1)" }] },
        { id: "u", on: "variable", actions: [{ do: "complete" }] },
      ],
    });
    const codes = analyzeCanvas(bad).map((p) => p.code).sort();
    expect(codes).toEqual(["canvas-action-url", "canvas-alt", "canvas-name", "canvas-never-shown", "canvas-outside", "canvas-trigger-condition", "canvas-unknown-target", "canvas-unknown-variable"]);
  });

  it("the starter is valid and has no problems", () => {
    const s = CanvasBlock.parse({ id: "x", ...starterBlock("canvas") }).content;
    expect(analyzeCanvas(s)).toEqual([]);
    expect(completionRule(s)).toBe("action");
  });
});

describe("canvas device layouts", () => {
  const c = make({
    aspect: "16:9",
    devices: { tablet: { aspect: "4:3" }, phone: { aspect: "4:5" } },
    elements: [
      { id: "pic", kind: "image", image: { src: "/x.jpg", alt: "A team" }, frame: { x: 0, y: 0, w: 50, h: 100 }, devices: { phone: { frame: { x: 5, y: 5, w: 90, h: 40 } } } },
      { id: "txt", kind: "text", text: "<p>Hello</p>", frame: { x: 55, y: 10, w: 40, h: 20 }, devices: { tablet: { frame: { x: 50, y: 10, w: 45, h: 30 } } } },
      { id: "arrow", kind: "line", frame: { x: 55, y: 50, w: 30, h: 6 }, devices: { phone: { hide: true } } },
    ],
  });
  it("picks each device's frame, falling back to the tablet and then the desktop frame", () => {
    const [pic, txt] = c.elements;
    expect(frameOn(pic!, c, "desktop")).toEqual({ x: 0, y: 0, w: 50, h: 100 });
    expect(frameOn(pic!, c, "tablet")).toEqual({ x: 0, y: 0, w: 50, h: 100 });
    expect(frameOn(pic!, c, "phone")).toEqual({ x: 5, y: 5, w: 90, h: 40 });
    expect(frameOn(txt!, c, "phone")).toEqual({ x: 50, y: 10, w: 45, h: 30 });
    expect(canvasRatio(c, "phone")).toBeCloseTo(0.8);
    expect(hiddenOn(c.elements[2]!, c, "phone")).toBe(true);
    expect(hiddenOn(c.elements[2]!, c, "tablet")).toBe(false);
  });
  it("ignores tweaks for a device the canvas has no layout for", () => {
    const d = { ...c, devices: {} };
    expect(frameOn(c.elements[0]!, d, "phone")).toEqual(c.elements[0]!.frame);
    expect(hiddenOn(c.elements[2]!, d, "phone")).toBe(false);
  });
  it("warns about elements off the canvas in a device layout", () => {
    const off = make({ devices: { phone: { aspect: "4:5" } }, elements: [{ id: "t", kind: "text", text: "<p>Hi</p>", frame: f(10, 10), devices: { phone: { frame: { x: 60, y: 10, w: 50, h: 10 } } } }] });
    const p = analyzeCanvas(off).find((x) => x.code === "canvas-outside");
    expect(p?.device).toBe("phone");
    expect(p?.message).toContain("phone layout");
  });
  it("checks text on pictures in each layout", () => {
    const t = make({ devices: { phone: { aspect: "4:5" } }, elements: [
      { id: "p", kind: "image", image: { src: "/x.jpg", alt: "x" }, frame: { x: 0, y: 0, w: 50, h: 100 }, devices: { phone: { frame: { x: 0, y: 0, w: 100, h: 50 } } } },
      { id: "t", kind: "text", text: "<p>Hi</p>", frame: { x: 60, y: 10, w: 30, h: 10 }, devices: { phone: { frame: { x: 5, y: 10, w: 90, h: 10 } } } },
    ] });
    const p = analyzeCanvas(t).find((x) => x.code === "canvas-text-on-image");
    expect(p?.device).toBe("phone");
    t.elements[0]!.devices = { phone: { hide: true } };
    expect(analyzeCanvas(t).some((x) => x.code === "canvas-text-on-image")).toBe(false);
  });
  it("starts a phone layout as one stacked column in reading order, without decorative lines", () => {
    const auto = stackedPhoneLayout(c);
    expect(auto.frames.arrow).toEqual({ hide: true });
    const pic = auto.frames.pic!.frame!;
    const txt = auto.frames.txt!.frame!;
    expect(pic.x).toBe(5);
    expect(pic.w).toBe(90);
    expect(txt.y).toBeGreaterThan(pic.y + pic.h - 0.1);
    expect(txt.y + txt.h).toBeLessThanOrEqual(100);
    expect(["1:1", "4:5", "3:4", "2:3", "9:16"]).toContain(auto.aspect);
  });
  it("shrinks a long canvas to fit the tallest phone shape", () => {
    const long = make({ elements: Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, kind: "text", text: `<p>${"Words ".repeat(40)}</p>`, frame: f(0, i * 8) })) });
    const auto = stackedPhoneLayout(long);
    expect(auto.aspect).toBe("9:16");
    for (const v of Object.values(auto.frames)) expect(v.frame!.y + v.frame!.h).toBeLessThanOrEqual(100.01);
  });
});

describe("reading order", () => {
  // Visually: title (top), photo (left) and caption (right) in one row, a decorative line, then a button at the bottom.
  const base = {
    elements: [
      { id: "photo", kind: "image", image: { src: "p.jpg", alt: "A harbor" }, frame: f(0, 30) },
      { id: "caption", kind: "text", text: "<p>Caption</p>", frame: f(50, 30) },
      { id: "title", kind: "text", text: "<p>Title</p>", frame: f(0, 0) },
      { id: "rule", kind: "line", frame: f(0, 60) },
      { id: "go", kind: "button", text: "Go", frame: f(0, 80) },
    ],
  };
  const ids = (list: { id: string }[]) => list.map((e) => e.id);

  it("defaults to the visual order (no focusOrder, or an empty one)", () => {
    expect(ids(canvasReadingOrder(make(base)))).toEqual(["title", "photo", "caption", "rule", "go"]);
    expect(ids(canvasReadingOrder(make({ ...base, focusOrder: [] })))).toEqual(["title", "photo", "caption", "rule", "go"]);
    const info = readingOrderInfo(make(base));
    expect(info.custom).toBe(false);
    // The unlabeled line is decorative: not in the list.
    expect(info.items.map((x) => x.element.id)).toEqual(["title", "photo", "caption", "go"]);
    expect(info.matchesVisual).toBe(true);
  });

  it("follows a custom order; decorative elements stay right after their visual predecessor", () => {
    const c = make({ ...base, focusOrder: ["title", "caption", "photo", "go"] });
    expect(ids(canvasReadingOrder(c))).toEqual(["title", "caption", "rule", "photo", "go"]);
    const info = readingOrderInfo(c);
    expect(info.custom).toBe(true);
    expect(info.matchesVisual).toBe(false);
    expect(info.fresh).toEqual([]);
    expect(analyzeCanvas(c).some((p) => p.code === "canvas-reading-order-new")).toBe(false);
  });

  it("puts new (unlisted) elements last, flags them, and ignores stale and repeated ids", () => {
    const c = make({ ...base, focusOrder: ["go", "gone", "title", "go"] });
    // go and title as listed; photo and caption are new (visual order); the line follows the caption.
    expect(ids(canvasReadingOrder(c))).toEqual(["go", "title", "photo", "caption", "rule"]);
    const info = readingOrderInfo(c);
    expect(info.fresh).toEqual(["photo", "caption"]);
    expect(info.stale).toEqual(["gone", "go"]);
    expect(info.items.filter((x) => x.fresh).map((x) => x.element.id)).toEqual(["photo", "caption"]);
    const warn = analyzeCanvas(c).filter((p) => p.code === "canvas-reading-order-new");
    expect(warn.map((p) => p.element)).toEqual(["photo", "caption"]);
    expect(warn.every((p) => p.severity === "warning")).toBe(true);
  });

  it("an order whose ids are all gone falls back to the visual order", () => {
    expect(ids(canvasReadingOrder(make({ ...base, focusOrder: ["x", "y"] })))).toEqual(["title", "photo", "caption", "rule", "go"]);
    expect(cleanFocusOrder(["x", "y"], base.elements)).toBeUndefined();
    expect(cleanFocusOrder(["go", "x", "go", "title"], base.elements)).toEqual(["go", "title"]);
    expect(cleanFocusOrder(undefined, base.elements)).toBeUndefined();
  });

  it("decorative: unlabeled lines and icons, decorative images, empty shapes; never clickable ones", () => {
    const e = (o: object) => make({ elements: [{ id: "x", frame: f(0, 0), ...o }] }).elements[0]!;
    expect(isDecorative(e({ kind: "line" }), false)).toBe(true);
    expect(isDecorative(e({ kind: "line", label: "Leads to" }), false)).toBe(false);
    expect(isDecorative(e({ kind: "icon", icon: "star" }), false)).toBe(true);
    expect(isDecorative(e({ kind: "image", image: { src: "a.jpg", decorative: true } }), false)).toBe(true);
    expect(isDecorative(e({ kind: "image", image: { src: "a.jpg", alt: "A" } }), false)).toBe(false);
    expect(isDecorative(e({ kind: "shape" }), false)).toBe(true);
    expect(isDecorative(e({ kind: "shape", states: { selected: { text: "<p>Shown later</p>" } } }), false)).toBe(false);
    expect(isDecorative(e({ kind: "shape" }), true)).toBe(false);
    expect(isDecorative(e({ kind: "button", text: "" }), false)).toBe(false);
  });

  it("moving an element lists every readable element; a listed element that turns decorative stays put", () => {
    const c = make(base);
    expect(moveInReadingOrder(c, "go", 0)).toEqual(["go", "title", "photo", "caption"]);
    expect(moveInReadingOrder(c, "title", 99)).toEqual(["photo", "caption", "go", "title"]);
    expect(moveInReadingOrder(c, "nope", 0)).toEqual(["title", "photo", "caption", "go"]);
    const moved = make({ ...base, focusOrder: moveInReadingOrder(c, "caption", 1) });
    expect(ids(canvasReadingOrder(moved))).toEqual(["title", "caption", "rule", "photo", "go"]);
    // The caption loses its text: still read where the author put it.
    const emptied = make({ ...moved, elements: moved.elements.map((x) => (x.id === "caption" ? { ...x, text: "" } : x)) });
    expect(readingOrderInfo(emptied).items.map((x) => x.element.id)).toEqual(["title", "caption", "photo", "go"]);
  });

  it("a phone layout starts in the custom reading order", () => {
    const c = make({ ...base, focusOrder: ["go", "title", "caption", "photo"] });
    const y = (id: string) => stackedPhoneLayout(c).frames[id]!.frame!.y;
    expect(y("go")).toBeLessThan(y("title"));
    expect(y("caption")).toBeLessThan(y("photo"));
  });

  it("the schema keeps focusOrder optional (old canvases parse unchanged)", () => {
    expect(make(base).focusOrder).toBeUndefined();
    expect(make({ ...base, focusOrder: ["go"] }).focusOrder).toEqual(["go"]);
  });
});
