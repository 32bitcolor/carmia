import { describe, expect, it } from "vitest";
import { Y, createDocState, readCourse, setBlockField } from "@carmia/collab";
import { applyText, extractText, type CourseInput } from "@carmia/schema";
import golden from "../../../../examples/golden/the-art-of-feedback.json";
import { applyEditable, changedStrings, editableText, suggestionSummary } from "./text-suggestions";

describe("reviewer text suggestions", () => {
  it("edits plain text as is", () => {
    expect(editableText({ kind: "plain", text: "Bienvenue" })).toBe("Bienvenue");
    expect(applyEditable({ kind: "plain", text: "Bienvenue" }, "  Bienvenue à tous ")).toBe("Bienvenue à tous");
    expect(() => applyEditable({ kind: "plain", text: "x" }, "  ")).toThrow(/empty/);
    expect(applyEditable({ kind: "plain", text: "Pourquoi" }, "Pourquoi\n c'est important")).toBe("Pourquoi c'est important");
    expect(applyEditable({ kind: "plain", text: "Un\nDeux" }, "Un\nTrois")).toBe("Un\nTrois");
  });
  it("edits rich text line by line, keeping its structure", () => {
    const u = { kind: "rich" as const, text: '<p class="lead">Bonjour &amp; bienvenue.</p><ul><li>Un</li><li>Deux</li></ul>' };
    expect(editableText(u)).toBe("Bonjour & bienvenue.\nUn\nDeux");
    expect(applyEditable(u, "Salut & bienvenue <3\nUn\nDeux\n")).toBe('<p class="lead">Salut &amp; bienvenue &lt;3</p><ul><li>Un</li><li>Trois</li></ul>'.replace("Trois", "Deux"));
    expect(() => applyEditable(u, "Une seule ligne")).toThrow(/Keep one line for each of the 3/);
  });
  it("won't offer rich text with inline formatting", () => {
    expect(editableText({ kind: "rich", text: "<p>Lisez <strong>ceci</strong>.</p>" })).toBeNull();
    expect(editableText({ kind: "rich", text: "texte nu" })).toBeNull();
  });
  it("summarizes a suggestion as plain text", () => {
    expect(suggestionSummary({ unit: "u", from: "", to: "<p>Un &amp; deux</p><p>Trois</p>" })).toBe("Suggested text: “Un & deux / Trois”");
  });
});

describe("blockTexts", () => {
  it("lists one block's texts with readable names and what can be edited", async () => {
    const { Course } = await import("@carmia/schema");
    const golden = Course.parse((await import("../../../../examples/golden/the-art-of-feedback.json")).default);
    const { blockTexts } = await import("./text-suggestions");
    const block = golden.lessons.flatMap((l) => l.blocks).find((b) => b.type === "accordion" || b.type === "tabs") ?? golden.lessons[0]!.blocks[0]!;
    const texts = blockTexts(golden, block.id);
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((t) => t.unit.includes(`.blocks[${block.id}]`))).toBe(true);
    expect(texts.every((t) => /^[A-Z]/.test(t.name))).toBe(true);
    expect(texts.some((t) => t.editable !== null)).toBe(true);
  });

  it("applies a suggestion field by field, leaving the rest of the live document (and others' edits) alone", () => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, createDocState(golden as CourseInput));
    const before = readCourse(doc);
    const unit = extractText(before, { labels: false }).find((u) => u.id.includes(".blocks[") && u.kind === "plain")!;
    const other = before.lessons[0]!.blocks.at(-1)!;
    // A Y type someone's editor holds on to: replacing the whole document would orphan it.
    const held = doc.getMap("course").get("lessons");
    const after = applyText(before, new Map([[unit.id, "Nouveau texte"]]));
    const blocks = (c: typeof before) => c.lessons.flatMap((l) => l.blocks);
    const changed = blocks(after).flatMap((b, i) => changedStrings(blocks(before)[i], b).map((f) => ({ id: b.id, ...f })));
    expect(changed).toHaveLength(1);
    for (const f of changed) setBlockField(doc, f.id, f.path, f.value);
    const now = readCourse(doc);
    expect(extractText(now, { labels: false }).find((u) => u.id === unit.id)!.text).toBe("Nouveau texte");
    expect(doc.getMap("course").get("lessons")).toBe(held);
    expect(now.lessons[0]!.blocks.at(-1)).toEqual(other);
  });
});
