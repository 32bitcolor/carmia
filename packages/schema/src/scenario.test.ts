import { describe, expect, it } from "vitest";
import { ScenarioBlock } from "./blocks.ts";
import { analyzeScenario, applyEffects, initialValues, interpolate, isDecision, isEnding, routeFrom } from "./scenario.ts";

const make = (content: unknown) => ScenarioBlock.parse({ id: "b", type: "scenario", content }).content;

describe("scenario logic", () => {
  const c = make({
    variables: [{ id: "t", name: "Trust", initial: 1 }],
    scenes: [
      { id: "a", text: "<p>Hi</p>", choices: [{ id: "x", text: "Listen", next: "d", effects: [{ id: "e", variableId: "t", value: 2 }] }, { id: "y", text: "Interrupt", next: "d", effects: [{ id: "f", variableId: "t", op: "set", value: 0 }] }] },
      { id: "d", text: "", routes: [{ id: "r", variableId: "t", op: "gte", value: 3, next: "good" }], next: "bad" },
      { id: "good", text: "<p>Trust is {{trust}}</p>", ending: "good" },
      { id: "bad", text: "<p>Oops</p>", ending: "bad" },
      { id: "lost", text: "<p>Nobody comes here</p>", choices: [{ id: "z", text: "Loop", next: "lost" }] },
    ],
  });
  it("effects add or set; decisions route with a fallback", () => {
    const v = initialValues(c);
    expect(v).toEqual({ t: 1 });
    expect(applyEffects(v, c.scenes[0]!.choices[0]!.effects)).toEqual({ t: 3 });
    expect(applyEffects(v, c.scenes[0]!.choices[1]!.effects)).toEqual({ t: 0 });
    expect(isDecision(c.scenes[1]!)).toBe(true);
    expect(isEnding(c.scenes[2]!)).toBe(true);
    expect(routeFrom(c.scenes[1]!, { t: 3 })).toBe("good");
    expect(routeFrom(c.scenes[1]!, { t: 2 })).toBe("bad");
  });
  it("interpolates variables by name", () => {
    expect(interpolate(c.scenes[2]!.text, c.variables, { t: 4 })).toBe("<p>Trust is 4</p>");
    expect(interpolate("<p>{{Unknown}}</p>", c.variables, {})).toBe("<p>{{Unknown}}</p>");
  });
  it("finds unreachable scenes and loops with no way out", () => {
    const p = analyzeScenario(c);
    expect(p.unreachable).toEqual(["lost"]);
    expect(p.trapped).toEqual([]);
    const loop = make({ scenes: [{ id: "a", text: "<p>.</p>", choices: [{ id: "x", text: "Again", next: "a" }] }, { id: "e", text: "<p>End</p>" }] });
    expect(analyzeScenario(loop).trapped).toEqual(["a"]);
    const noFallback = make({ variables: [{ id: "t", name: "T" }], scenes: [{ id: "a", text: "", routes: [{ id: "r", variableId: "q", value: 1, next: "e" }] }, { id: "e", text: "<p>End</p>" }] });
    const p2 = analyzeScenario(noFallback);
    expect(p2.noFallback).toEqual(["a"]);
    expect(p2.unknownVariables).toHaveLength(1);
  });
});
