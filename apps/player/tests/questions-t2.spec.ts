import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled, steady } from "./steady.ts";

// Phase 5 step 1, Tier-2 questions: hotspot, numeric (field and slider), likert,
// reflection and confidence. Every one is answered by keyboard, is AA in light
// and dark, and quizzes score only what has a right answer.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/tier2-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, hash: string, dark = false) {
  await page.route((u) => u.pathname === "/_test/tier2.json", (r) => r.fulfill({ json: fixture }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:tier2:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/tier2.json${hash}`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
async function axe(page: Page, label: string) {
  // Blocks fade in as they scroll into view (even with reduced motion): check contrast once settled.
  await expect
    .poll(() =>
      page.evaluate(() =>
        // Nothing mid-fade: hidden (0, which axe skips) or fully shown (1).
        [...document.querySelectorAll(".cf-block__inner, .cf-lesson-header__eyebrow, .cf-lesson-header h1, .cf-lesson-header p, .cf-kc__feedback, .cf-quiz__card")].every((el) => ["0", "1"].includes(getComputedStyle(el).opacity)),
      ),
    )
    .toBe(true);
  await steady(page);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
const card = (page: Page, i: number) => page.locator(".cf-kc").nth(i);
/** Choose a radio the keyboard way: focus it, press Space (the inputs are visually hidden). */
async function pick(scope: ReturnType<Page["locator"]>, name: string) {
  const r = scope.getByRole("radio", { name, exact: true });
  await r.focus();
  await r.press("Space");
  await expect(r).toBeChecked();
}

test("knowledge checks: every Tier-2 kind by keyboard", async ({ page }) => {
  await open(page, "#/lesson/l1");

  // Hotspot: regions are radio buttons named by their labels.
  const hot = card(page, 0);
  await pick(hot, "The lake");
  await hot.getByRole("button", { name: "Submit" }).click();
  await expect(hot).toHaveAttribute("data-result", "incorrect");
  await hot.getByRole("button", { name: "Try again" }).click();
  await pick(hot, "The mountain peaks");
  await hot.getByRole("button", { name: "Submit" }).click();
  await expect(hot).toHaveAttribute("data-result", "correct");

  // Numeric field with a unit.
  const num = card(page, 1);
  await num.getByRole("spinbutton", { name: /Your answer in days/ }).fill("366");
  await num.getByRole("button", { name: "Submit" }).click();
  await expect(num).toHaveAttribute("data-result", "correct");

  // Slider: unanswered until moved; arrow keys answer it (start 50, step 5 → 45 within 40 ± 10).
  const slide = card(page, 2);
  await expect(slide.getByRole("button", { name: "Submit" })).toBeDisabled();
  await slide.getByRole("slider").focus();
  await page.keyboard.press("ArrowLeft");
  await expect(slide.locator(".cf-numeric__value")).toContainText("45");
  await slide.getByRole("button", { name: "Submit" }).click();
  await expect(slide).toHaveAttribute("data-result", "correct");

  // Likert: no right answer, no retry, a neutral result.
  const lk = card(page, 3);
  await pick(lk, "5, Strongly agree");
  await lk.getByRole("button", { name: "Submit" }).click();
  await expect(lk).toHaveAttribute("data-result", "neutral");
  await expect(lk.locator(".cf-kc__verdict")).toHaveText("Thanks for your response");
  await expect(lk.getByRole("button", { name: "Try again" })).toHaveCount(0);

  // Reflection: a minimum word count, then the sample answer.
  const rf = card(page, 4);
  await rf.getByRole("textbox", { name: "Your response" }).fill("ask more");
  await expect(rf.getByRole("button", { name: "Submit" })).toBeDisabled();
  await rf.getByRole("textbox", { name: "Your response" }).fill("ask more open questions");
  await rf.getByRole("button", { name: "Submit" }).click();
  await expect(rf.locator(".cf-reflection__sample")).toContainText("Name one conversation");

  // Confidence: required before submitting.
  const cf = card(page, 5);
  await cf.locator(".cf-choice", { hasText: "You were rude" }).click();
  await expect(cf.getByRole("button", { name: "Submit" })).toBeDisabled();
  await pick(cf, "Certain");
  await cf.getByRole("button", { name: "Submit" }).click();
  await expect(cf.locator(".cf-kc__verdict")).toHaveText("Not quite, even though you were sure");
  await axe(page, "tier-2 knowledge checks (answered)");
});

for (const dark of [false, true])
  test(`axe: tier-2 questions unanswered, ${dark ? "dark" : "light"}`, async ({ page }) => {
    await open(page, "#/lesson/l1", dark);
    if (dark) await expect(page.locator(".cf-app")).toHaveAttribute("data-mode", "dark");
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < h; y += 400) await page.evaluate((y) => window.scrollTo(0, y), y);
    await page.waitForTimeout(500);
    await axe(page, `tier-2 ${dark ? "dark" : "light"}`);
  });

test("pre-test: unscored questions don't count; passing completes the covered lessons", async ({ page }) => {
  await open(page, "#/lesson/pre");
  await expect(page.locator(".cf-quiz__facts")).toContainText("Pass to skip 2 lessons");
  await page.getByRole("button", { name: "Start quiz" }).click();
  const q = page.locator(".cf-quiz .cf-kc");
  const next = () => page.getByRole("button", { name: /Next question|See results/ }).click();

  await pick(q, "The lake");
  await q.getByRole("button", { name: "Submit" }).click();
  await next();
  await q.getByRole("spinbutton").fill("42");
  await pick(q, "Fairly sure");
  await q.getByRole("button", { name: "Submit" }).click();
  await expect(q).toHaveAttribute("data-result", "correct");
  await next();
  await pick(q, "1, Disagree");
  await q.getByRole("button", { name: "Submit" }).click();
  await expect(q.locator(".cf-kc__verdict")).toHaveText("Response saved");
  await next();
  await q.getByRole("textbox", { name: "Your response" }).fill("Because my manager asked");
  await q.getByRole("button", { name: "Submit" }).click();
  await next();

  // 2 scored questions, both right: 100%, even though the survey answers have no "right".
  await expect(page.locator(".cf-score__value")).toContainText("100");
  await expect(page.locator(".cf-quiz__summary")).toContainText("2 of 2 correct");
  await axe(page, "pre-test results");
  const done = page.locator(".cf-lessons li[data-done]");
  await expect(done).toHaveCount(3); // the quiz + the 2 lessons it covers
  await expect(page.getByRole("button", { name: /More basics\W*completed/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Advanced\W*completed/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Review answers" }).click();
  await expect(page.locator('.cf-quiz__review-item[data-result="neutral"]')).toHaveCount(2);
  await expect(page.locator(".cf-quiz__review-item").nth(1)).toContainText("You were fairly sure");
  await axe(page, "pre-test review");
});
