import { Block } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import { LESSON_TEMPLATES } from "./lesson-templates";
import { instantiate } from "./template-ids";

describe("built-in lesson templates", () => {
  for (const t of LESSON_TEMPLATES)
    it(`${t.name}: every block is valid, with fresh unique ids`, () => {
      const blocks = instantiate(t.blocks()).map((x) => Block.parse(x));
      expect(blocks.length).toBeGreaterThan(1);
      expect(new Set(blocks.map((x) => x.id)).size).toBe(blocks.length);
    });
});
