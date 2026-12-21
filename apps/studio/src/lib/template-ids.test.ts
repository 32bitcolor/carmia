import { describe, expect, it } from "vitest";
import { instantiate } from "./template-ids";

describe("template instantiation", () => {
  it("gives every block and item a fresh id and keeps internal references", () => {
    const src = [
      { id: "b1", type: "scenario", content: { start: "s1", scenes: [{ id: "s1", text: "<p>Hi</p>", choices: [{ id: "c1", text: "Go", next: "s2" }] }, { id: "s2", text: "<p>End</p>", choices: [] }] } },
      { id: "b2", type: "sorting", content: { categories: [{ id: "k1", title: "A" }], items: [{ id: "i1", text: "x", categoryId: "k1" }] } },
    ];
    type Any = { id: string; content: { start: string; scenes: { id: string; choices: { next: string }[] }[]; categories: { id: string }[]; items: { categoryId: string }[] } };
    const [a, b] = instantiate(src) as unknown as [Any, Any];
    expect(a.id).not.toBe("b1");
    expect(a.content.scenes[0]!.id).not.toBe("s1");
    expect(a.content.start).toBe(a.content.scenes[0]!.id);
    expect(a.content.scenes[0]!.choices[0]!.next).toBe(a.content.scenes[1]!.id);
    expect(b.content.items[0]!.categoryId).toBe(b.content.categories[0]!.id);
    // Twice gives different ids (templates can be inserted repeatedly).
    expect((instantiate(src)[0] as { id: string }).id).not.toBe(a.id);
  });
});

describe("template sources", () => {
  it("never yields duplicate block ids when sources are distinct", () => {
    const out = instantiate([{ id: "t1", type: "text", content: {} }, { id: "t2", type: "text", content: {} }]) as { id: string }[];
    expect(new Set(out.map((x) => x.id)).size).toBe(2);
  });
});

describe("canvas reading order", () => {
  it("the focusOrder list follows its elements' fresh ids (other string lists don't change)", () => {
    const src = [{ id: "c", type: "canvas", content: { elements: [{ id: "e1" }, { id: "e2" }], focusOrder: ["e2", "e1"], tags: ["e1"] } }];
    const [c] = instantiate(src) as unknown as [{ content: { elements: { id: string }[]; focusOrder: string[]; tags: string[] } }];
    const [e1, e2] = c.content.elements.map((e) => e.id);
    expect(e1).not.toBe("e1");
    expect(c.content.focusOrder).toEqual([e2, e1]);
    expect(c.content.tags).toEqual(["e1"]);
  });
});
