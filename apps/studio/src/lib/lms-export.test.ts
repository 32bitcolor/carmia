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
    expect(xml).toContain('<title><langstring lang="en-US">Edition test</langstring><langstring lang="fr">Test des éditions</langstring></title>');
    expect(xml.match(/<au /g)).toHaveLength(1);
  });
  it("xAPI adds a name per language to the one activity", () => {
    const xml = buildManifest(course(), "xapi", {}, [fr]).xml;
    expect(xml).toContain('<name lang="fr">Test des éditions</name>');
    expect(xml.match(/<activity /g)).toHaveLength(1);
  });
});
