import { Block, BLOCK_SCHEMAS, Question } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import { fitPatch, patched, unknownPaths, without } from "./given";
import { compactSchema, plainSchema } from "./schema-text";

const block = { id: "b", type: "accordion", variant: "single", style: { surface: "subtle" }, content: { items: [{ id: "a", title: "A", body: "<p>a</p>" }] } };

describe("fields the course format doesn't have", () => {
  it("are found wherever they are, and left out of what's written", () => {
    const patch = { content: { items: [{ id: "a", titel: "Typo", title: "A2", body: "<p>x</p>" }], headng: "H" }, style: { surfaces: "brand", surface: "brand" } };
    const fit = fitPatch(Block, { ...block, variant: undefined }, patch);
    expect(fit.ignored.sort()).toEqual(["content.headng", "content.items.0.titel", "style.surfaces"]);
    expect(fit.patch).toEqual({ content: { items: [{ id: "a", title: "A2", body: "<p>x</p>" }] }, style: { surface: "brand" } });
  });

  it("a patch that doesn't fit is passed on whole, so writing it says why", () => {
    const patch = { content: { items: "none" } };
    expect(fitPatch(Block, { ...block, variant: undefined }, patch)).toEqual({ patch, ignored: [] });
  });

  it("removing a field, and lists of plain values, are no typos", () => {
    expect(unknownPaths({ gone: null, tags: ["x"], a: { b: 1 } }, { tags: ["x"], a: { b: 1 } })).toEqual([]);
    expect(patched({ a: { b: 1, c: 2 }, l: [1] }, { a: { b: null }, l: [2] })).toEqual({ a: { c: 2 }, l: [2] });
    expect(without({ a: [{ b: 1, c: 2 }] }, ["a.0.c"])).toEqual({ a: [{ b: 1 }] });
  });
});

describe("schemas as assistants read them", () => {
  it("explain rich text once, share shapes that repeat, and don't ask for ids", () => {
    const s = compactSchema({ content_schema: BLOCK_SCHEMAS.scenario.shape.content });
    const text = JSON.stringify(s);
    expect(text.match(/Restricted HTML/g)).toHaveLength(1);
    expect(text).toContain("data-open"); // where a link opens
    expect(Object.keys(s.shapes!)).toContain("Picture");
    for (const [, name] of text.matchAll(/#\/shapes\/(\w+)/g)) expect(s.shapes).toHaveProperty(name!);
    expect(text).not.toMatch(/"required":\[[^\]]*"id"/);
    expect(text).not.toMatch(/x-cf|\$schema|9007199254740991/);
  });

  it("keep every field and choice", () => {
    const names = (v: unknown, out = new Set<string>()): Set<string> => {
      if (Array.isArray(v)) v.forEach((x) => names(x, out));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (k === "properties" && Object.keys(x as object).forEach((p) => out.add(p)), names(x, out));
      return out;
    };
    const compact = names(compactSchema({ q: Question }));
    for (const f of Object.keys(Question.shape)) expect(compact).toContain(f);
  });

  it("a tool's inputs lose only what says nothing", () => {
    const given = { $schema: "x", type: "object", properties: { n: { type: "integer", minimum: 0, maximum: Number.MAX_SAFE_INTEGER }, m: { type: "integer", maximum: 5 }, r: { type: "object", propertyNames: { type: "string" }, additionalProperties: {} }, closed: { type: "object", additionalProperties: false } } };
    expect(plainSchema(given)).toEqual({ type: "object", properties: { n: { type: "integer", minimum: 0 }, m: { type: "integer", maximum: 5 }, r: { type: "object" }, closed: { type: "object", additionalProperties: false } } });
  });
});
