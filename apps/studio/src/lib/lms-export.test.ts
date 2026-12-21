import { Course } from "@carmia/schema";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./export", () => ({ webFiles: vi.fn() }));
const { buildManifest } = await import("./lms-export");

const course = (scormEdition?: "2nd" | "3rd" | "4th") =>
  Course.parse({ id: "c1", title: "Edition test", lessons: [{ id: "l1", title: "One" }], ...(scormEdition && { tracking: { scormEdition } }) });

describe("SCORM 2004 editions", () => {
  it("declares 4th edition by default", () => {
    expect(buildManifest(course(), "scorm2004", {}).xml).toContain("<schemaversion>2004 4th Edition</schemaversion>");
  });
  it.each([
    ["3rd", "2004 3rd Edition"],
    ["2nd", "CAM 1.3"],
  ] as const)("declares the %s edition when chosen", (edition, version) => {
    const xml = buildManifest(course(edition), "scorm2004", {}).xml;
    expect(xml).toContain(`<schemaversion>${version}</schemaversion>`);
    expect(xml).toContain('xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_v1p3"');
  });
  it("leaves SCORM 1.2 alone", () => {
    expect(buildManifest(course("2nd"), "scorm12", {}).xml).toContain("<schemaversion>1.2</schemaversion>");
  });
});

describe("multi-language packages", () => {
  const fr = { locale: "fr", course: { ...course(), title: "Test des éditions", locale: "fr" } as Course };
  it("cmi5 names the course in every language, as one course and one AU", () => {
    const xml = buildManifest(course(), "cmi5", {}, [fr]).xml;
    expect(xml).toContain('<title><langstring lang="en">Edition test</langstring><langstring lang="fr">Test des éditions</langstring></title>');
    expect(xml.match(/<au /g)).toHaveLength(1);
  });
  it("xAPI adds a name per language to the one activity", () => {
    const xml = buildManifest(course(), "xapi", {}, [fr]).xml;
    expect(xml).toContain('<name lang="fr">Test des éditions</name>');
    expect(xml.match(/<activity /g)).toHaveLength(1);
  });

  it("labels the original in its own language, not always English (cmi5)", () => {
    const de = { ...course(), title: "Sicherheit", description: "<p>Grundlagen</p>", locale: "de-DE" } as Course;
    const en = { locale: "en", course: { ...de, title: "Safety", description: "<p>Basics</p>", locale: "en" } as Course };
    const xml = buildManifest(de, "cmi5", {}, [en]).xml;
    expect(xml).toContain('<title><langstring lang="de-DE">Sicherheit</langstring><langstring lang="en">Safety</langstring></title>');
    expect(xml).toContain('<description><langstring lang="de-DE">Grundlagen</langstring><langstring lang="en">Basics</langstring></description>');
    expect(xml).not.toContain("en-US");
  });
  it("labels the original in its own language, not always English (xAPI)", () => {
    const ar = { ...course(), title: "السلامة", locale: "ar" } as Course;
    const xml = buildManifest(ar, "xapi", {}, [fr]).xml;
    expect(xml).toContain('<name lang="ar">السلامة</name>');
    expect(xml).toContain('<description lang="ar">السلامة</description>');
    expect(xml).toContain('<launch lang="ar">index.html</launch>');
    expect(xml).toContain('<name lang="fr">Test des éditions</name>');
    expect(xml).not.toContain("en-US");
  });
  it("escapes the language tag", () => {
    const odd = { ...course(), locale: 'x"y' } as Course;
    expect(buildManifest(odd, "cmi5", {}).xml).toContain('lang="x&quot;y"');
  });
});
