import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled, steady } from "./steady.ts";

// Phase 5 step 4: scrollytelling (sticky image follows the step in view; stacks on
// small screens) and interactive video (questions pause playback, requireCorrect,
// hotspots, chapters, end choices). AA in light and dark, by keyboard.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/step4-course.json", import.meta.url), "utf8"));
const clip = readFileSync(new URL("./fixtures/clock.webm", import.meta.url));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, lesson: string, dark = false) {
  await page.route((u) => u.pathname === "/_test/step4.json", (r) => r.fulfill({ json: fixture }));
  // Byte ranges, like a real web server: browsers can't seek a video served without them.
  await page.route((u) => u.pathname === "/_test/clock.webm", (r) => {
    const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers()["range"] ?? "");
    if (!m) return r.fulfill({ body: clip, contentType: "video/webm", headers: { "accept-ranges": "bytes" } });
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : clip.length - 1;
    return r.fulfill({ status: 206, body: clip.subarray(start, end + 1), contentType: "video/webm", headers: { "accept-ranges": "bytes", "content-range": `bytes ${start}-${end}/${clip.length}` } });
  });
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:step4:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/step4.json#/lesson/${lesson}`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
async function axe(page: Page, label: string) {
  // Blocks may still be waiting to reveal (0), but the header and an open overlay must have finished fading in.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          [...document.querySelectorAll(".cf-block__inner")].every((el) => ["0", "1"].includes(getComputedStyle(el).opacity)) &&
          [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-ivideo__overlay")].every((el) => getComputedStyle(el).opacity === "1"),
      ),
    )
    .toBe(true);
  await steady(page);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
const setTime = (page: Page, t: number) => page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement, t) => (v.currentTime = t), t);
const pick = async (page: Page, name: string) => {
  const r = page.getByRole("radio", { name, exact: true });
  await r.focus();
  await r.press("Space");
};

test("scrollytelling: the sticky image follows the step in view", async ({ page }) => {
  await open(page, "l1");
  const side = page.locator('.cf-scrolly[data-variant="side"]');
  await side.scrollIntoViewIfNeeded();
  const activeSrc = () => side.locator(".cf-scrolly__media[data-on] img").getAttribute("src");
  for (const [step, img] of [["b", "laptop"], ["c", "notes"], ["d", "notes"], ["a", "cafe"]] as const) {
    const at = side.locator(`.cf-scrolly__step[data-step="${["a", "b", "c", "d"].indexOf(step)}"]`);
    // (Pictures above still loading can push it off the middle again.)
    await expect.poll(() => at.evaluate((el) => el.scrollIntoView({ block: "center" })).then(activeSrc)).toContain(img);
  }
  // Screen readers get each step's image description in the text.
  await expect(side.locator(".cf-scrolly__step").first().locator(".cf-sr")).toHaveText("Image: A busy café interior");
  await axe(page, "scrollytelling");
});

test("scrollytelling stacks on small screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "l1");
  const side = page.locator('.cf-scrolly[data-variant="side"]');
  await expect(side.locator(".cf-scrolly__pane")).toBeHidden();
  await expect(side.locator(".cf-scrolly__inline img").first()).toBeVisible();
  await axe(page, "scrollytelling mobile");
});

for (const dark of [false, true]) {
  test(`axe: interactive video ${dark ? "dark" : "light"}`, async ({ page }) => {
    await open(page, "l2", dark);
    await page.locator(".cf-ivideo video").waitFor();
    await axe(page, `interactive video ${dark ? "dark" : "light"}`);
  });
  test(`axe: scrollytelling ${dark ? "dark" : "light"}`, async ({ page }) => {
    await open(page, "l1", dark);
    // Through the story step by step (each step reveals as it passes), checking at the start and the end.
    for (const at of [0.25, 0.5, 0.75, 1]) {
      await page.evaluate((f) => window.scrollTo(0, document.documentElement.scrollHeight * f), at);
      await page.waitForTimeout(250);
    }
    await axe(page, `scrollytelling ${dark ? "dark" : "light"}`);
  });
}

test("interactive video: questions pause, hotspots explain, choices branch", async ({ page }) => {
  await open(page, "l2");
  const stage = page.locator(".cf-ivideo__stage");
  await page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => new Promise((ok) => (v.readyState >= 1 ? ok(null) : v.addEventListener("loadedmetadata", () => ok(null)))));

  // Seeking past the question still stops at it; requireCorrect means a wrong answer can't continue.
  await setTime(page, 4);
  const question = stage.getByRole("dialog", { name: "Question" });
  await expect(question).toBeVisible();
  await expect(question.locator(".cf-kc__question")).toBeFocused();
  expect(await page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await pick(page, "A cooking show");
  await question.getByRole("button", { name: "Submit" }).click();
  await expect(question.getByRole("button", { name: /Continue video/ })).toHaveCount(0);
  await axe(page, "video question (wrong)");
  await question.getByRole("button", { name: /Try again/ }).click();
  await pick(page, "A test pattern");
  await question.getByRole("button", { name: "Submit" }).click();
  await question.getByRole("button", { name: /Continue video/ }).click();
  await expect(question).toHaveCount(0);

  // Hotspot: visible between 5 s and 11 s; opening it pauses and explains.
  await page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => v.pause());
  await setTime(page, 6);
  const spot = stage.getByRole("button", { name: "Hotspot: The color bars" });
  await spot.focus();
  await page.keyboard.press("Enter");
  const panel = stage.getByRole("dialog", { name: "The color bars" });
  await expect(panel).toContainText("Engineers use these");
  await axe(page, "video hotspot");
  await panel.getByRole("button", { name: /Resume video/ }).click();
  await expect(panel).toHaveCount(0);

  // Chapters jump; the current chapter is marked.
  await page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => v.pause());
  await page.getByRole("navigation", { name: "Chapters" }).getByRole("button", { name: /Middle/ }).click();
  await expect.poll(() => page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => Math.round(v.currentTime))).toBe(8);
  await expect(page.getByRole("navigation", { name: "Chapters" }).getByRole("button", { name: /Middle/ })).toHaveAttribute("aria-current", "true");

  // The unscored rating question.
  await page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => v.pause());
  await setTime(page, 12.5);
  await expect(question).toBeVisible();
  await pick(page, "4");
  await question.getByRole("button", { name: "Submit" }).click();
  await expect(question.locator(".cf-kc__verdict")).toHaveText("Thanks for your response");
  await question.getByRole("button", { name: /Continue video/ }).click();

  // The end: choices to rewatch or move on.
  await page.locator(".cf-ivideo video").evaluate((v: HTMLVideoElement) => {
    v.currentTime = 19.6;
    v.muted = true;
    return v.play();
  });
  const end = stage.getByRole("dialog", { name: "What next?" });
  await expect(end).toBeVisible({ timeout: 10_000 });
  await axe(page, "video end choices");
  await end.getByRole("button", { name: /Back to the story/ }).click();
  await expect(page.locator(".cf-lesson-header__title")).toHaveText("Scrollytelling");
});
