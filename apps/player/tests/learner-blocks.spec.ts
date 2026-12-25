// Blocks a learner works with that no other spec takes from start to finish: interactive video, a comparison of two
// pictures, an author's own activity, Storyline content and a file to download. Each one that can be finished
// opens the Continue gate after it.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const clip = readFileSync(new URL("./fixtures/clock.webm", import.meta.url));

async function open(page: Page, blocks: unknown[], width = 1280) {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route((u) => u.pathname === "/_test/clock.webm", (r) => {
    const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers()["range"] ?? "");
    if (!m) return r.fulfill({ body: clip, contentType: "video/webm", headers: { "accept-ranges": "bytes" } });
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : clip.length - 1;
    return r.fulfill({ status: 206, body: clip.subarray(start, end + 1), contentType: "video/webm", headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${clip.length}` } });
  });
  const course = { schemaVersion: 1, id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks }] };
  await page.route((u) => u.pathname === "/_test/learn.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
  await page.goto("/?src=/_test/learn.json#/lesson/l");
  await page.locator("[data-cf-block]").first().waitFor();
}
const gate = { id: "g", type: "continue", content: { label: "Go on", requireCompletion: true } };
const after = { id: "after", type: "text", content: { body: "<p>Behind the gate</p>" } };
const question = (time: number, more = {}) => ({ id: `q${time}`, time, kind: "single", question: "Which one?", choices: [{ id: "a", text: "This one", correct: true }, { id: "b", text: "That one", correct: false }], ...more });
const film = (content: object) => ({ id: "v", type: "interactive-video", content: { src: "/_test/clock.webm", title: "Clock", ...content } });
const video = (page: Page) => page.locator("#block-v video");
/** Muted (browsers block sound without a click) and from just before a moment. */
const playFrom = (page: Page, back: number) =>
  video(page).evaluate(async (el, back) => {
    const v = el as HTMLVideoElement;
    v.muted = true;
    if (!v.duration) await new Promise((r) => v.addEventListener("loadedmetadata", r, { once: true }));
    v.currentTime = Math.max(0, v.duration - back);
    await v.play();
  }, back);
const duration = (page: Page) =>
  video(page).evaluate(async (el) => {
    const v = el as HTMLVideoElement;
    if (!v.duration) await new Promise((r) => v.addEventListener("loadedmetadata", r, { once: true }));
    return v.duration;
  });
async function answer(page: Page, choice = "This one") {
  await page.locator(".cf-ivideo__panel").getByText(choice, { exact: true }).click();
  await page.getByRole("button", { name: "Submit" }).click();
}
const opened = async (page: Page) => {
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByText("Behind the gate")).toBeVisible();
};

for (const width of [390, 1280])
  test(`interactive video at ${width}px: it stops for the question, wants the right answer, and finishes`, async ({ page }) => {
    await open(page, [film({ questions: [question(0.4, { requireCorrect: true })] }), gate, after], width);
    await expect(page.getByRole("button", { name: "Go on" })).toBeDisabled();
    await playFrom(page, 1e6);
    const panel = page.locator(".cf-ivideo__panel");
    await expect(panel).toBeVisible();
    expect(await video(page).evaluate((v) => (v as HTMLVideoElement).paused)).toBe(true);
    // All of the question can be reached: nothing cut off by the picture's edge.
    const [stage, box] = [(await page.locator(".cf-ivideo__stage").boundingBox())!, (await panel.boundingBox())!];
    expect(box.y).toBeGreaterThanOrEqual(stage.y);
    expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height + 1);
    await answer(page, "That one");
    await expect(page.getByRole("button", { name: "Continue video" })).toHaveCount(0);
    await page.getByRole("button", { name: "Try again" }).click();
    await answer(page);
    await page.getByRole("button", { name: "Continue video" }).click();
    await expect(panel).toHaveCount(0);
    await playFrom(page, 0.5);
    await opened(page);
  });

test("a question timed after the video ends is asked at the end, so the block can still be finished", async ({ page }) => {
  await open(page, [film({ questions: [question(500), question(600)] }), gate, after]);
  await playFrom(page, 0.5);
  await expect(page.locator(".cf-ivideo__panel")).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await answer(page);
    await page.getByRole("button", { name: "Continue video" }).click();
  }
  await expect(page.locator(".cf-ivideo__panel")).toHaveCount(0);
  // Nothing is left to play: it doesn't start over.
  await page.waitForTimeout(400);
  expect(await video(page).evaluate((v) => (v as HTMLVideoElement).paused || (v as HTMLVideoElement).ended)).toBe(true);
  await opened(page);
});

test("a question that comes up in full screen brings the learner back to where it can be seen", async ({ page }) => {
  await open(page, [film({ questions: [question(0.6)] })]);
  // Headless browsers don't all have a screen to fill: stand in for the browser's part and see that it's asked to leave.
  await video(page).evaluate((v) => {
    let full: Element | null = v;
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => full });
    document.exitFullscreen = async () => { full = null; };
  });
  await playFrom(page, 1e6);
  await expect(page.locator(".cf-ivideo__panel")).toBeVisible();
  expect(await page.evaluate(() => document.fullscreenElement)).toBeNull();
});

test("interactive video: chapters jump, and a marker opens and goes back to the video", async ({ page }) => {
  await open(page, [film({ chapters: [{ id: "c1", time: 0, title: "Start" }, { id: "c2", time: 1, title: "Later" }], hotspots: [{ id: "h", start: 0, end: 999, x: 0.5, y: 0.4, label: "The hand", body: "<p>It moves.</p>" }] })]);
  await duration(page);
  await video(page).evaluate((v) => { (v as HTMLVideoElement).muted = true; });
  await page.getByRole("button", { name: /Later/ }).click();
  await expect.poll(() => video(page).evaluate((v) => (v as HTMLVideoElement).currentTime)).toBeGreaterThanOrEqual(0.95);
  await page.getByRole("button", { name: /The hand/ }).click();
  await expect(page.getByText("It moves.")).toBeVisible();
  await page.getByRole("button", { name: "Resume video" }).click();
  await expect(page.getByText("It moves.")).toHaveCount(0);
});

const picture = (c: string) => ({ src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="${c}"/></svg>`)}`, alt: `A ${c} wall` });
const pair = (id: string, variant: string) => ({ id, type: "before-after", variant, content: { before: picture("teal"), after: picture("orange"), beforeLabel: "Old", afterLabel: "New" } });

for (const width of [390, 1280])
  test(`before and after at ${width}px: drag, arrow keys, and the switch`, async ({ page }) => {
    await open(page, [pair("s", "slider"), pair("t", "toggle")], width);
    const range = page.locator("#block-s input[type=range]");
    const box = (await range.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => Number(await range.inputValue())).toBeGreaterThan(70);
    // The line is where the pointer let go, not only the number.
    const line = page.locator("#block-s .cf-ba__divider");
    await expect.poll(async () => { const at = (await line.boundingBox())!; return Math.abs(at.x + at.width / 2 - (box.x + box.width * 0.8)); }).toBeLessThan(26);
    const was = Number(await range.inputValue());
    await range.press("ArrowLeft");
    expect(Number(await range.inputValue())).toBe(was - 1);
    await page.locator("#block-t").getByRole("button", { name: "New" }).click();
    await expect(page.locator("#block-t").getByRole("button", { name: "New" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#block-t .cf-ba__stage")).toHaveAttribute("data-showing", "after");
  });

test("an author's own activity runs, asks for its height, and opens the gate when it says it's done", async ({ page }) => {
  await open(page, [{ id: "k", type: "code-block", content: { title: "Counter", height: 200, html: "<button id=b>Finish</button>", css: "", js: "b.onclick=()=>{parent.postMessage({type:'resize',height:320},'*');parent.postMessage({type:'complete'},'*')}" } }, gate, after]);
  await expect(page.getByRole("button", { name: "Go on" })).toBeDisabled();
  await page.frameLocator('iframe[title="Counter"]').getByRole("button", { name: "Finish" }).click();
  await expect(page.locator('iframe[title="Counter"]')).toHaveCSS("height", "320px");
  await opened(page);
});

test("Storyline content runs in its frame, and passing it opens the gate", async ({ page }) => {
  const said = JSON.stringify({ type: "cf-storyline-result", completed: true, success: "passed", score: 90 });
  await page.route((u) => u.pathname === "/storyline/abc/story.html", (r) => r.fulfill({ contentType: "text/html", body: `<button id="b">Pass</button><script>b.onclick=()=>parent.postMessage(${said},"*")</script>` }));
  await open(page, [{ id: "y", type: "storyline", content: { package: { src: "/storyline/abc/story.html", name: "story.zip" }, title: "Practice" } }, gate, after]);
  await expect(page.getByRole("button", { name: "Go on" })).toBeDisabled();
  await page.frameLocator('iframe[title="Practice"]').getByRole("button", { name: "Pass" }).click();
  await opened(page);
});

for (const width of [390, 1280])
  test(`a file to download at ${width}px: its name, size and a working button`, async ({ page }) => {
    await page.route((u) => u.pathname === "/_test/job-aid.pdf", (r) => r.fulfill({ contentType: "application/pdf", body: "%PDF-1.4" }));
    await open(page, [{ id: "f", type: "attachment", content: { file: { src: "/_test/job-aid.pdf", name: "Opening the shop, a checklist for the whole team.pdf", size: 482_000 }, description: "<p>Print it.</p>" } }], width);
    await expect(page.locator(".cf-attachment__meta")).toHaveText("PDF · 471 KB");
    const got = page.waitForEvent("download");
    await page.getByRole("link", { name: /Download/ }).click();
    // (WebKit on Linux writes spaces as underscores.)
    expect((await got).suggestedFilename().replaceAll("_", " ")).toBe("Opening the shop, a checklist for the whole team.pdf");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
