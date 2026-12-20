import { importFile } from "@carmia/import";
import { describe, expect, it } from "vitest";
import { makePptx, makeRiseZip, PNG } from "../../../../packages/import/src/fixtures/build.ts";
import { classifyNote, skippedText, warningsFor, warningSummary } from "./import-warnings";

describe("import warnings", () => {
  it("reports everything a Rise export lost or changed", async () => {
    const r = await importFile(
      "rise.zip",
      makeRiseZip(
        {
          course: {
            id: "r",
            title: "Rise",
            lessons: [
              {
                id: "l",
                title: "One",
                type: "blocks",
                items: [
                  { id: "b1", type: "image", variant: "centered", items: [{ id: "i", media: { image: { key: "pic.png" } } }] },
                  { id: "b2", type: "multimedia", variant: "embed", items: [{ id: "i3" }] },
                  { id: "b3", type: "image", variant: "full", items: [{ id: "i4", media: { image: { key: "gone.png" } } }] },
                ],
              },
            ],
          },
        },
        { "pic.png": PNG },
      ),
    );
    const ws = warningsFor(r.report);
    expect(ws.find((w) => w.kind === "unsupported")?.text).toMatch(/^Multimedia \/ embed: No Carmia equivalent yet\.$/);
    expect(ws.find((w) => w.kind === "missing-media")?.text).toMatch(/picture wasn't in the upload; 1 block that needed it was left out/);
    expect(ws.find((w) => w.kind === "check")?.text).toMatch(/alt text/);
    // Nothing from the report goes missing.
    expect(ws.length).toBe(r.report.skipped.length + r.report.notes.length);
    // Most serious first.
    expect(ws.at(-1)!.level).toBe("info");
  });

  it("PowerPoint: hidden slides are reported, speaker notes are a tip", async () => {
    const r = await importFile("deck.pptx", makePptx([{ layout: "title", title: "T" }, { title: "A", bullets: ["x"], notes: "say this" }, { title: "B", text: "x", hidden: true }]));
    const ws = warningsFor(r.report);
    expect(ws.some((w) => w.kind === "unsupported" && /Hidden slide/.test(w.text))).toBe(true);
    expect(ws.some((w) => w.kind === "check" && /speaker notes/.test(w.text))).toBe(true);
  });

  it("classifies converter notes", () => {
    expect(classifyNote("A Rise scenario had more than 60 slides; the first 60 were imported.").kind).toBe("changed");
    expect(classifyNote("This was a Rise microlearning; it was imported as a course with the same content.").kind).toBe("changed");
    expect(classifyNote("2 pictures couldn't be read (unsupported image format) and were left out.").kind).toBe("missing-media");
    expect(classifyNote("Pictures in PDFs aren't imported. Add them in the editor.").kind).toBe("missing-media");
    expect(classifyNote('Lesson "Intro" is empty.')).toMatchObject({ kind: "check", level: "info" });
    expect(classifyNote("The zip has 3 documents; imported a.md.").kind).toBe("changed");
  });

  it("flags a duplicate title and summarizes", () => {
    const ws = warningsFor({ skipped: [{ kind: "chart", count: 2, reason: "Not imported" }], notes: ["Some images have no alt text."] }, { duplicateOf: { title: "Safety" } });
    expect(ws.map((w) => w.kind)).toEqual(["unsupported", "duplicate", "check"]);
    expect(skippedText({ kind: "chart", count: 2, reason: "Not imported" })).toBe("Chart (2): Not imported.");
    expect(warningSummary(ws)).toBe("2 warnings, 1 note");
  });
});
