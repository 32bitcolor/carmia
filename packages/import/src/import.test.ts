import { Course } from "@carmia/schema";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { makeDocx, makePdf, makePptx, makeRiseZip, PNG } from "./fixtures/build.ts";
import rise from "./fixtures/synthetic-rise.json";
import { richText } from "./html.ts";
import { detectFormat, importFile, type ImportResult } from "./index.ts";
import { Report } from "./types.ts";

const enc = (s: string) => new TextEncoder().encode(s);
type AnyBlock = { type: string; variant?: string; content: Record<string, any> };
const blocks = (r: ImportResult, lesson = 0) => (r.course.lessons[lesson]!.blocks ?? []) as AnyBlock[];
const valid = (r: ImportResult) => Course.parse(r.course);

const MD = `---
title: Giving feedback
---
Feedback that helps people grow.

## Why it matters

Good **feedback** is [specific](https://example.com) & <script>alert(1)</script>timely.

- Say what you saw
- Say why it matters

> [!WARNING]
> Never in public.

### Check yourself

Which is specific?

- [x] The report was late on Friday
- [ ] You're careless

| Do | Don't |
|----|-------|
| Be specific | Generalize |

\`\`\`py
print("hi")
\`\`\`

> Feedback is a gift.
> — Anon

## Practice

![A tidy desk](https://example.com/desk.jpg "The desk")

![Missing](./images/nope.png)
`;

describe("Markdown", async () => {
  const r = await importFile("feedback.md", enc(MD));
  it("is a valid course: front-matter title, intro as description, ## lessons", () => {
    valid(r);
    expect(r.course.title).toBe("Giving feedback");
    expect(r.course.description).toBe("<p>Feedback that helps people grow.</p>");
    expect(r.course.lessons.map((l) => l.title)).toEqual(["Why it matters", "Practice"]);
    expect(r.report.format).toBe("markdown");
  });
  it("keeps safe inline markup only", () => {
    const body = blocks(r)[0]!.content.body as string;
    expect(body).toContain('<strong>feedback</strong> is <a href="https://example.com">specific</a> &amp; ');
    expect(body).not.toContain("script");
    expect(body).toContain("<ul><li>Say what you saw</li><li>Say why it matters</li></ul>");
  });
  it("maps alerts, task-list questions, tables, code and quotes", () => {
    const types = blocks(r).map((b) => b.type);
    expect(types).toEqual(["text", "note", "text", "knowledge-check", "table", "code-snippet", "quote"]);
    expect(blocks(r)[1]).toMatchObject({ variant: "warning", content: { title: "Warning", body: "<p>Never in public.</p>" } });
    expect(blocks(r)[2]).toMatchObject({ variant: "heading", content: { heading: "Check yourself" } });
    const kc = blocks(r)[3]!.content;
    expect(kc.kind).toBe("single");
    expect(kc.question).toBe("<p>Which is specific?</p>");
    expect(kc.choices.map((c: { correct: boolean }) => c.correct)).toEqual([true, false]);
    expect(blocks(r)[4]!.content).toMatchObject({ header: true, rows: [{ cells: ["Do", "Don't"] }, { cells: ["Be specific", "Generalize"] }] });
    expect(blocks(r)[5]!.content).toEqual({ code: 'print("hi")', language: "python" });
    expect(blocks(r)[6]!.content).toEqual({ text: "<p>Feedback is a gift.</p>", name: "Anon" });
  });
  it("keeps web images and drops relative ones it can't find", () => {
    expect(blocks(r, 1)).toHaveLength(1);
    expect(blocks(r, 1)[0]!.content).toMatchObject({ image: { src: "https://example.com/desk.jpg", alt: "A tidy desk" }, caption: "The desk" });
    expect(r.report.skipped).toContainEqual(expect.objectContaining({ kind: "image not found", count: 1 }));
  });
  it("without headings it's one lesson named after the file", async () => {
    const r2 = await importFile("quick_notes.txt", enc("Just a paragraph.\n\nAnd another."));
    valid(r2);
    expect(r2.course.title).toBe("Quick notes");
    expect(r2.course.lessons).toHaveLength(1);
    expect(blocks(r2)[0]!.content.body).toBe("<p>Just a paragraph.</p><p>And another.</p>");
  });
  it("reads a zip of Markdown plus its images", async () => {
    const z = zipSync({ "guide/README.md": strToU8("# Guide\n\n## One\n\n![Chart](img/chart.png)\n"), "guide/img/chart.png": PNG });
    const r3 = await importFile("guide.zip", z);
    valid(r3);
    const img = blocks(r3)[0]!.content.image;
    expect(img.src).toMatch(/^media:/);
    expect(r3.media.get(img.src.slice(6))!.data).toEqual(PNG);
  });
  it("lifts data: images into media", async () => {
    const b64 = Buffer.from(PNG).toString("base64");
    const r4 = await importFile("x.html", enc(`<h1>T</h1><p><img src="data:image/png;base64,${b64}" alt="dot"></p>`));
    const src = blocks(r4)[0]!.content.image.src as string;
    expect(src).toBe("media:inline-1");
    expect(r4.media.get("inline-1")!.type).toBe("image/png");
  });
});

describe("Word", async () => {
  const docx = makeDocx([
    { style: "Title", text: "Safety basics" },
    { style: "Subtitle", text: "For new starters" },
    { style: "Heading1", text: "Hazards" },
    { text: "Spot them ", bold: "early", link: { text: "guide", url: "https://example.com/g" } },
    { bullet: "Wet floors" },
    { bullet: "Signs", level: 1 },
    { image: "x", alt: "A warning sign" },
    { style: "Caption", text: "Figure 1: a sign" },
    { table: [["Hazard", "Action"], ["Spill", "Mop"]] },
    { style: "Heading2", text: "Reporting" },
    { text: "Tell your manager." },
    { style: "Heading1", text: "Fire" },
    { style: "Quote", text: "Get out, stay out." },
  ]);
  const r = await importFile("safety.docx", docx);
  it("uses Title, Subtitle and Heading 1 for the structure", () => {
    valid(r);
    expect(detectFormat("whatever.bin", docx)).toBe("docx");
    expect(r.course.title).toBe("Safety basics");
    expect(r.course.description).toBe("<p>For new starters</p>");
    expect(r.course.lessons.map((l) => l.title)).toEqual(["Hazards", "Fire"]);
  });
  it("converts text, nested lists, captioned images, tables, headings and quotes", () => {
    expect(blocks(r).map((b) => b.type)).toEqual(["text", "image", "table", "text"]);
    expect(blocks(r)[0]!.content.body).toBe('<p>Spot them <strong>early</strong><a href="https://example.com/g">guide</a></p><ul><li>Wet floors<ul><li>Signs</li></ul></li></ul>');
    expect(blocks(r)[1]!.content).toMatchObject({ image: { src: "media:docx-1", alt: "A warning sign" }, caption: "Figure 1: a sign" });
    expect(r.media.get("docx-1")).toMatchObject({ type: "image/png", data: PNG });
    expect(blocks(r)[3]!.content).toEqual({ heading: "Reporting", body: "<p>Tell your manager.</p>" });
    expect(blocks(r, 1)[0]).toMatchObject({ type: "quote", content: { text: "<p>Get out, stay out.</p>" } });
  });
  it("explains a broken file", async () => {
    await expect(importFile("bad.docx", zipSync({ "word/document.xml": strToU8("<nope") }))).rejects.toThrow(/Word document/);
  });
});

describe("PowerPoint", () => {
  const slides = makePptx(
    [
      { layout: "title", title: "Customer calls", subtitle: "A short course" },
      { title: "Opening", bullets: ["Greet", { text: "Use their name", level: 1, bold: true }, "Listen"], notes: "Smile when you talk." },
      { title: "Tools", image: { alt: "The CRM screen" }, table: [["Tool", "Use"], ["CRM", "Notes"]] },
      { title: "Secret", text: "draft", hidden: true },
      { title: "Closing", text: "Summarize and thank them." },
    ],
    { sections: [{ name: "Intro", slides: [1] }, { name: "Start", slides: [2, 3, 4] }, { name: "End", slides: [5] }] },
  );
  it("uses the title slide and PowerPoint sections", async () => {
    const r = await importFile("calls.pptx", slides);
    valid(r);
    expect(r.course.title).toBe("Customer calls");
    expect(r.course.description).toBe("<p>A short course</p>");
    expect(r.course.lessons.map((l) => l.title)).toEqual(["Start", "End"]);
    expect(blocks(r).map((b) => b.type)).toEqual(["text", "text", "image", "table"]);
    expect(blocks(r)[0]!.content).toEqual({ heading: "Opening", body: "<ul><li>Greet<ul><li><strong>Use their name</strong></li></ul></li><li>Listen</li></ul>" });
    expect(blocks(r)[1]!.content).toEqual({ heading: "Tools", body: "" });
    expect(blocks(r)[2]!.content.image).toMatchObject({ alt: "The CRM screen", width: 200, height: 100 });
    expect(r.report.skipped).toContainEqual(expect.objectContaining({ kind: "hidden slide" }));
    expect(r.report.notes.join(" ")).toMatch(/1 slide has speaker notes/);
  });
  it("brings speaker notes when asked; without sections every slide is a lesson", async () => {
    const plain = makePptx([{ title: "One", bullets: ["a", "b"], notes: "Say hello." }, { title: "Two", text: "c" }]);
    const r = await importFile("plain.pptx", plain, { notes: true });
    valid(r);
    expect(r.course.title).toBe("Plain");
    expect(r.course.lessons.map((l) => l.title)).toEqual(["One", "Two"]);
    expect(blocks(r)[0]!.content.body).toBe("<ul><li>a</li><li>b</li></ul><p>Say hello.</p>");
  });
  it("imports as a Training Deck: one slide per slide, with the speaker notes", async () => {
    const r = await importFile("calls.pptx", slides, { deck: true });
    valid(r);
    const c = Course.parse({ ...r.course, id: "x" });
    expect(c.format).toBe("deck");
    expect(c.title).toBe("Customer calls");
    expect(c.lessons.map((l) => l.title)).toEqual(["Start", "End"]);
    // Each slide's blocks share one slide: every block but a slide's last joins the next.
    const start = c.lessons[0]!.blocks;
    expect(start[0]!.content).toMatchObject({ heading: "Opening" });
    expect(start.filter((b) => !b.style.joinNext)).toHaveLength(2); // Opening and Tools (the hidden slide is left out)
    expect(start.find((b) => b.notes)?.notes).toBeTruthy();
    expect(r.report.notes.join(" ")).not.toMatch(/speaker notes/);
    const plainDeck = await importFile("plain.pptx", makePptx([{ title: "One", bullets: ["a", "b"], notes: "Say hello.\n\nThen wait." }, { title: "Two", text: "c" }]), { deck: true });
    const p = Course.parse({ ...plainDeck.course, id: "y" });
    expect(p.lessons.map((l) => l.title)).toEqual(["Slides"]);
    expect(p.lessons[0]!.blocks.map((b) => b.notes ?? null)).toEqual(["Say hello.\n\nThen wait.", null]);
  });
  it("drops a logo repeated on most slides", async () => {
    const deck = makePptx(["A", "B", "C", "D"].map((t) => ({ title: t, text: `${t} text`, image: { alt: "Logo", name: "logo.png" } })));
    const r = await importFile("logo.pptx", deck);
    expect(r.course.lessons.flatMap((l) => l.blocks ?? []).some((b) => b.type === "image")).toBe(false);
    expect(r.media.size).toBe(0);
  });
});

describe("PDF", () => {
  const pdf = makePdf(
    [
      [["Handling complaints", 24], ["Listen first", 18], ["Most complaints calm down once the customer feels", 11], ["heard. Let them finish.", 11], ["• Don't interrupt", 11], ["• Take notes", 11]],
      [["Fix it", 18], ["Offer a remedy you can deliver.", 11]],
      [["Follow up within two days.", 11]],
    ],
    { footer: "Training handbook" },
  );
  it("rebuilds headings, paragraphs and lists from font sizes, minus running footers", async () => {
    const r = await importFile("complaints.pdf", pdf);
    valid(r);
    expect(r.course.title).toBe("Handling complaints");
    expect(r.course.lessons.map((l) => l.title)).toEqual(["Listen first", "Fix it"]);
    expect(blocks(r)[0]!.content.body).toBe("<p>Most complaints calm down once the customer feels heard. Let them finish.</p><ul><li>Don't interrupt</li><li>Take notes</li></ul>");
    expect(blocks(r, 1)[0]!.content.body).toBe("<p>Offer a remedy you can deliver.</p><p>Follow up within two days.</p>");
    expect(JSON.stringify(r.course)).not.toContain("Training handbook");
  });
  it("treats standalone bold lines as headings (numbered ones nest) and skips sideways text", async () => {
    const report = makePdf(
      [
        [["Annual report", 20], ["1 Results", 11, true], ["Revenue grew this year.", 11], ["1.1 By region", 11, true], ["Europe led.", 11]],
        [["2 Outlook", 11, true], ["Steady growth expected.", 11], ["Note this sentence is bold but ends.", 11, true]],
      ],
      { stamp: "DRAFT copy for review" },
    );
    const r = await importFile("report.pdf", report);
    valid(r);
    expect(r.course.title).toBe("Annual report");
    expect(r.course.lessons.map((l) => l.title)).toEqual(["1 Results", "2 Outlook"]);
    expect(blocks(r).map((b) => b.content.heading ?? null)).toEqual([null, "1.1 By region"]);
    expect(JSON.stringify(r.course)).not.toContain("DRAFT");
    expect(r.report.skipped).toContainEqual(expect.objectContaining({ kind: "rotated text" }));
  });
  it("refuses a PDF without text", async () => {
    await expect(importFile("scan.pdf", makePdf([[]]))).rejects.toThrow(/no text layer/);
  });
});

describe("Rise", () => {
  it("reads a Rise export zip and brings its pictures", async () => {
    const r = await importFile("rise-export.zip", makeRiseZip(rise, { "img.jpg": PNG }));
    valid(r);
    const img = r.course.lessons.flatMap((l) => (l.blocks ?? []) as AnyBlock[]).find((b) => b.type === "image")!;
    expect(img.content.image.src).toBe("media:rise-img.jpg");
    expect(r.media.get("rise-img.jpg")!.data).toEqual(PNG);
    expect(r.report.format).toBe("rise");
    expect(r.course.title).toBe("Synthetic Rise Course");
    expect(r.report.notes.join(" ")).toMatch(/alt text/);
  });
  it("leaves out pictures missing from the upload, and says so", async () => {
    const r = await importFile("rise-export.zip", makeRiseZip(rise));
    valid(r);
    expect(JSON.stringify(r.course)).not.toContain("riseasset:");
    expect(r.report.notes.join(" ")).toMatch(/1 picture wasn't in the upload/);
  });
  it("refuses unsupported files with a helpful message", async () => {
    await expect(importFile("old.ppt", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow(/\.pptx/);
    await expect(importFile("x.zip", zipSync({ "a.bin": new Uint8Array([1]) }))).rejects.toThrow(/no Rise course, Markdown or HTML/);
  });
});

describe("a phrase in another language", () => {
  it("keeps its language, and drops the English that Word puts on everything", async () => {
    const html = '<h1>T</h1><p><span lang="EN-GB">She said </span><span lang="FR">bon appétit</span><span lang="en-US">, then left.</span></p>';
    const r = await importFile("a.html", strToU8(html));
    expect(JSON.stringify(r)).toContain('She said <span lang=\\"fr\\">bon appétit</span>, then left.');
    expect(JSON.stringify(r)).not.toMatch(/lang=\\"en/i);
  });
});

describe("formatting from another authoring tool", () => {
  const body = (html: string) => richText(html, new Report()).body;
  it("keeps what an author chose", () => {
    expect(body('<p style="text-align: center; line-height: 2"><span style="color: rgb(204, 0, 0); font-size: 2.4rem">Big</span> and <span style="background-color:#fef08a">marked</span></p>')).toBe('<p style="text-align: center; line-height: 2"><span style="color: #cc0000; font-size: 24px">Big</span> and <span style="background-color: #fef08a">marked</span></p>');
    expect(body("<h3>Part two</h3><p>Text</p>")).toBe("<h3>Part two</h3><p>Text</p>");
  });
  it("leaves out what the tool writes by itself", () => {
    expect(body('<p style="text-align: left; line-height: 1.6"><span style="color: rgb(49, 53, 55); font-size: 17px; font-family: Lato">Plain</span></p>')).toBe("<p>Plain</p>");
  });
  it("still brings documents in without their look", async () => {
    const r = await importFile("a.html", enc('<h1>T</h1><p style="text-align:center"><span style="color:red">Red</span> words here.</p>'));
    expect(JSON.stringify(r.course)).not.toMatch(/style=/);
  });
});
