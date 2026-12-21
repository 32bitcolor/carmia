import { Course, extractText } from "@carmia/schema";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ prisma: {} }));
vi.mock("./live-docs", () => ({ readLiveCourse: vi.fn() }));
const { buildEdition, parseLanguages, resolveSelection } = await import("./multilang");

const source = Course.parse({
  id: "src",
  title: "Safety basics",
  locale: "en",
  lessons: [
    { id: "l1", title: "Hazards", blocks: [{ id: "b1", type: "text", content: { html: "<p>Look around.</p>" } }] },
    { id: "l2", title: "Reporting", blocks: [] },
  ],
});

describe("choosing languages to publish", () => {
  it("parses all, lists and nothing", () => {
    expect(parseLanguages(undefined)).toBeUndefined();
    expect(parseLanguages("all")).toBe("all");
    expect(parseLanguages("fr, de,fr")).toEqual(["fr", "de"]);
    expect(parseLanguages(["ALL"])).toBe("all");
    expect(parseLanguages("")).toEqual([]);
  });
  it("matches tags loosely, skips the original, and names what's missing", () => {
    const t = [
      { id: "a", locale: "fr-CA" },
      { id: "b", locale: "de" },
    ];
    expect(resolveSelection(t, "all", "en")).toEqual(t);
    expect(resolveSelection(t, ["FR-ca", "en"], "en")).toEqual([t[0]]);
    expect(resolveSelection(t, ["fr"], "en")).toEqual([t[0]]);
    expect(resolveSelection(t, [], "en")).toEqual([]);
    expect(() => resolveSelection(t, ["ja"], "en")).toThrow("no ja translation. Its translations: fr-CA, de");
    expect(() => resolveSelection([], ["ja"], "en")).toThrow("no translations yet");
  });
});

describe("a language edition", () => {
  it("has the original's structure and id, with the translation's text", () => {
    // The translation is behind: it lacks lesson 2 and has its own lesson 1 title.
    const copy = Course.parse({ ...source, id: "copy", locale: "fr", title: "Les bases de la sécurité", lessons: [{ ...source.lessons[0]!, title: "Dangers" }] });
    const e = buildEdition(source, copy, "fr");
    expect(e.course.id).toBe("src");
    expect(e.course.locale).toBe("fr");
    expect(e.course.lessons.map((l) => l.id)).toEqual(["l1", "l2"]);
    expect(e.course.lessons.map((l) => l.title)).toEqual(["Dangers", "Reporting"]);
    expect(e.course.title).toBe("Les bases de la sécurité");
    expect(e.translated).toBe(2);
    expect(e.total).toBe(extractText(source).length);
    expect(Course.safeParse(e.course).success).toBe(true);
  });
});
