import { BLOCK_CATALOG, BLOCK_SCHEMAS, starterBlock, type BlockType } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import { BLOCK_ABOUT } from "../block-about";
import { THUMBS } from "./thumbs";
import { PANEL_META } from "./meta";

// Every purpose-built panel edits every field its block has (and only those), and names every layout.
describe("block panels", () => {
  it("every block has its own panel", () => {
    expect(Object.keys(BLOCK_SCHEMAS).filter((t) => !PANEL_META[t as BlockType])).toEqual([]);
  });
  for (const [type, meta] of Object.entries(PANEL_META) as [BlockType, NonNullable<(typeof PANEL_META)[BlockType]>][]) {
    it(`${type}: covers every content field`, () => {
      const fields = Object.keys(BLOCK_SCHEMAS[type].shape.content.shape).sort();
      expect([...meta.covers].sort()).toEqual(fields);
    });
    it(`${type}: names every layout`, () => {
      const variants = Object.keys(BLOCK_CATALOG[type].variants);
      if (variants.length < 2) return;
      expect(meta.layouts?.map((l) => l.id).sort()).toEqual([...variants].sort());
      for (const l of meta.layouts ?? []) {
        expect(l.label && l.hint, `${type}:${l.id}`).toBeTruthy();
        expect(THUMBS[`${type}:${l.id}`], `picture for ${type}:${l.id}`).toBeTruthy();
      }
    });
  }

  it("draws and describes every block in the library, as it's inserted", () => {
    for (const type of Object.keys(BLOCK_CATALOG) as BlockType[]) {
      const variant = starterBlock(type).variant ?? "default";
      expect(THUMBS[`${type}:${variant}`] ?? THUMBS[`${type}:default`], `picture for ${type}:${variant}`).toBeTruthy();
      expect(BLOCK_ABOUT[type].length, type).toBeLessThan(80);
    }
  });
});
