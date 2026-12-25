import { createDocState } from "@carmia/collab";
import { beforeEach, describe, expect, it, vi } from "vitest";

const rows: { id: string; title: string; updatedAt: Date; yjsState: Uint8Array }[] = [];
vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ prisma: { course: { findMany: async () => rows } } }));
const { findImageUsage, imageUsageIndex } = await import("./image-usage");

const image = (src: string) => createDocState({ id: "c", title: "Safety", lessons: [{ id: "l", title: "One", blocks: [{ id: "b", type: "image", content: { image: { src, alt: "" } } }] }] } as never);
const course = (id: string, yjsState: Uint8Array) => ({ id, title: id, updatedAt: new Date(1), yjsState });

describe("image usage with a damaged course", () => {
  beforeEach(() => void rows.splice(0, 99, course("good", image("/assets/abc1.png")), course("cut", image("/assets/def2.png").slice(0, -9)), course("empty", new Uint8Array())));

  it("still finds the others' images, and counts those the damaged one names as used", async () => {
    const uses = await findImageUsage(["/assets/abc1.png", "/assets/def2.png", "/assets/none.png"]);
    expect(uses.get("/assets/abc1.png")).toMatchObject([{ courseId: "good", lessonId: "l", blockId: "b" }]);
    expect(uses.get("/assets/def2.png")).toEqual([{ courseId: "cut", courseTitle: "cut", path: [] }]);
    expect(uses.get("/assets/none.png")).toEqual([]);
  });

  it("the library's index does too", async () => {
    const index = await imageUsageIndex();
    expect([...index.keys()].sort()).toEqual(["/assets/abc1.png", "/assets/def2.png"]);
    expect([...index.get("/assets/def2.png")!]).toEqual(["cut"]);
  });
});
