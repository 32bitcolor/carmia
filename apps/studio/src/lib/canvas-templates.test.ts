import { analyzeCanvas, Block } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { CANVAS_TEMPLATES } from "./canvas-templates";
import { instantiate } from "./template-ids";

describe("built-in canvas layouts", () => {
  for (const t of CANVAS_TEMPLATES)
    it(`${t.name} is a valid canvas with no errors, and keeps its trigger references when inserted`, () => {
      const [raw] = instantiate(t.blocks());
      const b = Block.parse(raw);
      if (b.type !== "canvas") throw new Error("not a canvas");
      expect(analyzeCanvas(b.content).filter((p) => p.severity === "error")).toEqual([]);
      const ids = new Set(b.content.elements.map((e) => e.id));
      expect(ids.has("b") || ids.has("h")).toBe(false); // fresh ids
      for (const tr of b.content.triggers) {
        if (tr.element) expect(ids.has(tr.element)).toBe(true);
        for (const a of tr.actions) if (a.target) expect(ids.has(a.target)).toBe(true);
      }
    });
});
