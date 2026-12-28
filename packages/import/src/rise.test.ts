import { Course } from "@carmia/schema";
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

  it("produces a valid Carmia document", () => {
    expect(parsed.lessons).toHaveLength(1);
    expect(parsed.theme.brand.primary).toBe("#ff631e");
    expect(parsed.navigation.restricted).toBe(true);
  });
  it("maps supported blocks and variants", () => {
    expect(blocks.map((b) => `${b.type}:${b.variant}`)).toEqual([
      "text:heading-paragraph",
      "statement:shaded",
      "list:numbered",
      "image:centered", // Rise's "Image centered" is variant "hero"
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
    expect(b.map((x) => `${x.type}:${x.variant}`)).toEqual(["image:image-text", "text:subheading", "note:accent", "table:bordered", "embed:default", "video:default", "embed:default", "button:single", "labeled-graphic:numbered", "divider:spacer", "gallery:grid-2", "list:bulleted"]);
  });
  it("turns large-type first lines into headings and cleans rich text", () => {
    expect(b[0]!.content).toMatchObject({ heading: "Big title", body: "<p>Intro body.</p>", imageSide: "right", image: { src: "media:rise-Hero_Shot.png", width: 760 } });
    // Custom Rise colors are kept exactly (text on them is contrast-solved by the theme).
    expect(b[0]!.style).toMatchObject({ surface: "page", background: "#f0fcfd" });
    expect(b[1]!.content.heading).toBe("A subheading");
    expect(b[2]!.style).toMatchObject({ surface: "page", background: "#002b49" });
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
    await expect(importFile("storyline.zip", other)).rejects.toThrow(/not one Carmia can read/);
  });
});

import riseInteractive from "./fixtures/synthetic-rise-interactive.json";

/** The same Rise course, packaged the way each Rise export type lays it out. */
function riseZip(kind: "scorm12" | "scorm2004" | "xapi" | "cmi5" | "web", data: unknown) {
  const runtime = strToU8(`__jsonp("runtime-data.js","${Buffer.from(JSON.stringify(data)).toString("base64")}")`);
  const dir = kind === "web" ? "content/" : "scormcontent/";
  const files: Record<string, Uint8Array> = {
    [`${dir}index.html`]: strToU8('<!doctype html><script src="runtime-data.js"></script>'),
    [`${dir}runtime-data.js`]: runtime,
    [`${dir}assets/lobby.jpg`]: new Uint8Array([1]),
    ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`${dir}assets/${n}_full.png`, new Uint8Array([n])])),
    // Font files (TS-Italic.woff is left out on purpose: a missing font is dropped quietly).
    [`${dir}lib/fonts/DS-Bold.woff`]: new Uint8Array([7]),
    [`${dir}lib/fonts/TS-Regular.woff`]: new Uint8Array([8]),
    ...Object.fromEntries(["narr-st", "narr-g0", "narr-g1", "narr-a2"].map((n) => [`${dir}assets/${n}.mp3`, new Uint8Array([9])])),
  };
  if (kind !== "web") files["scormdriver/indexAPI.html"] = strToU8("<html><body>driver</body></html>");
  if (kind === "scorm12" || kind === "scorm2004") files["imsmanifest.xml"] = strToU8(`<manifest><metadata><schemaversion>${kind === "scorm12" ? "1.2" : "2004 4th Edition"}</schemaversion></metadata></manifest>`);
  if (kind === "xapi") files["tincan.xml"] = strToU8("<tincan/>");
  if (kind === "cmi5") files["cmi5.xml"] = strToU8("<courseStructure/>");
  return zipSync(files);
}

describe("Rise interactive blocks, in every export format", async () => {
  const kinds = ["scorm12", "scorm2004", "xapi", "cmi5", "web"] as const;
  const results = await Promise.all(kinds.map((k) => importFile(`rise-${k}.zip`, riseZip(k, riseInteractive))));
  const strip = (v: unknown) => JSON.stringify(v).replace(/"[a-z0-9]{6,}"/g, '"id"');
  const r = results[0]!;
  const parsed = Course.parse(r.course);
  const b = parsed.lessons[0]!.blocks as { type: string; variant: string; content: Record<string, any> }[];

  it("every format converts to the same course, with nothing skipped but an unknown survey question", () => {
    for (const x of results) {
      expect(strip(Course.parse(x.course).lessons)).toBe(strip(parsed.lessons));
      expect(x.report.skipped).toEqual([
        { kind: "survey question: SOMETHING_NEW", count: 1, reason: "Survey question type not converted yet" },
        { kind: "empty attachment", count: 1, reason: "The Rise block had no file attached" },
      ]);
      expect([...x.media.keys()].sort()).toEqual([...r.media.keys()].sort());
    }
  });
  it("maps charts, sorting, scenario, code, survey and code snippets", () => {
    expect(b.map((x) => `${x.type}:${x.variant}`)).toEqual(["chart:column", "chart:line", "chart:pie", "sorting:default", "scenario:default", "code-block:default", "survey:default", "code-snippet:default"]);
    expect(b[0]!.content).toMatchObject({ title: "Tickets by team", labels: ["Support", "Sales"], series: [{ name: "Tickets", values: [42, 17] }] });
    // Rise draws bars and lines in one color; only pie slices are colored one by one.
    expect(b[0]!.content.colors).toBeUndefined();
    expect(b[1]!.content.colors).toBeUndefined(); // no colors in Rise: the theme's are used
    expect(b[2]!.content.colors).toEqual(["#1f77b4", "#ff7f0e"]);
    expect(b[1]!.content).toMatchObject({ labels: ["Mon", "Tue", "Wed"], series: [{ name: "Value", values: [5, 8, 0] }] });
    expect(b[3]!.content.categories.map((c: { title: string }) => c.title)).toEqual(["Fruit", "Vegetable"]);
    const cat = (t: string) => b[3]!.content.categories.find((c: { title: string }) => c.title === t).id;
    expect(b[3]!.content.items.map((i: { text: string; categoryId: string }) => [i.text, i.categoryId])).toEqual([["Apple", cat("Fruit")], ["Carrot", cat("Vegetable")], ["Pear", cat("Fruit")]]);
    expect(b[5]!.content.html).toBe("<p>Custom widget</p>");
    // All six survey question types.
    const sv = b[6]!.content;
    expect(sv.title).toBe("Import test survey");
    expect(sv.questions.map((q: { kind: string }) => q.kind)).toEqual(["scale", "short", "sentiment", "choice", "multi", "long"]);
    expect(sv.questions[0]).toMatchObject({ prompt: "<p>How useful was this lesson?</p>", required: true, points: 5, lowLabel: "Not helpful", highLabel: "Very helpful" });
    expect(sv.questions[1]).toMatchObject({ prompt: "<p>One word for this lesson?</p>", required: false });
    expect(sv.questions[2]).toMatchObject({ faces: 3, labels: ["Bad", "Fair", "Great"] });
    expect(sv.questions[3].choices.map((c: { text: string }) => c.text)).toEqual(["Coaching", "Feedback", "Delegation"]);
    expect(sv.questions[4].choices.map((c: { text: string }) => c.text)).toEqual(["Video", "Scenarios", "Reading"]);
    expect(sv.questions[5].prompt).toBe("<p>Anything else we should change?</p>");
    expect(b[7]!.content).toMatchObject({ code: "const greet = (n) => `Hi ${n}`;\nexport default greet;", language: "javascript", caption: "A greeter" });
  });
  it("scenario: slides become scenes, responses become choices that branch like Rise", () => {
    const sc = b[4]!.content;
    const [welcome, ask, end] = sc.scenes;
    expect(sc.characters).toHaveLength(1);
    expect(sc.characters[0]).toMatchObject({ name: "Sam" });
    expect(Object.keys(sc.characters[0].images).sort()).toEqual(["disappointed", "happy", "neutral", "surprised", "worried"]);
    expect(welcome).toMatchObject({ label: "Front desk · Welcome", background: { src: "media:rise-lobby.jpg" }, emotion: "neutral", choices: [{ text: "Continue", next: ask.id }] });
    expect(welcome.text).toBe("<p><strong>Welcome</strong></p><p>A guest arrives.</p>");
    expect(ask.emotion).toBe("worried");
    expect(ask.choices.map((c: { text: string; next: string; feedback?: string }) => [c.text, c.next, !!c.feedback])).toEqual([
      ["Hello, how can I help?", end.id, true],
      ["Wait there.", ask.id, true],
      ["Start over", welcome.id, false],
    ]);
    expect(end.choices).toEqual([]);
    expect(end.characterId).toBeUndefined();
  });
});

describe("Rise block backgrounds (backgroundColor without backgroundType, as Rise exports it now)", async () => {
  const { course } = await importFile("rise-scorm12.zip", riseZip("scorm12", riseInteractive));
  const l1 = course.lessons[0]!.blocks as { type: string; style: { surface: string; background?: string; paddingTop: string; paddingBottom: string } }[];
  it("white is the page, Rise's gray is the subtle surface, any other color is kept exactly", () => {
    expect(l1.find((b) => b.type === "sorting")!.style).toMatchObject({ surface: "subtle" });
    expect(l1.find((b) => b.type === "scenario")!.style).toMatchObject({ surface: "page" });
    expect(l1.find((b) => b.type === "scenario")!.style.background).toBeUndefined();
    expect(l1.find((b) => b.type === "code-snippet")!.style).toMatchObject({ surface: "page", background: "#7a1f5c", paddingTop: "none", paddingBottom: 80 });
  });
});

describe("Rise theme settings (Theme panel) carry over", async () => {
  const r = await importFile("rise-scorm12.zip", riseZip("scorm12", riseInteractive));
  const c = Course.parse({ ...r.course, id: "x" });
  it("cover: layout, alignment, overlay, author", () => {
    expect(c.cover).toMatchObject({ layout: "full-bleed", align: "center", overlay: { tone: "dark", opacity: 0.3 }, showAuthor: true, showLessonCount: false });
    expect(c.author).toEqual({ name: "Sam Writer" });
  });
  it("navigation: type, search, learner completion, video speed, lesson buttons", () => {
    expect(c.navigation).toMatchObject({ type: "compact", search: false, learnerMarkComplete: true, videoSpeed: false, lessonButtons: { show: true, style: "bar", surface: "inverse" } });
    expect(c.animateBlocks).toBe(false);
  });
  it("lesson headers: custom color and size", () => {
    expect(c.lessonHeader).toMatchObject({ show: true, surface: "custom", color: "#123456", size: "L", showLessonCount: false });
  });
  it("fonts: heading, body and UI families with their files", () => {
    expect(c.theme.brand).toMatchObject({ primary: "#2266aa", headingFont: "Display Sans", bodyFont: "Text Serif", uiFont: "Display Sans" });
    expect(c.theme.fonts.map((f) => `${f.family} ${f.weight} ${f.style}`)).toEqual(["Display Sans 700 normal", "Text Serif 400 normal"]);
    expect(c.theme.fonts.every((f) => f.src.startsWith("media:"))).toBe(true);
    expect([...r.media.values()].filter((m) => m.type === "font/woff")).toHaveLength(2);
    expect(r.report.notes.join(" ")).not.toMatch(/weren't in the upload|wasn't in the upload/);
  });
});

describe("Rise block audio (narration)", async () => {
  const r = await importFile("rise-scorm12.zip", riseZip("scorm12", riseInteractive));
  const c = Course.parse({ ...r.course, id: "x" });
  const l2 = c.lessons[1]!.blocks;
  it("a single-item block's audio is the block's narration, with its transcript, position and voice", () => {
    const st = l2.find((b) => b.type === "statement")!;
    expect(st.narration).toMatchObject({ position: "top", source: "ai", voice: "Ava", transcript: "<p>Hello there.</p><p>Second paragraph &amp; more.</p>" });
    expect(st.narration!.src).toMatch(/^media:rise-narr-st\.mp3$/);
  });
  it("multi-item blocks keep narration on the item it belongs to", () => {
    const ac = l2.find((b) => b.type === "accordion") as Extract<(typeof l2)[number], { type: "accordion" }>;
    expect(ac.content.items[0]!.narration).toBeUndefined();
    expect(ac.content.items[1]!.narration).toMatchObject({ source: "record", position: "bottom" });
  });
  it("blocks without item narration keep the first clip and say so", () => {
    const g = l2.find((b) => b.type === "gallery")!;
    expect(g.narration?.src).toMatch(/narr-g0/);
    expect(r.report.notes.join(" ")).toMatch(/narration on 2 items/);
    expect([...r.media.values()].filter((m) => m.type === "audio/mpeg")).toHaveLength(3); // st, the first gallery clip, a2
  });
});

describe("Rise block format settings", async () => {
  const r = await importFile("rise-scorm12.zip", riseZip("scorm12", riseInteractive));
  const c = Course.parse({ ...r.course, id: "x" });
  const all = c.lessons.flatMap((l) => l.blocks);
  it("custom padding in pixels, content width and heading spacing", () => {
    const survey = c.lessons[0]!.blocks.find((b) => b.type === "survey")!;
    expect(survey.style).toMatchObject({ paddingTop: 120, width: "narrow", headingSpacing: "M" });
  });
  it("image zoom on click, media width, and smooth line charts", () => {
    const images = all.filter((b) => b.type === "image") as Extract<(typeof all)[number], { type: "image" }>[];
    expect(images.find((b) => b.variant === "centered")!.content.zoom).toBe(false);
    expect(images.find((b) => b.variant === "banner")!.content.zoom).toBe(true);
    expect(images.find((b) => b.variant === "banner")!.style.width).toBe("text");
    const lines = all.filter((b) => b.type === "chart" && b.variant === "line") as Extract<(typeof all)[number], { type: "chart" }>[];
    expect(lines[0]!.content.curve).toBe("smooth");
  });
});

describe("Rise progress indicator style (a course's menu)", async () => {
  // Circular Fill, Incomplete/Complete, None.
  for (const [rise, carmia] of [["CIRCULAR_FILL", "ring"], ["INCOMPLETE_COMPLETE", "check"], ["NONE", "none"]] as const) {
    it(`${rise} becomes ${carmia}`, async () => {
      const data = structuredClone(riseInteractive) as { course: { theme: Record<string, unknown> } };
      data.course.theme.progressIndicatorStyle = rise;
      const r = await importFile("rise-progress.zip", riseZip("scorm12", data));
      const c = Course.parse({ ...r.course, id: "x" });
      expect(c.navigation.progressStyle).toBe(carmia);
      // A course's NONE hides the menu rings, not a stepped lesson's dots.
      expect(c.navigation.stepIndicator).toBe("dots");
    });
  }
  it("the theme default stays the default (ring)", async () => {
    const data = structuredClone(riseInteractive) as { course: { theme: Record<string, unknown> } };
    delete data.course.theme.progressIndicatorStyle;
    const r = await importFile("rise-progress.zip", riseZip("scorm12", data));
    expect(Course.parse({ ...r.course, id: "x" }).navigation.progressStyle).toBe("ring");
  });
});

describe("Rise microlearning", async () => {
  const data = structuredClone(riseInteractive) as { course: Record<string, unknown> & { theme: Record<string, unknown>; lessons: unknown[] } };
  data.course.type = "microlearning";
  data.course.theme.blockNavigationType = "STEPPED";
  data.course.theme.progressIndicatorStyle = "NUMBERS";
  data.course.theme.coverPageType = "ACCENT";
  data.course.lessons = data.course.lessons.slice(0, 1);
  const r = await importFile("rise-micro.zip", riseZip("scorm12", data));
  it("is a one-page microlearning with stepped pacing", () => {
    const c = Course.parse({ ...r.course, id: "x" });
    expect(c.format).toBe("microlearning");
    expect(c.navigation).toMatchObject({ blocks: "step", stepIndicator: "numbers" });
    expect(c.lessons).toHaveLength(1);
    // Its cover is the top of the page: Accent → a full-screen brand-color header.
    expect(c.lessonHeader).toMatchObject({ surface: "brand", size: "full" });
  });
  it("other Rise course types import as courses, with a note", async () => {
    const guide = structuredClone(riseInteractive) as { course: Record<string, unknown> };
    guide.course.type = "guide";
    const g = await importFile("rise-guide.zip", riseZip("scorm12", guide));
    expect(Course.parse({ ...g.course, id: "x" }).format).toBe("course");
    expect(g.report.notes.join(" ")).toMatch(/Rise Guide/);
  });
});

describe("Rise Training Deck", async () => {
  const data = structuredClone(riseInteractive) as { course: Record<string, unknown> & { lessons: { items?: Record<string, unknown>[] }[] } };
  data.course.type = "presentation";
  const first = data.course.lessons.find((l) => l.items?.length)!.items![0]!;
  first.speakerNotes = "<p>Open with a story.</p><p>Then ask a question &amp; wait.</p>";
  const r = await importFile("rise-deck.zip", riseZip("scorm12", data));
  it("imports as a deck, keeping the speaker notes as plain text", () => {
    const c = Course.parse({ ...r.course, id: "x" });
    expect(c.format).toBe("deck");
    const notes = c.lessons.flatMap((l) => l.blocks).map((b) => b.notes).filter(Boolean);
    expect(notes).toEqual(["Open with a story.\n\nThen ask a question & wait."]);
    expect(r.report.notes.join(" ")).not.toMatch(/Training Deck/);
  });
});

describe("Rise layout variants (names as Rise stores them)", async () => {
  const r = await importFile("rise.zip", riseZip("xapi", riseInteractive));
  const b = Course.parse(r.course).lessons[1]!.blocks as { type: string; variant: string; content: Record<string, any> }[];
  it("statements, quotes, images, galleries and flashcard stacks", () => {
    expect(b.map((x) => `${x.type}:${x.variant}`)).toEqual(["statement:shaded", "quote:on-image", "image:centered", "image:banner", "image:text-on-image", "gallery:carousel", "flashcards:stack", "accordion:cards"]);
    expect(b[1]!.content).toMatchObject({ name: "Jo Park", avatar: { src: "media:rise-lobby.jpg" }, image: { src: "media:rise-1_full.png" } });
    // Rise shows the words over the image as written: a bold first line stays a bold line.
    expect(b[4]!.content).toMatchObject({ body: "<p><strong>Over</strong></p><p>Text</p>" });
    expect(b[4]!.content.heading).toBeUndefined();
    expect(b[5]!.content.items).toHaveLength(2);
    expect(b[5]!.content.items[1].caption).toBe("Two");
  });
});

describe("Rise block details", () => {
  it("keeps timeline dates, flashcard side types (a side without one is text only, as Rise shows it), and marker media/icons", async () => {
    const img = { image: { key: "rise/x/a.png", originalUrl: "a.png" } };
    const course = {
      id: "c",
      title: "T",
      lessons: [
        {
          id: "l1",
          title: "L",
          type: "blocks",
          items: [
            { id: "t", type: "interactive", family: "interactive", variant: "timeline", items: [{ id: "a", date: "1998", title: "One", description: "<p>x</p>" }, { id: "b", date: "2026", title: "Two", description: "<p>y</p>" }] },
            { id: "f", type: "interactive", family: "flashcard", variant: "grid", items: [{ id: "a", front: { type: "fullImage", description: "<p>Q</p>", media: img }, back: { description: "<p>A</p>", media: img } }] },
            { id: "g", type: "interactive", family: "interactive-fullscreen", variant: "labeledgraphic", media: img, items: [{ id: "m", x: "10", y: "20", title: "M", description: "<p>d</p>", icon: "info", media: img }] },
          ],
        },
      ],
    };
    const r = convertRise({ course } as unknown as RiseData);
    const blocks = Course.parse(r.course).lessons[0]!.blocks as unknown as { type: string; content: Record<string, unknown> }[];
    const tl = blocks.find((x) => x.type === "process")!.content.items as { date?: string }[];
    expect(tl.map((i) => i.date)).toEqual(["1998", "2026"]);
    const card = (blocks.find((x) => x.type === "flashcards")!.content.items as { front: { display: string }; back: { display: string; image?: unknown } }[])[0]!;
    expect(card.front.display).toBe("full");
    // Rise's default side type is "description": the back's media is a hidden leftover.
    expect(card.back.display).toBe("text");
    expect(card.back.image).toBeUndefined();
    const marker = (blocks.find((x) => x.type === "labeled-graphic")!.content.markers as { icon?: string; media?: unknown }[])[0]!;
    expect(marker.icon).toBe("info");
    expect(marker.media).toBeTruthy();
  });
});

describe("Rise block settings", () => {
  it("keeps image size, embed border and zoom on click for panels and markers", () => {
    const img = { image: { key: "rise/x/a.png", originalUrl: "a.png" } };
    const course = {
      id: "c",
      title: "T",
      lessons: [
        {
          id: "l1",
          title: "L",
          type: "blocks",
          items: [
            { id: "i", type: "image", family: "image", variant: "text aside", settings: { imageSize: "small", imagePosition: "right" }, items: [{ id: "a", media: img, paragraph: "<p>Text</p>" }] },
            { id: "e", type: "multimedia", family: "multimedia", variant: "embed", settings: { showBorder: false }, items: [{ id: "a", media: { embed: { src: "https://example.com/page" } } }] },
            { id: "t", type: "interactive", family: "interactive", variant: "tabs", settings: { zoomOnClick: false }, items: [{ id: "a", title: "A", description: "<p>a</p>", media: img }, { id: "b", title: "B", description: "<p>b</p>" }] },
            { id: "g", type: "interactive", family: "interactive-fullscreen", variant: "labeledgraphic", settings: { zoomOnClick: true }, media: img, items: [{ id: "m", x: "10", y: "20", title: "M", description: "<p>d</p>", media: img }] },
          ],
        },
      ],
    };
    const r = convertRise({ course } as unknown as RiseData);
    const blocks = Course.parse(r.course).lessons[0]!.blocks as unknown as { type: string; content: Record<string, unknown> }[];
    expect(blocks.find((x) => x.type === "image")!.content).toMatchObject({ imageSize: "small", imageSide: "right" });
    expect(blocks.find((x) => x.type === "embed")!.content.border).toBe(false);
    expect(blocks.find((x) => x.type === "tabs")!.content.zoom).toBe(false);
    expect(blocks.find((x) => x.type === "labeled-graphic")!.content.zoom).toBe(true);
  });
});

describe("Rise authors and the overlay menu picture", () => {
  const data = structuredClone(fixture) as RiseData & { course: Record<string, unknown> };
  Object.assign(data.course, {
    authors: [
      { id: "a1", authorName: "Dana Ruiz", avatar: "assets/dana.jpg" },
      { id: "a2", authorName: "Kai Brennan" },
    ],
    navigationOverlayImage: { media: { image: { key: "assets/menu.jpg" } } },
  });
  data.course.theme = { ...(data.course.theme as object), navigationType: "OVERLAY", navigationOverlayImageAlpha: 60, navigationOverlayImageColor: "LIGHT" };
  (data.course.lessons as { type: string; selectedAuthorId?: string }[]).find((l) => l.type === "blocks")!.selectedAuthorId = "a2";
  const parsed = Course.parse(convertRise(data).course);

  it("keeps every author and each lesson's author", () => {
    expect(parsed.author?.name).toBe("Dana Ruiz");
    expect(parsed.authors.map((a) => a.name)).toEqual(["Kai Brennan"]);
    expect(parsed.lessons[0]!.authorId).toBe(parsed.authors[0]!.id);
  });
  it("maps the menu picture, with the wash kept readable", () => {
    expect(parsed.navigation.type).toBe("overlay");
    expect(parsed.navigation.overlayImage?.src).toMatch(/menu\.jpg$/);
    expect(parsed.navigation.overlayWash).toEqual({ tone: "light", opacity: 0.75 });
  });
});

describe("Rise scenario start card and chat style", () => {
  const data = structuredClone(riseInteractive) as unknown as RiseData;
  const sc = (data.course as unknown as { lessons: { items?: Record<string, unknown>[] }[] }).lessons[0]!.items!.find((x) => x.variant === "scenario")!;
  sc.startCard = { title: "Meet Priya", description: "<p>She has a question about her laptop.</p>", buttonText: "Let's go", media: { image: { key: "assets/priya.jpg" } } };
  sc.settings = { ...(sc.settings as object), layout: "CHAT" };
  const parsed = Course.parse(convertRise(data).course);
  const block = parsed.lessons[0]!.blocks.find((x) => x.type === "scenario") as { variant: string; content: { intro?: Record<string, any> } };

  it("maps the start card and the chat style", () => {
    expect(block.variant).toBe("chat");
    expect(block.content.intro).toMatchObject({ heading: "Meet Priya", body: "<p>She has a question about her laptop.</p>", startLabel: "Let's go" });
    expect(block.content.intro!.image.src).toMatch(/priya\.jpg$/);
  });
});

describe("Rise knowledge checks whose correct / corrects hold answer text", () => {
  // Rise kept the answers' text in `corrects`, one entry stale after an edit; the per-answer flags were current.
  const answers = [
    { id: "j", title: '<div data-editor-id="e"><p>Scoped access through a Jump Server</p></div>', correct: true },
    { id: "r", title: "Recording and auditing sessions", correct: true },
    { id: "u", title: "Unrestricted access without approvals", correct: false },
    { id: "g", title: "Access without exposing passwords", correct: true },
  ];
  const kc = (id: string, item: Record<string, unknown>) => ({ id, type: "knowledgeCheck", family: "knowledgeCheck", variant: "multiple response", items: [{ id: `${id}q`, title: "<p>Which apply?</p>", feedbackType: "CORRECT_INCORRECT", feedbackCorrect: "<p>Yes</p>", feedbackIncorrect: "<p>No</p>", ...item }] });
  const data = structuredClone(fixture) as unknown as RiseData;
  const lesson = data.course.lessons.find((l) => l.type === "blocks")!;
  lesson.items = [
    kc("mr", { type: "MULTIPLE_RESPONSE", answers, correct: "Secure remote access without a VPN", corrects: ["Secure remote access without a VPN", "Recording and auditing sessions", "Access without exposing passwords"] }),
    // No per-answer flags at all: the text is matched.
    kc("tx", { type: "MULTIPLE_RESPONSE", answers: answers.map(({ correct: _, ...a }) => a), corrects: ["Recording and auditing sessions", "Access without exposing passwords"] }),
    kc("mc", { type: "MULTIPLE_CHOICE", answers: answers.map((a) => ({ ...a, correct: a.id === "r" })), correct: "Recording and auditing sessions" }),
  ] as never;
  const { course, report } = convertRise(data);
  const blocks = Course.parse(course).lessons.flatMap((l) => l.blocks);
  const right = (i: number) => {
    const b = blocks[i]!;
    return b.type === "knowledge-check" && "choices" in b.content ? b.content.choices.filter((c) => c.correct).map((c) => c.text) : [];
  };
  it("converts every one, nothing skipped", () => {
    expect(report.skipped).toEqual([]);
    expect(blocks.map((b) => b.type)).toEqual(["knowledge-check", "knowledge-check", "knowledge-check"]);
  });
  it("the per-answer flags decide when the listed text is stale", () => {
    expect(right(0)).toEqual(["<p>Scoped access through a Jump Server</p>", "<p>Recording and auditing sessions</p>", "<p>Access without exposing passwords</p>"]);
  });
  it("without flags, the listed text is matched; a single choice keeps one answer", () => {
    expect(right(1)).toEqual(["<p>Recording and auditing sessions</p>", "<p>Access without exposing passwords</p>"]);
    expect(right(2)).toEqual(["<p>Recording and auditing sessions</p>"]);
  });
});

describe("Rise blocks drawn as Rise draws them", () => {
  const img = (key: string) => ({ image: { key, originalUrl: key } });
  const quote = (variant: string, settings: Record<string, unknown> = {}) => ({
    id: `q${variant}`,
    type: "quote",
    family: "quote",
    variant,
    settings,
    items: [{ id: `q${variant}1`, name: "<p>Avani Sadana</p>", paragraph: "<p>My secret power is a practice.</p>", avatar: { media: img("avatar.jpg") }, background: { media: img("lemon.jpg") } }],
  });
  const data = structuredClone(fixture) as unknown as RiseData;
  const lesson = data.course.lessons.find((l) => l.type === "blocks")!;
  lesson.items = [
    ...["a", "b", "c", "d", "note"].map((v) => ({ id: `s${v}`, type: "text", family: "impact", variant: v, items: [{ id: `s${v}1`, paragraph: "<p>Steer it with <strong>intention</strong>.</p>" }] })),
    ...["a", "b", "c", "d"].map((v) => quote(v)),
    quote("a", { avatar: false }),
    { id: "qs", type: "quote", family: "quote", variant: "stacked", items: [quote("x").items[0], { ...quote("y").items[0], name: "<p>Sam Lee</p>" }] },
    { id: "tb", type: "text", family: "text", variant: "table", items: [{ id: "tb1", paragraph: "<table><thead><tr><th>Column 1</th><th>Column 2</th></tr></thead><tbody><tr><td>Cell 1</td><td>Cell 2</td></tr></tbody></table>" }] },
    { id: "ov", type: "image", family: "image", variant: "text overlay", settings: { opacity: 0.5, opacityColor: "#000000" }, items: [{ id: "ov1", media: img("coast.jpg"), caption: "<p><b>Dip your toes in the water.</b></p>" }] },
    {
      id: "pr",
      type: "interactive",
      family: "interactive-fullscreen",
      variant: "process",
      items: [
        { id: "p1", type: "intro", title: "Introduction", description: "<p>Hello</p>" },
        { id: "p2", type: "summary", title: "Summary", description: "<p>Done</p>" },
        { id: "p3", type: "step", title: "Step 1", description: "<p>One</p>" },
        { id: "p4", type: "step", title: "Step 2", description: "<p>Two</p>" },
      ],
    },
    {
      id: "bs",
      type: "interactive",
      family: "buttons",
      variant: "button stack",
      items: [1, 2].map((n) => ({ id: `b${n}`, label: `Go to location ${n}`, destination: `https://example.com/${n}`, description: `<p><b>Location ${n}</b></p><p>About location ${n}.</p>` })),
    },
    { id: "ch", type: "chart", family: "chart", variant: "bar", title: "<p>Bars</p>", settings: { chartColor: "#123456" }, items: [{ id: "c1", type: "A", color: "#ff631e", value: "4" }, { id: "c2", type: "B", color: "#eb524d", value: "8" }] },
    { id: "lg", type: "interactive", family: "interactive-fullscreen", variant: "labeledgraphic", media: img("lake.jpg"), items: [{ id: "m1", x: 51, y: 34, icon: "01", title: "Item 1", description: "<p>x</p>" }, { id: "m2", x: 20, y: 20, icon: "12", title: "Item 2", description: "<p>y</p>" }] },
    { id: "em", type: "multimedia", family: "multimedia", variant: "embed", items: [{ id: "e1", media: { embed: { src: "https://player.vimeo.com/video/113569548", title: "Elk Mountains", description: "A small window in the high country." } } }] },
    { id: "hc", type: "html", family: "html", variant: "inline", items: [{ id: "h1", srcdoc: "" }] },
  ] as never;
  const { course, report } = convertRise(data);
  const parsed = Course.parse(course);
  const blocks = parsed.lessons.flatMap((l) => l.blocks) as { type: string; variant: string; content: Record<string, any> }[];
  const byType = (t: string) => blocks.filter((b) => b.type === t);
  it("statements A–D and the note keep Rise's look", () => {
    expect(byType("statement").map((b) => b.variant)).toEqual(["framed", "accent", "shaded", "shaded-accent"]);
    expect(byType("note")[0]!.variant).toBe("accent");
  });
  it("quotes A–D keep their layouts; the avatar setting hides photos; stacked becomes one quote each", () => {
    const q = byType("quote");
    expect(q.slice(0, 4).map((b) => b.variant)).toEqual(["centered", "centered-large", "portrait", "shaded"]);
    expect(q[0]!.content).toMatchObject({ name: "Avani Sadana", avatar: { src: "assets/avatar.jpg" } });
    expect(q[4]!.content.avatar).toBeUndefined();
    expect(q.slice(5).map((b) => [b.variant, b.content.name])).toEqual([["centered", "Avani Sadana"], ["centered", "Sam Lee"]]);
    expect(new Set(blocks.map((b) => (b as { id?: string }).id)).size).toBe(blocks.length);
  });
  it("tables: theme-colored header row, bordered, centered, no row headers", () => {
    expect(byType("table")[0]).toMatchObject({ variant: "bordered", content: { header: true, rowHeaders: false, headerStyle: "brand", align: "center" } });
  });
  it("text on image keeps its words (Rise stores them in the caption), left-aligned with Rise's wash", () => {
    const o = blocks.find((b) => b.variant === "text-on-image")!;
    expect(o.content).toMatchObject({ body: "<p><strong>Dip your toes in the water.</strong></p>", textAlign: "start", overlay: 0.5 });
  });
  it("process: one step at a time, intro first and summary last", () => {
    const p = byType("process")[0]!;
    expect(p.variant).toBe("slides");
    expect(p.content.items.map((i: { title: string }) => i.title)).toEqual(["Introduction", "Step 1", "Step 2", "Summary"]);
  });
  it("a button stack keeps every button's own title and description", () => {
    const b = byType("button")[0]!;
    expect(b.variant).toBe("list");
    expect(b.content.items.map((i: { label: string; heading: string; body: string }) => [i.label, i.heading, i.body])).toEqual([
      ["Go to location 1", "Location 1", "<p>About location 1.</p>"],
      ["Go to location 2", "Location 2", "<p>About location 2.</p>"],
    ]);
  });
  it("bar charts are one color (Rise's chart color), not one per bar", () => {
    const c = byType("chart")[0]!;
    expect(c.content.colors).toBeUndefined();
    expect(c.content.series[0].color).toBe("#123456");
  });
  it("marker icons stored as Rise's numbers", () => {
    expect(byType("labeled-graphic")[0]!.content.markers.map((m: { icon?: string }) => m.icon)).toEqual(["plus", "arrow-down"]);
  });
  it("an embed's title and description show under it, as in Rise", () => {
    expect(byType("video")[0]!.content.caption).toBe("Elk Mountains. A small window in the high country.");
  });
  it("an empty code block is reported as empty, and the theme's grays stay gray", () => {
    expect(report.skipped).toContainEqual(expect.objectContaining({ kind: "empty code block" }));
    expect(parsed.theme.brand.neutral).toBe("#808080");
    expect(parsed.theme.textSize).toBe("compact");
  });
});

describe("Rise cover logo", () => {
  const withLogo = (scalar?: number) =>
    Course.parse(convertRise({ ...fixture, course: { ...(fixture as RiseData).course, media: { image: { key: "assets/logo.png", ...(scalar !== undefined && { scalar }) } } } } as unknown as RiseData).course).cover;
  it("brings the logo over at Rise's size (Small is Rise's default)", () => {
    expect(withLogo().logo?.src).toMatch(/assets\/logo\.png$/);
    expect(withLogo().logoSize).toBe("S");
    expect(withLogo(1.5).logoSize).toBe("M");
    expect(withLogo(2).logoSize).toBe("L");
  });
  it("leaves the logo out when Rise has none", () => {
    expect(Course.parse(convertRise(fixture as RiseData).course).cover.logo).toBeUndefined();
  });
});

describe("a wrap-up lesson: badge, congratulations and takeaways", () => {
  const NAVY = "rgb(0, 43, 73)";
  const p = (html: string) => `<p style="text-align: center;">${html}</p>`;
  const old = p(`<strong><span style="color: ${NAVY};">Congratulations! You&#39;ve&nbsp;</span></strong>`);
  const heading = (id: string, html: string, variant = "heading") => ({ id, type: "text", family: "text", variant, settings: {}, items: [{ id: `${id}i`, heading: html }] });
  const picture = (id: string, w: number, variant = "hero", settings = {}) => ({ id, type: "image", family: "image", variant, settings, items: [{ id: `${id}i`, caption: "", media: { image: { key: `rise/${id}.png`, dimensions: { originalWidth: w, originalHeight: w } } } }] });
  const convert = (items: unknown[]) => {
    const { course, report } = convertRise({ course: { id: "c", title: "C", lessons: [{ id: "l", title: "Takeaways", type: "blocks", items }] } } as never);
    const parsed = Course.parse(course);
    return { parsed, report, blocks: parsed.lessons[0]!.blocks as unknown as { type: string; variant: string; style: Record<string, unknown>; content: Record<string, unknown> }[] };
  };

  it("leaves out the heading a plain paragraph no longer shows, and keeps the words as they're set", () => {
    const { blocks } = convert([{ id: "a", type: "text", family: "text", variant: "paragraph", settings: {}, items: [{ id: "ai", heading: old, paragraph: p('<span style="font-size: 20px;"><strong>Congratulations!</strong> You&#39;ve just completed</span>') }] }]);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "text", variant: "paragraph" });
    expect(blocks[0]!.content.heading).toBeUndefined();
    expect(blocks[0]!.content.body).toBe('<p style="text-align: center"><span style="font-size: 20px"><strong>Congratulations!</strong> You\'ve just completed</span></p>');
    // The variants that do show a heading keep it, with where it sits.
    const both = convert([{ id: "a", type: "text", family: "text", variant: "heading paragraph", settings: {}, items: [{ id: "ai", heading: p("Shown"), paragraph: "<p>Body</p>" }] }]).blocks[0]!;
    expect(both).toMatchObject({ variant: "heading-paragraph", content: { heading: "Shown", body: "<p>Body</p>" }, style: { headingAlign: "center" } });
  });

  it("headings keep their alignment, and plain ones stay plain words", () => {
    const { blocks } = convert([heading("a", p("Q&amp;A: a &lt; b")), heading("b", '<p style="text-align: right">End</p>', "subheading"), heading("c", "<p>Start</p>")]);
    expect(blocks.map((b) => [b.content.heading, b.style.headingAlign])).toEqual([["Q&A: a < b", "center"], ["End", "end"], ["Start", undefined]]);
  });

  it("a color most headings share becomes the course's heading color; another color stays on its heading", () => {
    const navy = (t: string) => p(`<strong><span style="color: ${NAVY}; font-size: 36px;">${t}</span></strong>`);
    const { parsed, blocks, report } = convert([heading("a", navy("One")), heading("b", navy("Q&amp;A")), heading("c", `<p><span style="font-size: 36px;"><span style="color: ${NAVY};">Three</span></span></p>`), heading("d", '<p><span style="color: #c00000">Careful</span></p>'), heading("e", "<p>Plain</p>")]);
    expect(parsed.theme.brand.headingColor).toBe("#002b49");
    expect(blocks.map((b) => b.content.heading)).toEqual(["One", "Q&A", "Three", '<span style="color: #c00000">Careful</span>', "Plain"]);
    expect(report.notes?.join()).toContain("#002b49");
    // Half isn't most: nothing changes for the others.
    const half = convert([heading("a", navy("One")), heading("b", navy("Two")), heading("c", "<p>3</p>"), heading("d", "<p>4</p>")]);
    expect(half.parsed.theme.brand.headingColor).toBeUndefined();
    expect(half.blocks[0]!.content.heading).toBe('<span style="color: #002b49">One</span>');
  });

  it("a centered picture smaller than its column keeps its own size", () => {
    const { blocks } = convert([picture("a", 200), picture("b", 1680), picture("c", 900, "hero", { mediaWidth: "2" }), picture("d", 200, "full")]);
    expect(blocks.map((b) => b.content.actualSize)).toEqual([true, undefined, true, undefined]);
  });
});
