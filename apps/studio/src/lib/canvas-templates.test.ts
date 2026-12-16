import { analyzeCanvas, Block } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { CANVAS_CATEGORIES, CANVAS_TEMPLATES } from "./canvas-templates";
import { instantiate } from "./template-ids";

describe("built-in canvas layouts", () => {
  it("cover all thirteen gallery categories (one per Rise template kind), over eighty in all, with unique ids", () => {
    expect(CANVAS_TEMPLATES.length).toBeGreaterThanOrEqual(80);
    expect(new Set(CANVAS_TEMPLATES.map((t) => t.id)).size).toBe(CANVAS_TEMPLATES.length);
    expect(CANVAS_CATEGORIES.length).toBe(13);
    for (const c of CANVAS_CATEGORIES) expect(CANVAS_TEMPLATES.filter((t) => t.category === c).length).toBeGreaterThanOrEqual(2);
  });
  for (const t of CANVAS_TEMPLATES)
    it(`${t.name} is a valid canvas with no errors, and keeps its trigger references when inserted`, () => {
      const [raw] = instantiate(t.blocks());
      const b = Block.parse(raw);
      if (b.type !== "canvas") throw new Error("not a canvas");
      // Built-in layouts are examples: no errors and no warnings either.
      expect(analyzeCanvas(b.content)).toEqual([]);
      const ids = new Set(b.content.elements.map((e) => e.id));
      expect(ids.has("b") || ids.has("h")).toBe(false); // fresh ids
      for (const tr of b.content.triggers) {
        if (tr.element) expect(ids.has(tr.element)).toBe(true);
        for (const a of tr.actions) if (a.target) expect(ids.has(a.target)).toBe(true);
      }
    });
});
