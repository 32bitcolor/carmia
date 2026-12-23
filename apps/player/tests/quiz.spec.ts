import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Questions and quiz lessons (Phase 4 step 1): every question kind grades
// correctly, quizzes pass/fail/retry as configured, and every screen is AA.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/quiz-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, hash: string, patch?: (c: typeof fixture) => void) {
  const course = structuredClone(fixture);
  patch?.(course);
  await page.route((u) => u.pathname === "/_test/quiz.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/quiz.json${hash}`);
}
async function axe(page: Page, label: string) {
  // Blocks fade in as they scroll into view (even with reduced motion): check contrast once settled.
  await expect
    .poll(() =>
      page.evaluate(() =>
        // Nothing mid-fade: hidden (0, which axe skips) or fully shown (1). Effective opacity, up the ancestors: a fading
        // wrapper (the quiz intro's) dims text whose own opacity is already 1.
        // Also nothing still transitioning (a surface's background color behind the text, say).
        document.getAnimations().every((an) => an.playState !== "running") &&
        [...document.querySelectorAll(".cf-block__inner, .cf-lesson-header__eyebrow, .cf-quiz__card, .cf-kc__feedback, main h1, main h2, main p")].every((el) => {
          let o = 1;
          for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
          return o === 0 || o === 1;
        }),
      ),
    )
    .toBe(true);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
const card = (page: Page, i: number) => page.locator(".cf-kc").nth(i);

test("knowledge checks: fill-in, matching, ordering (keyboard) and bank draws", async ({ page }) => {
  await open(page, "#/lesson/l1");
  await card(page, 0).locator(".cf-fillin__input").fill("  PARIS. ");
  await card(page, 0).getByRole("button", { name: "Submit" }).click();
  await expect(card(page, 0)).toHaveAttribute("data-result", "correct");

  const selects = card(page, 1).locator("select");
  await selects.nth(0).selectOption({ label: "Bark" });
  await selects.nth(1).selectOption({ label: "Meow" });
  await expect(card(page, 1).getByRole("button", { name: "Submit" })).toBeDisabled(); // every row must be matched
  await selects.nth(2).selectOption({ label: "Moo" });
  await card(page, 1).getByRole("button", { name: "Submit" }).click();
  await expect(card(page, 1)).toHaveAttribute("data-result", "correct");

  // Ordering with the move buttons only (keyboard and screen-reader path).
  const order = card(page, 2);
  for (const [i, label] of ["Plan", "Do", "Check", "Act"].entries()) {
    for (let guard = 0; guard < 4; guard++) {
      const items = await order.locator(".cf-order__text").allTextContents();
      const at = items.findIndex((t) => t.startsWith(label));
      if (at === i) break;
      await order.getByRole("button", { name: `Move ${label} up` }).press("Enter");
    }
  }
  await expect(order.locator(".cf-order__text")).toHaveText(["Plan", "Do", "Check", "Act"]);
  await order.getByRole("button", { name: "Submit" }).click();
  await expect(order).toHaveAttribute("data-result", "correct");

  // The bank-drawn question is one of the bank's.
  await expect(card(page, 3).locator(".cf-kc__question")).toContainText(/stop|safe/);
  await axe(page, "knowledge checks");
});

async function answerQuiz(page: Page, right: boolean, count = 4, from = 0) {
  for (let i = from; i < count; i++) {
    await expect(page.locator(".cf-quiz__progress-label")).toHaveText(`Question ${i + 1} of ${count}`);
    await expect(page.locator(".cf-quiz .cf-kc")).toHaveCount(1);
    const q = page.locator(".cf-quiz .cf-kc");
    const text = (await q.locator(".cf-kc__question").textContent()) ?? "";
    if (await q.locator(".cf-fillin__input").count()) await q.locator(".cf-fillin__input").fill(right ? (/hot/.test(text) ? "cold" : "safe") : "nope");
    else if (/2 \+ 2/.test(text)) await q.locator(".cf-choice", { hasText: right ? "4" : "5" }).click();
    else if (/primary/.test(text)) {
      await q.locator(".cf-choice", { hasText: "Red" }).click();
      if (right) await q.locator(".cf-choice", { hasText: "Blue" }).click();
    } else await q.locator(".cf-choice", { hasText: right ? "Red" : "Green" }).click();
    await q.getByRole("button", { name: "Submit" }).click();
    await page.getByRole("button", { name: /Next question|See results/ }).click();
  }
}

test("quiz: intro → questions → results; pass unlocks Continue", async ({ page }) => {
  await open(page, "#/lesson/q1");
  await expect(page.getByRole("heading", { name: "Ready for the quiz?" })).toBeVisible();
  await expect(page.locator(".cf-quiz__facts")).toContainText("4 questions");
  await axe(page, "quiz intro");
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(page.locator(".cf-quiz__progress-label")).toHaveText("Question 1 of 4");
  // Focus moves to the question for keyboard and screen-reader users.
  await expect(page.locator(".cf-quiz .cf-kc__question")).toBeFocused();
  await axe(page, "quiz question");
  await answerQuiz(page, true);
  await expect(page.locator(".cf-score__value")).toContainText("100");
  await expect(page.getByRole("heading", { name: /You passed/ })).toBeVisible();
  await axe(page, "quiz results");
  await page.getByRole("button", { name: "Review answers" }).click();
  await expect(page.locator(".cf-quiz__review-item")).toHaveCount(4);
  await axe(page, "quiz review");
});

test("quiz: failing, then retrying only the missed questions", async ({ page }) => {
  await open(page, "#/lesson/q1", (c) => (c.lessons[1].quiz.requirePass = true));
  await page.getByRole("button", { name: "Start quiz" }).click();
  await answerQuiz(page, false);
  await expect(page.getByRole("heading", { name: "Not quite there yet" })).toBeVisible();
  await expect(page.locator(".cf-quiz__attempts")).toHaveText("2 attempts left");
  // requirePass: no way forward yet.
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await expect(page.locator(".cf-lesson-footer")).toBeHidden();
  await page.getByRole("button", { name: /Retry 4 missed questions/ }).click();
  await expect(page.locator(".cf-quiz__progress-label")).toHaveText("Question 1 of 4");
  await answerQuiz(page, true);
  await expect(page.locator(".cf-score__value")).toContainText("100");
  // Rise's default "Standard next lesson": the lesson's own next-lesson card continues.
  await expect(page.locator(".cf-lesson-footer")).toBeVisible();
  await expect(page.locator(".cf-next")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  // Progress persists: reloading shows the results, not the intro.
  await page.reload();
  await expect(page.getByRole("heading", { name: /You passed/ })).toBeVisible();
});

test("quiz: Rise-style settings (continue button, show selected, by-choice and any-response feedback, timer display, not counted)", async ({ page }) => {
  await open(page, "#/lesson/q1", (c) => {
    const quiz = c.lessons[1].quiz;
    Object.assign(quiz, { continueStyle: "button", answerReveal: "selected", timeLimit: 5, timerDisplay: "elapsed-total", countInLessons: false, colors: { correct: "#03900f", incorrect: "#ff080c" } });
    const first = quiz.questions.find((q: { kind: string }) => q.kind === "single" || q.kind === "multiple");
    first.feedbackMode = "choice";
    first.choices.forEach((ch: { feedback?: string; text: string }) => (ch.feedback = `<p>About ${ch.text.replace(/<[^>]+>/g, "")}</p>`));
  });
  await expect(page.locator(".cf-lesson-header__eyebrow", { hasText: "Lesson 2" })).toHaveCount(0);
  // The lesson after it is numbered as if the quiz weren't there.
  await expect(page.locator(".cf-lesson-link__num").filter({ hasText: "Lesson 3" })).toHaveCount(0);
  await page.getByRole("button", { name: "Start quiz" }).click();
  const timer = page.locator(".cf-quiz__timer");
  await expect(timer).toContainText(/0:0\d \/ 5:00/);
  await timer.getByRole("button", { name: "Hide" }).click();
  await expect(timer.getByRole("button", { name: "Show timer" })).toBeVisible();
  await expect(timer).not.toContainText("5:00");
  await timer.getByRole("button", { name: "Show timer" }).click();
  await expect(timer).toContainText("5:00");
  // Answer the first choice question wrongly: "Show selected" marks only the learner's pick,
  // never the right answer, and "By choice" shows that pick's own feedback.
  const q = page.locator(".cf-quiz .cf-kc");
  let i = 0;
  while (!(await q.locator(".cf-choice").count())) {
    await answerQuiz(page, false, i + 1, i);
    i++;
  }
  const text = (await q.locator(".cf-kc__question").textContent()) ?? "";
  const pick = /2 \+ 2/.test(text) ? "5" : /primary/.test(text) ? "Red" : "Green";
  await q.locator(".cf-choice", { hasText: pick }).first().click();
  if (/primary/.test(text)) await q.locator(".cf-choice", { hasText: "Green" }).click();
  await q.getByRole("button", { name: "Submit" }).click();
  await expect(q.locator('.cf-choice[data-state="correct"]').filter({ hasNot: page.locator("input:checked") })).toHaveCount(0);
  await expect(q.locator('.cf-choice[data-state="incorrect"]').first()).toBeVisible();
  await page.getByRole("button", { name: /Next question|See results/ }).click();
  await answerQuiz(page, false, 4, i + 1);
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  await expect(page.locator(".cf-lesson-footer")).toBeHidden();
});

// Playwright's fake clock stalls Motion's exit animations, so these only move the time of day on.
const skippable = (page: Page) => page.addInitScript(() => {
  const real = Date.now.bind(Date);
  const w = window as unknown as { __skip: number };
  w.__skip = 0;
  Date.now = () => real() + w.__skip;
});
const skip = (page: Page, seconds: number) => page.evaluate((s) => void ((window as unknown as { __skip: number }).__skip += s * 1000), seconds);
const timed = (minutes: number, more: Record<string, unknown> = {}) => (c: typeof fixture) => Object.assign(c.lessons[1].quiz, { timeLimit: minutes, ...more });

test("quiz: a strict time limit warns, then ends the attempt and says so", async ({ page }) => {
  await skippable(page);
  await open(page, "#/lesson/q1", timed(5, { moreTime: false, timerDisplay: "hidden" }));
  await expect(page.getByText("Need more time?")).toHaveCount(0);
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "seconds" })).toHaveCount(0);
  await skip(page, 4 * 60 + 5);
  const alert = page.getByRole("alert").filter({ hasText: "Less than 60 seconds left." });
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button")).toHaveCount(0);
  await skip(page, 60);
  await expect(page.getByRole("heading", { name: "Not quite there yet" })).toBeVisible();
  await expect(page.locator(".cf-quiz__summary")).toContainText("0 of 4 correct");
  await expect(page.getByText("Time ran out.")).toBeVisible();
});

test("quiz: learners can choose more time, or none, before they start", async ({ page }) => {
  await skippable(page);
  await open(page, "#/lesson/q1", timed(20));
  await expect(page.locator(".cf-quiz__facts")).toContainText("20 minute time limit");
  // By keyboard: open the choice, and move through it.
  await page.getByText("Need more time?").focus();
  await page.keyboard.press("Enter");
  const choice = page.getByRole("group", { name: "Choose how long you'd like for this quiz" });
  await expect(choice.getByRole("radio")).toHaveCount(4);
  await expect(choice.getByRole("radio", { name: "20 minutes" })).toBeChecked();
  await choice.getByRole("radio", { name: "20 minutes" }).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(choice.getByRole("radio", { name: "40 minutes" })).toBeChecked();
  await expect(page.locator(".cf-quiz__facts")).toContainText("40 minute time limit");
  await axe(page, "choosing more time");
  await choice.getByRole("radio", { name: "No time limit" }).check();
  await expect(page.locator(".cf-quiz__facts")).toContainText("No time limit");
  await page.getByRole("button", { name: "Start quiz" }).click();
  await expect(page.locator(".cf-quiz__progress-label").first()).toBeVisible();
  await skip(page, 5 * 3600);
  await page.waitForTimeout(1500);
  await expect(page.locator(".cf-quiz__timer")).toHaveCount(0);
  await expect(page.locator(".cf-quiz__progress-label").first()).toContainText("Question 1");
});

test("quiz: time can be added when it's nearly up, as often as needed", async ({ page }) => {
  await skippable(page);
  await open(page, "#/lesson/q1", timed(10, { timerDisplay: "elapsed-total" }));
  await page.getByRole("button", { name: "Start quiz" }).click();
  // It appears in view, without moving the question.
  await page.setViewportSize({ width: 1000, height: 420 });
  const question = page.locator(".cf-kc__question");
  await question.scrollIntoViewIfNeeded();
  const before = await question.boundingBox();
  await skip(page, 9 * 60 + 10);
  const alert = page.getByRole("alert").filter({ hasText: "Less than 60 seconds left." });
  await expect(alert).toBeVisible();
  await expect(alert).toBeInViewport({ ratio: 1 });
  expect((await question.boundingBox())!.y).toBeCloseTo(before!.y, 0);
  await axe(page, "time nearly up");
  const add = alert.getByRole("button", { name: "Add 3 minutes" });
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(alert).toHaveCount(0);
  await expect(page.locator(".cf-quiz__timer")).toContainText("/ 13:00");
  await expect(page.getByRole("status").filter({ hasText: "3 minutes added." })).toHaveCount(1);
  await expect(page.locator(".cf-kc__question")).toBeFocused();
  // WCAG 2.2.1 asks for at least ten times.
  for (let i = 0; i < 10; i++) {
    await skip(page, 3 * 60);
    await alert.getByRole("button", { name: "Add 3 minutes" }).click();
    await expect(alert).toHaveCount(0);
  }
  await expect(page.locator(".cf-quiz__timer")).toContainText("/ 43:00");
  await expect(page.locator(".cf-quiz__progress-label").first()).toContainText("Question 1");
});
