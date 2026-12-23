import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Settings a Rise author expects on each block: tries and revealed answers on a knowledge check, a Continue that waits
// for everything above it, heading levels, and videos inside items.
const choices = [
  { id: "a", text: "<p>Wrong one</p>" },
  { id: "b", text: "<p>Right one</p>", correct: true },
];
const kc = (id: string, over: object = {}) => ({ id, type: "knowledge-check", content: { question: "<p>Which?</p>", choices, ...over } });
const cont = (id: string, content: object) => ({ id, type: "continue", content: { label: "Continue", ...content } });
const text = (id: string, body: string) => ({ id, type: "text", content: { body: `<p>${body}</p>` } });
const items = [{ id: "1", title: "First", body: "<p>One.</p>" }, { id: "2", title: "Second", body: "<p>Two.</p>" }];
const video = { source: "file", src: "/golden/sbi-intro.mp4", title: "A short clip", captions: [{ id: "c", src: "/golden/sbi-intro.vtt", label: "English", lang: "en" }], transcript: "<p>What it says.</p>" };

async function open(page: Page, blocks: object[]) {
  const course = { id: "bs", title: "Settings", lessons: [{ id: "l1", title: "One", blocks }, { id: "l2", title: "Two", blocks: [] }] };
  await page.route((u) => u.pathname === "/_test/bs.json", (r) => r.fulfill({ json: course }));
  await page.route(/youtube/, (r) => r.fulfill({ contentType: "text/html", body: "<!doctype html><html lang=en><title>Video</title><main><h1>Video</h1></main>" }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/bs.json#/lesson/l1");
  await page.locator(".cf-lesson-header__title").waitFor();
}
const answer = async (page: Page, words: string) => {
  await page.locator(".cf-choice", { hasText: words }).click();
  await page.getByRole("button", { name: "Submit" }).click();
};
const axe = async (page: Page) => (await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze())).violations.map((v) => v.id);

test("a knowledge check with two tries more, then the answer", async ({ page }) => {
  await open(page, [kc("k", { retries: 2 })]);
  const right = page.locator(".cf-choice[data-state='correct']");
  const again = page.getByRole("button", { name: "Try again" });
  await answer(page, "Wrong one");
  await expect(page.locator(".cf-kc__tries")).toHaveText("2 attempts left");
  await expect(right).toHaveCount(0);
  await again.click();
  await answer(page, "Wrong one");
  await expect(page.locator(".cf-kc__tries")).toHaveText("1 attempt left");
  await again.click();
  await answer(page, "Wrong one");
  await expect(page.locator(".cf-kc__tries")).toHaveText("No attempts left");
  await expect(again).toHaveCount(0);
  await expect(right).toHaveCount(1);
});

test("what learners see after answering: straight away, only their own, or nothing", async ({ page }) => {
  await open(page, [kc("k", { answerReveal: "all", colors: { correct: "#99ffcc", incorrect: "#ffcccc" } })]);
  await answer(page, "Wrong one");
  await expect(page.locator(".cf-choice[data-state='correct']")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  // Pale author colors are made readable.
  await expect(page.locator(".cf-kc")).toHaveAttribute("data-answer-colors", "");
  expect(await axe(page)).toEqual([]);

  await open(page, [kc("k", { answerReveal: "selected", allowRetry: false })]);
  await page.reload();
  await answer(page, "Wrong one");
  await expect(page.locator(".cf-choice[data-state='correct']")).toHaveCount(0);
  await expect(page.locator(".cf-choice[data-state='incorrect']")).toHaveCount(1);

  await open(page, [kc("k", { answerReveal: "none", allowRetry: false })]);
  await page.reload();
  await answer(page, "Wrong one");
  await expect(page.locator(".cf-kc")).toHaveAttribute("data-result", "incorrect");
  await expect(page.locator(".cf-choice[data-state='correct'], .cf-choice[data-state='incorrect']")).toHaveCount(0);
});

test("a limit on tries gives way when a Continue needs the right answer", async ({ page }) => {
  await open(page, [kc("k", { retries: 1 }), cont("g", { requireCorrect: true }), text("z", "After.")]);
  for (let i = 0; i < 3; i++) {
    await answer(page, "Wrong one");
    await page.getByRole("button", { name: "Try again" }).click();
  }
  await answer(page, "Right one");
  await page.locator(".cf-btn--continue").click();
  await expect(page.getByText("After.")).toBeVisible();
});

test("a Continue can wait for every activity above, and counts what's left", async ({ page }) => {
  await open(page, [
    { id: "acc", type: "accordion", content: { items } },
    cont("g1", {}),
    text("t", "Between."),
    { id: "yt", type: "video", content: { source: "embed", src: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", title: "Not counted" } },
    kc("k"),
    cont("g2", { requireAll: true }),
    text("z", "After it all."),
  ]);
  // The first Continue waits for nothing: the accordion can be skipped here, but not at the next.
  await page.locator(".cf-btn--continue").click();
  const gate = page.locator(".cf-btn--continue");
  const hint = page.locator(".cf-continue__hint");
  await expect(gate).toBeDisabled();
  await expect(hint).toHaveText("Complete 2 more activities above to continue.");
  expect(await axe(page)).toEqual([]);
  await answer(page, "Wrong one");
  await expect(hint).toHaveText("Complete 1 more activity above to continue.");
  for (const n of ["First", "Second"]) await page.getByRole("button", { name: n }).click();
  await expect(gate).toBeEnabled();
  await gate.click();
  await expect(page.getByText("After it all.")).toBeVisible();
});

test("a Continue waits for an uploaded video to be played, but not for one that can't play", async ({ page }) => {
  await open(page, [{ id: "v", type: "video", content: video }, cont("g", { requireCompletion: true }), text("z", "After.")]);
  const gate = page.locator(".cf-btn--continue");
  await expect(gate).toBeDisabled();
  await page.locator("video").evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    if (!Number.isFinite(v.duration)) await new Promise((r) => v.addEventListener("loadedmetadata", r, { once: true }));
    v.currentTime = v.duration - 0.3;
    await v.play();
  });
  await expect(gate).toBeEnabled({ timeout: 10_000 });

  await open(page, [{ id: "v", type: "video", content: { ...video, src: "/golden/not-there.mp4", captions: [] } }, cont("g", { requireCompletion: true }), text("z", "After.")]);
  await page.reload();
  await expect(gate).toBeEnabled({ timeout: 10_000 });
});

test("heading levels change the outline, not the look", async ({ page }) => {
  const blocks = (over: object) => [
    { id: "a", type: "accordion", content: { items, ...over } },
    { id: "p", type: "process", content: { items, ...over } },
    { id: "s", type: "process", variant: "slides", content: { items, ...over } },
    { id: "c", type: "chart", variant: "column", content: { title: "Sales", labels: ["A"], series: [{ id: "1", name: "S", values: [1] }], ...over } },
  ];
  const look = () => page.locator(".cf-acc__heading, .cf-process__title, .cf-slides__title, .cf-chart__title").evaluateAll((els) => els.map((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight, getComputedStyle(e).marginTop, e.getBoundingClientRect().height].join()));
  await open(page, blocks({}));
  await page.locator(".cf-chart__title").waitFor();
  const before = await look();
  await expect(page.getByRole("heading", { level: 4 })).toHaveCount(0);
  await open(page, blocks({ headingLevel: "h4" }));
  await page.reload();
  await page.locator("h4.cf-chart__title").waitFor();
  await expect(page.getByRole("heading", { level: 4 })).toHaveCount(6);
  expect(await look()).toEqual(before);
});

test("videos inside an accordion, tabs, a process and a marker", async ({ page }) => {
  const withVideo = [{ ...items[0], video }, items[1]];
  await open(page, [
    { id: "a", type: "accordion", content: { items: withVideo } },
    { id: "t", type: "tabs", content: { items: withVideo } },
    { id: "p", type: "process", content: { items: withVideo } },
    { id: "s", type: "process", variant: "slides", content: { items: withVideo } },
    { id: "l", type: "labeled-graphic", content: { image: { src: "/golden/desk.jpg", alt: "A desk" }, markers: [{ id: "m", x: 0.5, y: 0.3, title: "Lamp", body: "<p>Bright.</p>", video }] } },
  ]);
  await page.getByRole("button", { name: "First" }).click();
  await page.locator(".cf-hotspot").click();
  for (const type of ["accordion", "tabs", "labeled-graphic"]) await expect(page.locator(`[data-cf-block="${type}"] video[aria-label="A short clip"]`)).toBeVisible();
  await expect(page.locator('[data-cf-block="process"] video')).toHaveCount(2);
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    // The menu folds away a moment after the window narrows.
    const over = () => page.locator("video").evaluateAll((vs) => vs.map((v) => v.getBoundingClientRect()).filter((r) => r.left < 0 || r.right > innerWidth + 1 || r.width < 150).map((r) => [r.left, r.right, r.width].map(Math.round).join()));
    await expect.poll(over, { message: `at ${width}` }).toEqual([]);
  }
  expect(await axe(page)).toEqual([]);
});
