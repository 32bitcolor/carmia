import { describe, expect, it } from "vitest";
import { share } from "./structural-share";

const course = () => ({
  title: "C",
  theme: { preset: "meridian", colors: { primary: "#123456" } },
  lessons: [
    { id: "a", title: "A", blocks: [{ id: "a1", content: { body: "<p>x</p>" } }, { id: "a2", content: { items: [1, 2] } }] },
    { id: "b", title: "B", blocks: [{ id: "b1", content: { body: "<p>y</p>" } }] },
  ],
});

describe("share", () => {
  it("returns the previous object when nothing changed", () => {
    const prev = course();
    expect(share(prev, course())).toBe(prev);
  });
  it("keeps every unchanged subtree and replaces only the changed path", () => {
    const prev = course();
    const next = course();
    next.lessons[0]!.blocks[0]!.content.body = "<p>xy</p>";
    const out = share(prev, next);
    expect(out).not.toBe(prev);
    expect(out).toEqual(next);
    expect(out.theme).toBe(prev.theme);
    expect(out.lessons[1]).toBe(prev.lessons[1]);
    expect(out.lessons[0]).not.toBe(prev.lessons[0]);
    expect(out.lessons[0]!.blocks[1]).toBe(prev.lessons[0]!.blocks[1]);
    expect(out.lessons[0]!.blocks[0]).not.toBe(prev.lessons[0]!.blocks[0]);
  });
  it("handles added, removed and reordered items and keys", () => {
    const prev = course();
    const next = course();
    next.lessons.reverse();
    (next as Record<string, unknown>).description = "new";
    delete (next.theme as Record<string, unknown>).colors;
    const out = share(prev, next);
    expect(out).toEqual(next);
    expect(out.theme).not.toBe(prev.theme);
    const shorter = course();
    shorter.lessons.pop();
    expect(share(prev, shorter)).toEqual(shorter);
    expect(share(prev, shorter).lessons[0]).toBe(prev.lessons[0]);
  });
  it("matches items by id, so an insertion or a move keeps the other objects", () => {
    const prev = course();
    const next = course();
    next.lessons[0]!.blocks.unshift({ id: "new", content: { body: "<p>n</p>" } });
    next.lessons.reverse();
    const out = share(prev, next);
    expect(out).toEqual(next);
    expect(out.lessons[0]).toBe(prev.lessons[1]);
    expect(out.lessons[1]!.blocks[1]).toBe(prev.lessons[0]!.blocks[0]);
    expect(out.lessons[1]!.blocks[2]).toBe(prev.lessons[0]!.blocks[1]);
  });
  it("treats type changes as changes", () => {
    expect(share({ a: [1] } as unknown, { a: { 0: 1 } } as unknown)).toEqual({ a: { 0: 1 } });
    expect(share({ a: null } as unknown, { a: {} } as unknown)).toEqual({ a: {} });
  });
});
