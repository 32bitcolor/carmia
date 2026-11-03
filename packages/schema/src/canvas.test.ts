import { describe, expect, it } from "vitest";
import { CanvasBlock } from "./blocks.ts";
import { analyzeCanvas, canvasText, clickElement, completionRule, initialCanvasState, interactiveIds, readingOrder, runTriggers } from "./canvas.ts";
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
