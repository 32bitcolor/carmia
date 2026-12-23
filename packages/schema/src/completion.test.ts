import { describe, expect, it } from "vitest";
import { completable, gateBlocks } from "./completion.ts";
import { Block, starterBlock, type BlockType } from "./index.ts";

const b = (type: BlockType, id: string, content: object = {}, variant?: string) => Block.parse({ ...starterBlock(type), id, ...(variant && { variant }), content: { ...(starterBlock(type).content as object), ...content } });

describe("what a Continue can wait for", () => {
  it("is what learners can finish, and never something that would lock the lesson for good", () => {
    expect(completable(b("accordion", "a"))).toBe(true);
    expect(completable(b("survey", "s"))).toBe(true);
    expect(completable(b("text", "t"))).toBe(false);
    expect(completable(b("video", "v", { source: "file", src: "/v.mp4" }))).toBe(true);
    expect(completable(b("video", "v", { source: "file", src: "" }))).toBe(false);
    expect(completable(b("video", "v", { source: "embed", src: "https://youtu.be/x" }))).toBe(false);
    expect(completable(b("labeled-graphic", "l", { markers: [] }))).toBe(false);
    expect(completable(b("process", "p", {}, "slides"))).toBe(true);
    expect(completable(b("process", "p", {}, "steps"))).toBe(false);
    expect(completable(b("code-block", "c", { html: "<p>Hi</p>", js: "" }))).toBe(false);
    expect(completable(b("code-block", "c", { js: "parent.postMessage({ type: 'complete' }, '*')" }))).toBe(true);
    expect(completable(b("knowledge-check", "k", { bankId: "gone" }), [])).toBe(false);
    expect(completable(b("knowledge-check", "k", { bankId: "empty" }), [{ id: "empty", questions: [] }])).toBe(false);
  });
  it("waits for the block above, every one above, or nothing", () => {
    const blocks = (content: object) => [b("accordion", "a"), b("text", "t"), b("continue", "g0"), b("knowledge-check", "k"), b("continue", "g", content)];
    const ids = (content: object) => gateBlocks(blocks(content), 4).map((x) => x.id);
    expect(ids({})).toEqual([]);
    expect(ids({ requireCompletion: true })).toEqual(["k"]);
    expect(ids({ requireCorrect: true })).toEqual(["k"]);
    expect(ids({ requireAll: true })).toEqual(["a", "k"]);
    expect(gateBlocks(blocks({ requireAll: true }), 3)).toEqual([]);
  });
});
