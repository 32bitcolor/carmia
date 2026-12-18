import { describe, expect, it } from "vitest";
import { BlockDefaults, restyleToDefaults, withBlockDefaults } from "./block-defaults.ts";
import { Course } from "./course.ts";
import { FormatPreset, mergeSettings } from "./presets.ts";

describe("format presets", () => {
  it("keep only what was set (no schema defaults sneak in)", () => {
    expect(FormatPreset.parse({ navigation: { type: "topbar" }, cover: { layout: "minimal" } })).toEqual({ navigation: { type: "topbar" }, cover: { layout: "minimal" } });
    expect(FormatPreset.parse({ theme: { mode: "dark", textSize: "compact" } })).toEqual({ theme: { mode: "dark", textSize: "compact" } });
  });
  it("reject unknown fields and bad values", () => {
    expect(FormatPreset.safeParse({ lessons: [] }).success).toBe(false);
    expect(FormatPreset.safeParse({ navigation: { type: "sideways" } }).success).toBe(false);
    expect(FormatPreset.safeParse({ theme: { brand: { primary: "#000000" } } }).success).toBe(false);
  });
  it("merge: the top layer wins, objects merge, media and arrays are replaced whole", () => {
    const base = { cover: { layout: "split", image: { src: "/a.jpg", alt: "a", focal: { x: 0.5, y: 0.5 } } }, navigation: { type: "sidebar", search: true } };
    const over = { cover: { image: { src: "/b.jpg", alt: "b" } }, navigation: { type: "topbar" } };
    expect(mergeSettings(base, over)).toEqual({ cover: { layout: "split", image: { src: "/b.jpg", alt: "b" } }, navigation: { type: "topbar", search: true } });
    expect(mergeSettings(base, undefined)).toBe(base);
  });
  it("a merged course still validates", () => {
    const course = mergeSettings({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [] }] }, FormatPreset.parse({ navigation: { type: "overlay" }, animateBlocks: false, blockDefaults: { quote: { variant: "centered" } } }));
    const parsed = Course.parse(course);
    expect(parsed.navigation.type).toBe("overlay");
    expect(parsed.navigation.search).toBe(true);
    expect(parsed.animateBlocks).toBe(false);
    expect(parsed.blockDefaults).toEqual({ quote: { variant: "centered" } });
  });
});

describe("block defaults", () => {
  const defaults = BlockDefaults.parse({ text: { variant: "paragraph", surface: "subtle", paddingTop: "L" } });
  it("validate block types and variants", () => {
    expect(BlockDefaults.safeParse({ nope: {} }).success).toBe(false);
    expect(BlockDefaults.safeParse({ text: { variant: "sideways" } }).success).toBe(false);
    expect(BlockDefaults.safeParse({ text: { color: "#fff" } }).success).toBe(false);
  });
  it("a starter block takes the default variant; a block's own style wins", () => {
    expect(withBlockDefaults({ type: "text", variant: "heading-paragraph", style: { paddingTop: "S" } }, defaults, "replace")).toEqual({ type: "text", variant: "paragraph", style: { surface: "subtle", paddingTop: "S" } });
  });
  it("fill: an explicit variant is kept", () => {
    expect(withBlockDefaults({ type: "text", variant: "heading" }, defaults, "fill").variant).toBe("heading");
    expect(withBlockDefaults({ type: "text" } as { type: string; variant?: string }, defaults, "fill").variant).toBe("paragraph");
    expect(withBlockDefaults({ type: "quote", variant: "classic" }, defaults, "fill")).toEqual({ type: "quote", variant: "classic" });
  });
  it("restyle: existing blocks take the defaults over their own", () => {
    expect(restyleToDefaults({ type: "text", variant: "heading", style: { surface: "page", paddingTop: "S", width: "wide" } }, defaults)).toEqual({ type: "text", variant: "paragraph", style: { surface: "subtle", paddingTop: "L", width: "wide" } });
  });
});
