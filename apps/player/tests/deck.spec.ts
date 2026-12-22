import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Training Deck (format "deck"): one slide per block at 16:9, keyboard and swipe navigation, the slide list,
// the presenter window (notes, next slide, timer) following the deck, progress, and the print layout.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const fixture = JSON.parse(readFileSync(new URL("./fixtures/deck-course.json", import.meta.url), "utf8"));

async function open(page: Page, hash = "", course = fixture) {
  // On the context, so the presenter window (a popup) gets the course too.
  await page.context().route((u) => u.pathname === "/_test/deck.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto(`/?src=/_test/deck.json${hash}`);
  await expect(page.locator(".cf-deck")).toBeVisible();
}
const slide = (page: Page) => page.locator(".cf-deck__stage .cf-slide");
const count = (page: Page) => page.locator(".cf-deck__bar .cf-deck__count");

test("slides: a title slide, one per block, joinNext shares a slide, Continue is ignored, sections and the quiz", async ({ page }) => {
  await open(page);
  await expect(count(page)).toHaveText("1 / 9");
  await expect(page.getByRole("heading", { level: 1, name: "Running a five-minute stand-up" })).toBeVisible();
  await expect(slide(page)).toHaveAttribute("aria-roledescription", "slide");
  await expect(slide(page)).toHaveAttribute("aria-label", "Slide 1 of 9");
  // 16:9 at any window size.
  const box = (await slide(page).boundingBox())!;
  expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.01);
  await page.keyboard.press("ArrowRight");
  await expect(slide(page).getByText("Five minutes a day keeps")).toBeVisible();
  await expect(page).toHaveURL(/#\/slide\/2$/);
  await page.keyboard.press("End");
  await expect(count(page)).toHaveText("9 / 9");
  await expect(slide(page).getByRole("button", { name: "Start quiz" })).toBeVisible();
  await page.keyboard.press("Home");
  await expect(count(page)).toHaveText("1 / 9");
  await page.goto(page.url().replace(/#.*$/, "#/slide/5"));
  await expect(slide(page).getByText("Three questions, one minute each")).toBeVisible();
  await expect(slide(page).getByText("What's in your way?")).toBeVisible(); // joined with the heading
  await expect(slide(page).locator(".cf-continue, .cf-btn--continue")).toHaveCount(0);
  await page.getByRole("button", { name: "Next slide" }).click();
  await expect(slide(page).getByText("Before the meeting")).toBeVisible();
  // A section slide for a lesson with no blocks.
  await page.goto(page.url().replace(/#.*$/, "#/slide/4"));
  await expect(slide(page).getByRole("heading", { name: "How to run one" })).toBeVisible();
});

test("the slide list jumps anywhere and gives focus back; Escape closes it", async ({ page }) => {
  await open(page);
  const btn = page.getByRole("button", { name: "All slides" });
  await btn.click();
  const dialog = page.getByRole("dialog", { name: "All slides" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^1 Running a five-minute/ })).toBeFocused();
  expect((await settled(() => new AxeBuilder({ page }).withTags(TAGS).include(".cf-deck-overview").analyze())).violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole("button", { name: /When it goes wrong/ }).click();
  await expect(dialog).toBeHidden();
  await expect(count(page)).toHaveText("8 / 9");
  await expect(slide(page)).toBeFocused();
  await btn.click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(btn).toBeFocused();
});

test("keys that belong to a control stay with it; screen readers hear the slide", async ({ page }) => {
  await open(page, "#/slide/9");
  await slide(page).getByRole("button", { name: "Start quiz" }).click();
  const choice = slide(page).getByRole("radio").first();
  await choice.focus();
  await page.keyboard.press("ArrowRight");
  await expect(count(page)).toHaveText("9 / 9");
  await page.getByRole("button", { name: "Previous slide" }).click();
  await expect(page.locator(".cf-deck [aria-live=polite]")).toHaveText(/Slide 8 of 9: When it goes wrong/);
});

test("progress: a lesson is done after its last slide; the deck resumes where the learner was", async ({ page }) => {
  await open(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  const state = await page.evaluate(() => JSON.parse(localStorage.getItem("cf:deck-fixture:progress") ?? "{}"));
  expect(state.done).toEqual(expect.arrayContaining(["why"]));
  expect(state.done).not.toContain("how2");
  await page.goto(page.url().replace(/#.*$/, ""));
  await expect(count(page)).toHaveText("4 / 9"); // the "How to run one" section
});

test("presenter view: notes, the next slide and a timer, in step with the deck both ways", async ({ page, context }) => {
  await open(page, "#/slide/2");
  const [presenter] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Presenter view" }).click()]);
  await presenter.waitForLoadState();
  await expect(presenter.locator(".cf-presenter")).toBeVisible();
  await expect(presenter.getByText("Open with a question")).toBeVisible();
  await expect(presenter.locator(".cf-presenter__next")).toContainText("What changed for teams that tried it");
  await expect(presenter.getByRole("timer")).toHaveText(/^00:0\d$/);
  // The deck drives the presenter view…
  await page.keyboard.press("ArrowRight");
  await expect(presenter.getByText("These are from our pilot")).toBeVisible();
  // …and the presenter view drives the deck.
  await presenter.getByRole("button", { name: "Next slide" }).click();
  await expect(count(page)).toHaveText("4 / 9");
  await expect(presenter.getByText("No notes for this slide.")).toBeVisible();
  await presenter.getByRole("button", { name: "Larger notes text" }).click();
  expect((await settled(() => new AxeBuilder({ page: presenter }).withTags(TAGS).analyze())).violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
});

test("presenter view of a multi-language package: the deck's language, no picker, and it follows a switch", async ({ page, context }) => {
  type B = { notes?: string };
  const french = { ...fixture, locale: "fr", title: "Animer un point quotidien", lessons: fixture.lessons.map((l: { blocks?: B[] }) => ({ ...l, ...(l.blocks && { blocks: l.blocks.map((b) => (b.notes ? { ...b, notes: `FR: ${b.notes}` } : b)) }) })) };
  await context.route((u) => u.pathname === "/_test/deck-multi.json", (r) => r.fulfill({ json: { course: { ...fixture, locale: "en" }, languages: [{ locale: "fr", course: french }] } }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  // The learner (here, the presenter) picks English at launch: it's saved with the progress, not in the address.
  await page.goto("/?src=/_test/deck-multi.json#/slide/2");
  await page.getByRole("dialog").getByRole("button", { name: /English/ }).click();
  await expect(page.locator(".cf-deck")).toBeVisible();
  const [presenter] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Presenter view" }).click()]);
  await presenter.waitForLoadState();
  await expect(presenter.locator(".cf-presenter")).toBeVisible();
  expect(new URL(presenter.url()).searchParams.get("lang")).toBe("en");
  await expect(presenter.getByText(/^Open with a question/)).toBeVisible();
  await expect(presenter.getByRole("dialog")).toHaveCount(0);
  // The presenter switches the deck to French: the presenter view follows, still in step.
  await page.getByRole("button", { name: "Display settings" }).click();
  await page.getByRole("button", { name: /^Language/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Français/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(presenter.getByText(/^FR: Open with a question/)).toBeVisible();
  await expect(presenter.locator("html")).toHaveAttribute("lang", "fr");
  await expect(presenter.getByRole("dialog")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  await expect(presenter.getByText(/^FR: These are from our pilot/)).toBeVisible();
});

test("phones reflow the slide and swipe between slides", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await open(page, "#/slide/3");
  await expect(page.locator(".cf-deck")).not.toHaveAttribute("data-fit", "");
  await expect(page.getByRole("button", { name: "Presenter view" })).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const stage = page.locator(".cf-deck__stage");
  const b = (await stage.boundingBox())!;
  await stage.dispatchEvent("pointerdown", { pointerType: "touch", clientX: b.x + 300, clientY: b.y + 200 });
  await stage.dispatchEvent("pointerup", { pointerType: "touch", clientX: b.x + 60, clientY: b.y + 210 });
  await expect(count(page)).toHaveText("4 / 9");
  await ctx.close();
});

for (const dark of [false, true]) {
  test(`axe: deck ${dark ? "dark" : "light"}`, async ({ page }) => {
    await page.addInitScript((d) => localStorage.setItem("cf:deck-fixture:dark", String(d)), dark);
    for (const n of [1, 3, 5, 9]) {
      await open(page, `#/slide/${n}`);
      await page.waitForTimeout(300);
      const v = (await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze())).violations;
      expect(v.map((x) => `slide ${n}: ${x.id} ${x.nodes[0]?.target}`)).toEqual([]);
    }
  });
}

test("print: one 1280×720 slide per page", async ({ page }) => {
  await page.goto("/?embed=1&print=1");
  // The embed loads its modules first; post until it has the course (as the renderer does).
  await expect(async () => {
    await page.evaluate((c) => window.postMessage({ type: "cf:course", course: c }, location.origin), fixture);
    await expect(page.locator(".cf-deck-print")).toBeVisible({ timeout: 500 });
  }).toPass();
  // As the renderer does: images in slides off screen load now.
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => ((i as HTMLImageElement).loading = "eager")));
  await page.waitForFunction(() => document.body.dataset.printReady === "true");
  const boxes = await page.locator(".cf-deck-print > .cf-slidebox").evaluateAll((els) => els.map((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height]));
  expect(boxes).toHaveLength(9);
  expect(boxes.every(([w, h]) => w === 1280 && h === 720)).toBe(true);
  await expect(page.locator(".cf-deck-print .cf-slide__num").first()).toHaveText("1");
  // The quiz prints as a list of questions.
  await expect(page.locator(".cf-deck-print").getByText("Which question can the team act on?")).toBeVisible();
});
