import { describe, expect, it } from "vitest";
import { CanvasBlock } from "./blocks.ts";
import { analyzeCanvas, canvasRatio, frameOn, hiddenOn, stackedPhoneLayout, canvasText, clickElement, completionRule, initialCanvasState, interactiveIds, readingOrder, runTriggers } from "./canvas.ts";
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
