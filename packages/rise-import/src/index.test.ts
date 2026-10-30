import { Course } from "@courseforge/schema";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/synthetic-rise.json";
import { cleanHtml, convertRise, extractRiseData, type RiseData } from "./index.ts";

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
      "image:hero",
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
    expect(report.skipped.map((s) => s.kind).sort()).toEqual(["knowledgeCheck / matching", "lesson: section", "multimedia / embed"]);
  });
  it("strips Rise editor wrappers", () => {
    expect(cleanHtml('<div data-editor-id="a"><p><span style="x">Hi</span></p></div>')).toBe("<p>Hi</p>");
  });
});
