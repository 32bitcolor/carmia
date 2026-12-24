import { Course, starterBlock } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { validateCourse } from "./index.ts";

describe("validateCourse", () => {
  it("passes the golden sample with no errors", () => {
    const r = validateCourse(Course.parse(golden));
    expect(r.issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.stats.lessons).toBe(4);
    expect(r.stats.knowledgeChecks).toBe(2);
  });

  it("finds accessibility and reference problems", () => {
    const c = Course.parse({
      id: "x",
      title: "Broken",
      lessons: [
        {
          id: "a",
          title: "One",
          blocks: [
            { id: "i", type: "image", content: { image: { src: "/x.jpg" } } },
            { id: "k", type: "knowledge-check", content: { question: "<p>Q</p>", choices: [{ id: "1", text: "<p>a</p>" }, { id: "2", text: "<p>b</p>" }] } },
            { id: "b", type: "button", content: { items: [{ id: "1", label: "Go", action: { kind: "lesson", lessonId: "nope" } }] } },
            { id: "v", type: "video", content: { source: "embed", src: "https://evil.example/v" } },
            { id: "g", type: "continue", content: { requireCorrect: true } },
            { id: "t", type: "text", content: { body: "<p>After</p>" } },
            { id: "c", type: "continue", content: {} },
          ],
        },
        { id: "e", title: "Empty", blocks: [] },
      ],
    });
    const codes = validateCourse(c).issues.map((i) => i.code);
    for (const code of ["alt-missing", "kc-no-answer", "button-lesson", "video-embed", "video-title", "continue-last", "continue-correct", "lesson-empty"]) expect(codes).toContain(code);
    expect(validateCourse(c).ok).toBe(false);
  });
});

describe("questions and quizzes", () => {
  const base = (extra: object) => Course.parse({ id: "c", title: "T", description: "<p>d</p>", lessons: [{ id: "l1", title: "L", blocks: [{ id: "t", type: "text", content: { heading: "H", body: "<p>x</p>" } }] }], ...extra });
  it("points out phrases in another alphabet that aren't marked, once a block", () => {
    const found = (body: string, locale = "en") => validateCourse(Course.parse({ id: "c", title: "T", locale, lessons: [{ id: "l1", title: "L", blocks: [{ id: "t", type: "text", content: { body } }] }] })).issues.filter((i) => i.code === "phrase-language");
    expect(found("<p>Say Здравствуйте, or 你好.</p>")).toMatchObject([{ lessonId: "l1", blockId: "t", severity: "suggestion", message: expect.stringContaining("Здравствуйте") }]);
    expect(found('<p>Say <span lang="ru">Здравствуйте, <strong>друзья</strong></span>.</p>')).toEqual([]);
    expect(found("<p>The angle π, déjà vu, naïve, Σ and Ω.</p>")).toEqual([]);
    expect(found("<p>Здравствуйте</p>", "ru")).toEqual([]);
  });
  it("says when a Continue waits for nothing, and when an item's video has no name or words", () => {
    const codes = (blocks: object[]) => validateCourse(Course.parse({ id: "c", title: "T", lessons: [{ id: "l1", title: "L", blocks }] })).issues.map((i) => i.code).filter((c) => /^(continue-waits|item-video)/.test(c)).sort();
    const gate = (content: object) => ({ id: "g", type: "continue", content });
    const end = { id: "z", type: "text", content: { body: "<p>End</p>" } };
    const acc = (video?: object) => ({ id: "a", type: "accordion", content: { items: [{ id: "1", title: "One", body: "<p>x</p>", ...(video && { video }) }] } });
    expect(codes([{ id: "v", type: "video", content: { source: "embed", src: "https://youtu.be/x", title: "V" } }, gate({ requireCompletion: true }), end])).toEqual(["continue-waits"]);
    expect(codes([acc(), gate({ requireAll: true }), end])).toEqual([]);
    expect(codes([gate({ requireAll: true }), end])).toEqual(["continue-waits"]);
    expect(codes([acc({ source: "file", src: "/v.mp4" })])).toEqual(["item-video-captions", "item-video-title"]);
    expect(codes([acc({ source: "embed", src: "https://youtu.be/x", title: "How it works" })])).toEqual([]);
  });
  it("does the same for titles, which use the course's list of phrases", () => {
    const codes = (over: object) => validateCourse(Course.parse({ id: "c", title: "Say 你好", lessons: [{ id: "l1", title: "L", blocks: [{ id: "t", type: "image", content: { image: { src: "/x.jpg", alt: "你好" } } }] }], ...over })).issues.filter((i) => i.code.startsWith("phrase")).map((i) => `${i.code} ${i.message.slice(0, 6)}`);
    expect(codes({})).toEqual(["phrase-language “你好” i"]);
    expect(codes({ phrases: [{ id: "p", text: "你好", lang: "zh-Hans" }] })).toEqual([]);
    expect(codes({ title: "T", phrases: [{ id: "p", text: "Hygge", lang: "" }] })).toEqual(["phrase-code “Hygge"]);
  });
  it("points out a time limit learners can't extend, and only that", () => {
    const codes = (quiz: object) => validateCourse(base({ lessons: [{ id: "q", title: "Exam", type: "quiz", quiz }] })).issues.map((i) => i.code);
    expect(codes({ timeLimit: 20, moreTime: false })).toContain("quiz-strict-time");
    expect(codes({ timeLimit: 20 })).not.toContain("quiz-strict-time");
    expect(codes({ moreTime: false })).not.toContain("quiz-strict-time");
  });
  it("checks answer keys for every question kind", () => {
    const c = base({});
    c.lessons[0]!.blocks.push(
      { id: "k1", type: "knowledge-check", variant: "default", style: c.lessons[0]!.blocks[0]!.style, content: { kind: "fill-in", question: "<p>Q</p>", answers: [" "], caseSensitive: false, choices: [], pairs: [], sequence: [], feedback: {}, allowRetry: true } } as never,
      { id: "k2", type: "knowledge-check", variant: "default", style: c.lessons[0]!.blocks[0]!.style, content: { kind: "single", question: "<p>Q</p>", bankId: "nope", answers: [], caseSensitive: false, choices: [], pairs: [], sequence: [], feedback: {}, allowRetry: true } } as never,
    );
    const codes = validateCourse(c).issues.map((i) => i.code);
    expect(codes).toContain("fillin-no-answer");
    expect(codes).toContain("kc-bank-missing");
  });
  it("checks quizzes and their bank draws", () => {
    const c = base({
      banks: [{ id: "b", title: "Pool", questions: [{ id: "q", kind: "single", question: "<p>?</p>", choices: [{ id: "a", text: "<p>A</p>", correct: true }, { id: "b", text: "<p>B</p>" }] }] }],
      lessons: [
        { id: "l1", title: "L", blocks: [{ id: "t", type: "text", content: { heading: "H", body: "<p>x</p>" } }] },
        { id: "q1", type: "quiz", title: "Quiz", quiz: { draws: [{ id: "d", bankId: "b", count: 5 }] } },
        { id: "q2", type: "quiz", title: "Empty quiz", quiz: {} },
      ],
    });
    const r = validateCourse(c);
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain("quiz-bank-small");
    expect(codes).toContain("quiz-empty");
    expect(codes).not.toContain("lesson-empty");
  });
});

describe("storytelling blocks, glossary and footnotes", () => {
  it("catches dangling references and misused blocks", () => {
    const img = { src: "/a.jpg", alt: "A" };
    const c = Course.parse({
      id: "s",
      title: "Story",
      glossary: [{ id: "sbi", term: "SBI", definition: "<p>Situation, behavior, impact.</p>" }, { id: "dup", term: "sbi", definition: "" }],
      footnotes: [{ id: "n1", text: "<p>Source.</p>" }, { id: "n2", text: "<p>Never cited.</p>" }],
      lessons: [
        {
          id: "a",
          title: "One",
          blocks: [
            { id: "t", type: "text", content: { body: '<p>Use <a href="#term:sbi">SBI</a><a href="#fn:n1">*</a>, not <a href="#term:nope">this</a><a href="#fn:gone">*</a>.</p>' } },
            { id: "h", type: "hero", content: { heading: "Late hero", cta: { label: "Go", action: { kind: "lesson", lessonId: "zzz" } } } },
            { id: "c", type: "cards", variant: "image", content: { items: [{ id: "1", title: "No picture" }] } },
            { id: "ba", type: "before-after", content: { before: img, after: img } },
          ],
        },
      ],
    });
    const codes = validateCourse(c).issues.map((i) => i.code);
    for (const code of ["term-missing", "footnote-missing", "glossary-definition", "glossary-duplicate", "footnote-unused", "hero-position", "hero-lesson", "cards-image", "cards-one", "before-after-same"]) expect(codes).toContain(code);
    expect(codes.filter((x) => x === "term-missing")).toHaveLength(1);
  });
});

describe("scrollytelling and interactive video", () => {
  it("flags missing media, titles, broken choices and bad hotspot times", () => {
    const c = Course.parse({
      id: "v",
      title: "Video",
      lessons: [
        {
          id: "a",
          title: "One",
          blocks: [
            { id: "s", type: "scrollytelling", content: { steps: [{ id: "1", text: "<p>First</p>" }, { id: "2", text: "" }] } },
            {
              id: "iv",
              type: "interactive-video",
              content: {
                questions: [{ id: "q", time: 3, question: "<p>Q</p>", choices: [{ id: "a", text: "<p>a</p>" }, { id: "b", text: "<p>b</p>" }] }],
                hotspots: [{ id: "h", start: 9, end: 4, x: 0.5, y: 0.5, label: "Bars" }],
                endChoices: [{ id: "e", label: "Next", action: { kind: "lesson", lessonId: "nope" } }],
              },
            },
          ],
        },
      ],
    });
    const codes = validateCourse(c).issues.map((i) => i.code);
    for (const code of ["scrolly-first-image", "scrolly-empty-step", "ivideo-src", "ivideo-title", "ivideo-captions", "kc-no-answer", "ivideo-hotspot-time", "ivideo-lesson"]) expect(codes).toContain(code);
  });
});

describe("custom canvas", () => {
  it("passes the starter and flags titles, lesson links, broken triggers and text on pictures", () => {
    const f = { x: 0, y: 0, w: 50, h: 50 };
    const c = Course.parse({
      id: "cv",
      title: "Canvas",
      lessons: [
        { id: "a", title: "One", blocks: [{ id: "ok", ...starterBlock("canvas") }] },
        {
          id: "b",
          title: "Two",
          blocks: [
            {
              id: "bad",
              type: "canvas",
              content: {
                elements: [
                  { id: "pic", kind: "image", image: { src: "x.jpg", alt: "A view" }, frame: f },
                  { id: "words", kind: "text", text: "<p>Over the picture</p>", frame: { ...f, x: 10, y: 10 } },
                ],
                triggers: [{ id: "t", on: "click", element: "pic", actions: [{ do: "go-to-lesson", lessonId: "nope" }, { do: "hide", target: "gone" }] }],
              },
            },
          ],
        },
      ],
    });
    const issues = validateCourse(c).issues;
    expect(issues.filter((i) => i.blockId === "ok")).toEqual([]);
    const codes = issues.filter((i) => i.blockId === "bad").map((i) => i.code);
    for (const code of ["canvas-title", "canvas-lesson", "canvas-unknown-target", "canvas-text-on-image"]) expect(codes).toContain(code);
  });
});

describe("chart colors", () => {
  it("suggests darker colors when custom chart colors are hard to see", async () => {
    const { validateCourse } = await import("./index.ts");
    const { Course } = await import("@carmia/schema");
    const make = (colors: string[]) =>
      Course.parse({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "chart", variant: "column", content: { labels: ["A", "B"], series: [{ id: "s", name: "S", values: [1, 2] }], colors } }] }] });
    expect(validateCourse(make(["#ffd400", "#1f4e79"])).issues.filter((i) => i.code === "chart-color-contrast").map((i) => i.message)[0]).toMatch(/#ffd400 is hard to see/);
    expect(validateCourse(make(["#1f4e79", "#7a1f00"])).issues.some((i) => i.code === "chart-color-contrast")).toBe(false);
  });
});

describe("block backgrounds", () => {
  it("checks chart colors against a custom background, and flags a thin color over a background image", async () => {
    const { validateCourse } = await import("./index.ts");
    const { Course } = await import("@carmia/schema");
    const chart = (background: string) =>
      Course.parse({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "chart", variant: "column", style: { background }, content: { labels: ["A"], series: [{ id: "s", name: "S", values: [1] }], colors: ["#1f4e79"] } }] }] });
    expect(validateCourse(chart("#123456")).issues.some((i) => i.code === "chart-color-contrast")).toBe(true);
    expect(validateCourse(chart("#fffbe6")).issues.some((i) => i.code === "chart-color-contrast")).toBe(false);
    const img = (overlayOpacity?: number) =>
      Course.parse({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "text", variant: "paragraph", style: { backgroundImage: { src: "a.jpg", decorative: true }, ...(overlayOpacity !== undefined && { overlayOpacity }) }, content: { body: "<p>Hi</p>" } }] }] });
    expect(validateCourse(img(0.4)).issues.find((i) => i.code === "background-image-legibility")?.message).toMatch(/40%/);
    expect(validateCourse(img()).issues.some((i) => i.code === "background-image-legibility")).toBe(false);
  });
});

describe("narration", () => {
  it("warns when block narration has no transcript", async () => {
    const { validateCourse } = await import("./index.ts");
    const { Course } = await import("@carmia/schema");
    const make = (transcript?: string) =>
      Course.parse({ id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "text", variant: "paragraph", narration: { src: "/assets/a.mp3", ...(transcript && { transcript }) }, content: { body: "<p>Hi</p>" } }] }] });
    expect(validateCourse(make()).issues.some((i) => i.code === "narration-transcript")).toBe(true);
    expect(validateCourse(make("<p>Hi</p>")).issues.some((i) => i.code === "narration-transcript")).toBe(false);
  });
});

describe("microlearning", () => {
  it("warns when a microlearning has lessons that won't show", async () => {
    const { validateCourse } = await import("./index.ts");
    const { Course } = await import("@carmia/schema");
    const l = (id: string) => ({ id, title: id, blocks: [{ id: `b${id}`, type: "text", variant: "paragraph", content: { body: "<p>Hi</p>" } }] });
    const make = (n: number) => Course.parse({ id: "c", title: "T", format: "microlearning", lessons: Array.from({ length: n }, (_, i) => l(`l${i}`)) });
    expect(validateCourse(make(2)).issues.some((i) => i.code === "micro-lessons")).toBe(true);
    expect(validateCourse(make(1)).issues.some((i) => i.code === "micro-lessons")).toBe(false);
  });

  it("checks a Storyline block decides the result when tracking says so", () => {
    const sl = { id: "s1", type: "storyline", content: { title: "Sim", package: { src: "/storyline/0123456789abcdef01234567/index_lms.html", name: "sim.zip" } } };
    const codes = (tracking: object, blocks: object[]) => validateCourse(Course.parse({ id: "x", title: "T", tracking, lessons: [{ id: "a", title: "A", blocks }] })).issues.map((i) => i.code);
    expect(codes({ completeBy: "storyline" }, [])).toContain("tracking-storyline-missing");
    expect(codes({ completeBy: "storyline", storylineBlockId: "old" }, [sl])).toContain("tracking-storyline-gone");
    const ok = codes({ completeBy: "storyline", storylineBlockId: "s1" }, [sl]);
    expect(ok).not.toContain("tracking-storyline-missing");
    expect(ok).not.toContain("tracking-storyline-gone");
  });
});

describe("Training Deck checks", () => {
  const long = Array.from({ length: 160 }, (_, i) => `word${i}`).join(" ");
  const deck = (blocks: unknown[]) => Course.parse({ id: "d", title: "Deck", format: "deck", lessons: [{ id: "l1", title: "One", blocks }] });
  it("flags a slide with too much text, counting joined blocks together", () => {
    const short = { id: "a", type: "text", variant: "paragraph", content: { body: "<p>Short.</p>" } };
    expect(validateCourse(deck([short])).issues.some((i) => i.code === "deck-slide-long")).toBe(false);
    const { issues } = validateCourse(deck([short, { id: "b", type: "text", variant: "paragraph", content: { body: `<p>${long}</p>` } }]));
    const hit = issues.find((i) => i.code === "deck-slide-long");
    expect(hit?.blockId).toBe("b");
    expect(hit?.message).toMatch(/^Slide 3 has about 160 words/);
    const { issues: joined } = validateCourse(deck([{ ...short, style: { joinNext: true }, content: { body: `<p>${long.slice(0, 500)}</p>` } }, { id: "c", type: "text", variant: "paragraph", content: { body: `<p>${long.slice(0, 500)}</p>` } }]));
    expect(joined.find((i) => i.code === "deck-slide-long")?.blockId).toBe("a");
  });
  it("suggests removing Continue blocks", () => {
    const { issues } = validateCourse(deck([{ id: "a", type: "text", variant: "paragraph", content: { body: "<p>Hi.</p>" } }, { id: "g", type: "continue", variant: "button", content: { label: "Continue" } }]));
    expect(issues.find((i) => i.code === "deck-continue")?.blockId).toBe("g");
  });
});

describe("empty text is judged by what the layout shows", () => {
  const check = (blocks: object[]) => validateCourse(Course.parse({ id: "c", title: "T", description: "<p>d</p>", lessons: [{ id: "l1", title: "L", blocks: blocks.map((b, i) => ({ id: `b${i}`, ...b })) }] })).issues.filter((i) => /empty|matching/.test(i.code)).map((i) => `${i.severity} ${i.code}`);
  const text = (variant: string, content: object) => check([{ type: "text", variant, content }]);
  it("a heading or subheading on its own needs no body", () => {
    expect(text("heading", { heading: "Query all installed apps" })).toEqual([]);
    expect(text("subheading", { heading: "MacOS" })).toEqual([]);
    expect(text("subheading", { heading: "<strong>MacOS</strong>", body: "" })).toEqual([]);
    expect(text("paragraph", { body: "<p>Words</p>" })).toEqual([]);
    expect(text("columns", { columns: ["<p>One</p>", ""] })).toEqual([]);
    expect(text("columns", { columns: ["", ""], columnImages: [{ image: { src: "/a.png", alt: "A" } }, {}] })).toEqual([]);
    expect(text("columns", { body: "<p>Shown instead</p>" })).toEqual([]);
  });
  it("one with nothing in it is an error, whatever its layout", () => {
    for (const v of ["paragraph", "heading-paragraph", "heading", "columns", "subheading-paragraph", "subheading"]) expect(text(v, { heading: "<p></p>", body: "<p>&nbsp;</p>" }), v).toEqual(["error text-empty"]);
    // Words the layout doesn't show don't count.
    expect(text("heading", { body: "<p>Never shown</p>" })).toEqual(["error text-empty"]);
    expect(text("paragraph", { heading: "Never shown" })).toEqual(["error text-empty"]);
  });
  it("half of one isn't a reason not to publish", () => {
    expect(text("heading-paragraph", { heading: "Only this" })).toEqual(["suggestion body-empty"]);
    expect(text("subheading-paragraph", { body: "<p>Only this</p>" })).toEqual(["warning heading-empty"]);
  });
  it("a picture, a video or sound is content too", () => {
    const item = (extra: object) => ({ title: "One", body: "", ...extra });
    const items = [item({ id: "1", media: { src: "/a.png", alt: "A" } }), item({ id: "2", video: { src: "https://youtu.be/x", title: "V" } }), item({ id: "3", narration: { src: "/a.mp3", transcript: "<p>t</p>" } })];
    for (const type of ["accordion", "tabs", "process"]) {
      expect(check([{ type, content: { items } }]), type).toEqual([]);
      expect(check([{ type, content: { items: [...items, item({ id: "4" })] } }]), type).toEqual(["warning item-empty"]);
    }
    const pair = (id: string, extra: object) => ({ id, prompt: "", match: "Cat", ...extra });
    const match = (pairs: object[]) => check([{ type: "knowledge-check", content: { kind: "matching", question: "<p>Match</p>", pairs } }]);
    expect(match([pair("1", { image: { src: "/cat.png", alt: "A cat" } }), pair("2", { prompt: "Dog" })])).toEqual([]);
    expect(match([pair("1", {}), pair("2", { prompt: "Dog" })])).toEqual(["error matching-empty"]);
  });
});
