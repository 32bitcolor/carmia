import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/synthetic-rise.json";
import { cleanHtml, convertRise, extractRiseData, type RiseData } from "./rise.ts";

const b64 = Buffer.from(JSON.stringify(fixture)).toString("base64");

describe("extractRiseData", () => {
  it("reads the deserialize() form", () => {
    const html = `<script>window.__fetchCourse = function(){ return deserialize("${b64}"); }</script>`;
    expect(extractRiseData(html).course.id).toBe("rise-synthetic");
  });
  it("reads the window.courseData form", () => {
    expect(extractRiseData(`window.courseData = "${b64}";`).course.title).toBe("Synthetic Rise Course");
  });
  it("explains when nothing is found", () => {
    expect(() => extractRiseData("<html></html>")).toThrow(/No Rise course data/);
  });
});

describe("convertRise", () => {
  const { course, report } = convertRise(fixture as RiseData);
  const parsed = Course.parse(course);
  const blocks = parsed.lessons[0]!.blocks;

  it("produces a valid CourseForge document", () => {
    expect(parsed.lessons).toHaveLength(1);
    expect(parsed.theme.brand.primary).toBe("#ff631e");
    expect(parsed.navigation.restricted).toBe(true);
  });
  it("maps supported blocks and variants", () => {
    expect(blocks.map((b) => `${b.type}:${b.variant}`)).toEqual([
      "text:heading-paragraph",
      "statement:band",
      "list:numbered",
      "image:full",
      "tabs:underline",
      "continue:button",
      "knowledge-check:default",
    ]);
    expect(blocks[1]!.style.surface).toBe("brand");
  });
  it("uses the crushed asset path", () => {
    const img = blocks.find((b) => b.type === "image");
    expect(img?.type === "image" && img.content.image.src).toBe("assets/img.jpg");
  });
  it("reports what it skipped", () => {
    expect(report.converted).toBe(7);
    expect(report.skipped.map((s) => s.kind).sort()).toEqual(["knowledgeCheck / matching", "multimedia / embed"]);
    expect(parsed.lessons[0]!.section).toBe("Section");
  });
  it("strips Rise editor wrappers", () => {
    expect(cleanHtml('<div data-editor-id="a"><p><span style="x">Hi</span></p></div>')).toBe("<p>Hi</p>");
  });
});

import rise2024 from "./fixtures/synthetic-rise-2024.json";
import { importFile } from "./index.ts";
import { strToU8, zipSync } from "fflate";

describe("Rise 2024+ exports (scormcontent/runtime-data.js)", async () => {
  const b64 = Buffer.from(JSON.stringify(rise2024)).toString("base64");
  const zip = zipSync({
    "tincan.xml": strToU8("<tincan/>"),
    "scormdriver/indexAPI.html": strToU8("<html><body>driver</body></html>"),
    "scormcontent/index.html": strToU8('<!doctype html><script src="runtime-data.js"></script>'),
    "scormcontent/runtime-data.js": strToU8(`__jsonp("runtime-data.js","${b64}")`),
    "scormcontent/assets/Hero Shot.png": new Uint8Array([1]),
    "scormcontent/assets/Screen.png": new Uint8Array([2]),
    "scormcontent/assets/cover.png": new Uint8Array([3]),
  });
  const r = await importFile("rise-xapi.zip", zip);
  const parsed = Course.parse(r.course);
  const [lesson, quiz] = parsed.lessons;
  const b = lesson!.blocks as { type: string; variant: string; style: { surface: string }; content: Record<string, any> }[];

  it("finds the course in runtime-data.js, with titles, theme and cover", () => {
    expect(extractRiseData(`__jsonp("runtime-data.js","${b64}")`).course.id).toBe("rise-2024");
    expect(parsed.title).toBe("Synthetic 2024 Course");
    expect(parsed.theme.brand.primary).toBe("#0b5fff");
    expect(parsed.cover.layout).toBe("full-bleed");
    expect(parsed.cover.image?.src).toBe("media:rise-cover.png");
    expect(parsed.lessons.map((l) => l.title)).toEqual(["1.1: Getting started", "1.2: Pop Quiz"]);
    expect(r.report.skipped).toEqual([]);
    expect(parsed.lessons.map((l) => l.section)).toEqual(["Part one", undefined]);
  });
  it("maps the blocks", () => {
    expect(b.map((x) => `${x.type}:${x.variant}`)).toEqual(["image:image-text", "text:heading", "note:info", "table:default", "embed:default", "video:default", "embed:default", "button:single", "labeled-graphic:numbered", "divider:spacer", "gallery:grid-2", "list:bulleted"]);
  });
  it("turns large-type first lines into headings and cleans rich text", () => {
    expect(b[0]!.content).toMatchObject({ heading: "Big title", body: "<p>Intro body.</p>", imageSide: "right", image: { src: "media:rise-Hero_Shot.png", width: 760 } });
    expect(b[0]!.style.surface).toBe("subtle");
    expect(b[1]!.content.heading).toBe("A subheading");
    expect(b[2]!.style.surface).toBe("inverse");
    expect(b[11]!.content.items[0].text).toBe("<strong>Duration:</strong> 45m");
  });
  it("tables, embeds (Embedly unwrapped), buttons and labeled graphics", () => {
    expect(b[3]!.content.rows.map((row: { cells: string[] }) => row.cells)).toEqual([["Status", "Meaning"], ["<strong>Failed</strong>", "Retry it."]]);
    expect(b[3]!.content.header).toBe(true);
    expect(b[4]!.content).toMatchObject({ url: "https://fast.wistia.net/embed/iframe/abc123", title: "Video (Wistia)" });
    expect(b[5]!.content).toMatchObject({ source: "embed", src: "https://www.youtube.com/embed/dQw4w9WgXcQ" });
    expect(b[6]!.content).toMatchObject({ url: "https://capture.navattic.com/demo1", title: "Interactive demo" });
    expect(b[7]!.content).toMatchObject({ heading: "Use the App Catalog", body: "<p>Read the article.</p>", items: [{ label: "Help Center", action: { kind: "url", url: "https://example.com/help" } }] });
    expect(b[8]!.content.markers.map((m: { x: number; y: number }) => [m.x, m.y])).toEqual([[0.195, 0.4], [0.6, 0.7525]]);
    expect(b[8]!.content.image.src).toBe("media:rise-Screen.png");
  });
  it("quiz lessons keep their settings; Rise's question-level answers win over stale per-answer flags", () => {
    expect(quiz!.type).toBe("quiz");
    expect(quiz!.quiz).toMatchObject({ passingScore: 80, attempts: 0, requirePass: true, shuffleQuestions: true });
    const qs = quiz!.quiz!.questions;
    expect(qs.map((q) => q.kind)).toEqual(["single", "multiple", "fill-in", "matching"]);
    expect(qs[0]!.choices.map((c) => c.correct)).toEqual([true, false, false]);
    expect(qs[1]!.choices.map((c) => c.correct)).toEqual([true, true, false]);
    expect(qs[2]!.answers).toEqual(["private", "Private"]);
    expect(qs[3]!.pairs.map((p) => [p.prompt, p.match])).toEqual([["Windows", "Chocolatey"], ["Android", "Managed Play"]]);
  });
  it("brings the pictures, and refuses LMS packages from other tools instead of importing a blank course", async () => {
    expect([...r.media.keys()].sort()).toEqual(["rise-Hero_Shot.png", "rise-Screen.png", "rise-cover.png"]);
    const other = zipSync({ "imsmanifest.xml": strToU8("<manifest/>"), "index.html": strToU8("<html><body>Storyline</body></html>") });
    await expect(importFile("storyline.zip", other)).rejects.toThrow(/not one CourseForge can read/);
  });
});
