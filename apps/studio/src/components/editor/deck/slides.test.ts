import { Course, type CourseInput } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../../../../examples/golden/the-art-of-feedback.json";
import { deckFirstSlide } from "../workspace/derive";
import { deckNumbers, slideName } from "./slides";

const deck = (patch: (c: CourseInput) => void = () => {}) => {
  const c = structuredClone(golden) as CourseInput;
  c.format = "deck";
  patch(c);
  return Course.parse(c);
};

describe("deck slide numbers", () => {
  it("numbers each section's first slide as the stacked view's labels do", () => {
    const c = deck((x) => {
      const first = x.lessons[0]!.blocks![0]!;
      first.style = { ...(first.style ?? {}), joinNext: true };
      x.lessons.push({ id: "empty", title: "Empty section", blocks: [] } as never);
    });
    const { first } = deckNumbers(c);
    for (const l of c.lessons) if (l.type !== "quiz") expect(first.get(l.id)).toBe(deckFirstSlide(c, l));
  });

  it("counts the title slide, one slide per block or joined group, and one per quiz or empty section", () => {
    const c = deck();
    const blocks = c.lessons.reduce((n, l) => n + (l.type === "quiz" ? 1 : Math.max(1, l.blocks.filter((b) => b.type !== "continue").length)), 0);
    expect(deckNumbers(c).total).toBe(1 + blocks);
    const noCover = deck((x) => void (x.cover = { ...(x.cover ?? {}), enabled: false } as never));
    expect(deckNumbers(noCover).total).toBe(blocks);
  });

  it("names a slide by its first heading or text", () => {
    const c = deck();
    const named = c.lessons[0]!.blocks.map((b) => slideName([b]));
    expect(named.some((n) => n.length > 0)).toBe(true);
    expect(slideName([])).toBe("");
    expect(named.every((n) => n.length <= 60 && !/[<>]/.test(n))).toBe(true);
  });
});
