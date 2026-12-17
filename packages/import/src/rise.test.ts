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
    expect(b.map((x) => `${x.type}:${x.variant}`)).toEqual(["image:image-text", "text:subheading", "note:info", "table:default", "embed:default", "video:default", "embed:default", "button:single", "labeled-graphic:numbered", "divider:spacer", "gallery:grid-2", "list:bulleted"]);
  });
  it("turns large-type first lines into headings and cleans rich text", () => {
    expect(b[0]!.content).toMatchObject({ heading: "Big title", body: "<p>Intro body.</p>", imageSide: "right", image: { src: "media:rise-Hero_Shot.png", width: 760 } });
    // Custom Rise colours are kept exactly (text on them is contrast-solved by the theme).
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
    await expect(importFile("storyline.zip", other)).rejects.toThrow(/not one CourseForge can read/);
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
    expect(b[0]!.content.colors).toEqual(["#ff631e", "#eb524d"]);
    expect(b[1]!.content.colors).toBeUndefined(); // no colours in Rise: the theme's are used
    expect(b[2]!.content.colors).toEqual(["#1f77b4", "#ff7f0e"]);
    expect(b[1]!.content).toMatchObject({ labels: ["Mon", "Tue", "Wed"], series: [{ name: "Value", values: [5, 8, 0] }] });
    expect(b[3]!.content.categories.map((c: { title: string }) => c.title)).toEqual(["Fruit", "Vegetable"]);
    const cat = (t: string) => b[3]!.content.categories.find((c: { title: string }) => c.title === t).id;
    expect(b[3]!.content.items.map((i: { text: string; categoryId: string }) => [i.text, i.categoryId])).toEqual([["Apple", cat("Fruit")], ["Carrot", cat("Vegetable")], ["Pear", cat("Fruit")]]);
    expect(b[5]!.content.html).toBe("<p>Custom widget</p>");
    // A real Rise survey export (all six question types), not a guess.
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
    expect(Object.keys(sc.characters[0].images).sort()).toEqual(["concerned", "happy", "neutral", "surprised", "upset"]);
    expect(welcome).toMatchObject({ label: "Front desk · Welcome", background: { src: "media:rise-lobby.jpg" }, emotion: "neutral", choices: [{ text: "Continue", next: ask.id }] });
    expect(welcome.text).toBe("<p><strong>Welcome</strong></p><p>A guest arrives.</p>");
    expect(ask.emotion).toBe("concerned");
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
  it("white is the page, Rise's grey is the subtle surface, any other colour is kept exactly", () => {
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
  it("lesson headers: custom colour and size", () => {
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
    // Its cover is the top of the page: Accent → a full-screen brand-colour header.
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
    expect(b.map((x) => `${x.type}:${x.variant}`)).toEqual(["statement:band", "quote:on-image", "image:centered", "image:banner", "image:text-on-image", "gallery:carousel", "flashcards:stack", "accordion:default"]);
    expect(b[1]!.content).toMatchObject({ name: "Jo Park", avatar: { src: "media:rise-lobby.jpg" }, image: { src: "media:rise-1_full.png" } });
    expect(b[4]!.content).toMatchObject({ heading: "Over" });
    expect(b[5]!.content.items).toHaveLength(2);
    expect(b[5]!.content.items[1].caption).toBe("Two");
  });
});

describe("Rise parity details (Dec 2026)", () => {
  it("keeps timeline dates, flashcard back media and side types, and marker media/icons", async () => {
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
    expect(card.back.image).toBeTruthy();
    const marker = (blocks.find((x) => x.type === "labeled-graphic")!.content.markers as { icon?: string; media?: unknown }[])[0]!;
    expect(marker.icon).toBe("info");
    expect(marker.media).toBeTruthy();
  });
});

describe("Rise parity review (2026-12-09)", () => {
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

describe("Rise knowledge checks whose correct / corrects hold answer text (seen in a real course)", () => {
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
