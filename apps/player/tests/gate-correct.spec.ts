import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// A Continue block can require the knowledge check above it to be answered correctly:
// a wrong answer keeps the lesson locked and offers Try again (even when the author
// turned retries off), without revealing the answer; a right answer unlocks it.
const kc = (id: string, allowRetry: boolean) => ({
  id,
  type: "knowledge-check",
  content: {
    question: "<p>Which one is a behavior?</p>",
    allowRetry,
    choices: [
      { id: "a", text: "<p>You were rude</p>" },
      { id: "b", text: "<p>You interrupted twice</p>", correct: true },
    ],
  },
});
const fixture = {
  id: "gate-correct",
  title: "Gate test",
  cover: { layout: "minimal" },
  theme: { preset: "meridian" },
  lessons: [
    {
      id: "l1",
      title: "Must pass",
      blocks: [
        { id: "intro", type: "text", content: { body: "<p>Answer below.</p>" } },
        kc("k1", false),
        { id: "g1", type: "continue", content: { label: "Continue", requireCorrect: true } },
        { id: "after", type: "text", content: { body: "<p>Unlocked by a correct answer.</p>" } },
      ],
    },
    {
      id: "l2",
      title: "Completion only",
      blocks: [
        kc("k2", false),
        { id: "g2", type: "continue", content: { label: "Continue", requireCompletion: true } },
        { id: "after2", type: "text", content: { body: "<p>Unlocked by any answer.</p>" } },
      ],
    },
    {
      id: "l3",
      title: "Ends with Continue",
      blocks: [
        kc("k3", false),
        { id: "g3", type: "continue", content: { label: "Continue", requireCompletion: true } },
      ],
    },
    { id: "l4", title: "After the gate", blocks: [{ id: "t4", type: "text", content: { body: "<p>Next lesson.</p>" } }] },
  ],
};

async function open(page: Page, lesson: string) {
  await page.route((u) => u.pathname === "/_test/gate.json", (r) => r.fulfill({ json: fixture }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/gate.json#/lesson/${lesson}`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
const answer = async (page: Page, choice: string) => {
  await page.locator(".cf-choice", { hasText: choice }).click();
  await page.getByRole("button", { name: "Submit" }).click();
};

test("requireCorrect: wrong keeps it locked with Try again; right unlocks", async ({ page }) => {
  await open(page, "l1");
  const cont = page.locator(".cf-btn--continue");
  await expect(cont).toBeDisabled();
  await expect(page.getByText("Answer the question above correctly to continue.")).toBeVisible();

  await answer(page, "You were rude");
  await expect(page.locator(".cf-kc")).toHaveAttribute("data-result", "incorrect");
  await expect(cont).toBeDisabled();
  // Retries were off for this check, but the gate needs a right answer, so Try again is offered,
  // and the right answer isn't revealed.
  await expect(page.locator(".cf-choice[data-state='correct']")).toHaveCount(0);
  const axe = await settled(() => new AxeBuilder({ page }).include(".cf-continue").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.getByRole("button", { name: "Try again" }).click();

  await answer(page, "You interrupted twice");
  await expect(page.locator(".cf-kc")).toHaveAttribute("data-result", "correct");
  await expect(cont).toBeEnabled();
  await cont.click();
  await expect(page.getByText("Unlocked by a correct answer.")).toBeVisible();
});

test("requireCompletion alone still unlocks on any answer, as in Rise", async ({ page }) => {
  await open(page, "l2");
  const cont = page.locator(".cf-btn--continue");
  await expect(cont).toBeDisabled();
  await expect(page.getByText("Complete the activity above to continue.")).toBeVisible();
  await answer(page, "You were rude");
  await expect(cont).toBeEnabled();
  // No retry for this check: the author turned it off and nothing below needs a right answer.
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await cont.click();
  await expect(page.getByText("Unlocked by any answer.")).toBeVisible();
});

test("a Continue that ends a lesson is shown, and opening it goes on to the next lesson", async ({ page }) => {
  await open(page, "l3");
  const cont = page.locator(".cf-btn--continue");
  const footer = page.locator(".cf-lesson-footer");
  await expect(cont).toBeDisabled();
  await expect(footer).toBeHidden();
  await answer(page, "You were rude");
  await expect(cont).toBeEnabled();
  await expect(footer).toBeHidden();
  await cont.click();
  await expect(page).toHaveURL(/#\/lesson\/l4$/);
  await expect(page.locator(".cf-lesson-header__title")).toHaveText("After the gate");
  await expect(page.getByText("Next lesson.")).toBeVisible();
});
