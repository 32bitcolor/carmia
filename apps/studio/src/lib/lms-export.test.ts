import { Course } from "@courseforge/schema";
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
