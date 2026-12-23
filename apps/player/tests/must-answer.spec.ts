import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// "Must answer correctly" on a knowledge check, scenario scenes' own settings, and canvas media: Rise's last settings.
async function open(page: Page, course: object, at = "lesson/l1") {
  await page.route((u) => u.pathname === "/_test/ma.json", (r) => r.fulfill({ json: { id: "ma", title: "Must", ...course } }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/ma.json#/${at}`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
const kc = (o: object = {}) => ({ id: "k", type: "knowledge-check", content: { question: "<p>Which?</p>", choices: [{ id: "a", text: "<p>Right</p>", correct: true }, { id: "b", text: "<p>Wrong</p>" }], requireCorrect: true, ...o } });
const text = (id: string, body: string) => ({ id, type: "text", content: { body: `<p>${body}</p>` } });
const answer = async (page: Page, name: string) => {
  await page.locator(".cf-kc").getByText(name, { exact: true }).click();
  await page.getByRole("button", { name: "Submit" }).click();
};
const axe = async (page: Page) => (await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze())).violations.map((v) => v.id);

test("the lesson and the ones after it wait for the right answer", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 900 });
  await open(page, { lessons: [{ id: "l1", title: "One", blocks: [kc({ allowRetry: false }), text("t", "After it")] }, { id: "l2", title: "Two", blocks: [text("u", "Second")] }] });
  await expect(page.getByText("Answer correctly to continue.")).toBeVisible();
  await expect(page.getByText("After it")).toBeVisible(); // what follows can still be read
  const two = page.locator(".cf-sidebar").getByRole("button", { name: /Two/ });
  await expect(two).toBeDisabled();
  await expect(page.locator(".cf-next")).toBeHidden();
  await expect(page.locator(".cf-lesson-held")).toBeVisible();
  expect(await axe(page)).toEqual([]);
  // Wrong: not shown the answer, and another try even though retries are off.
  await answer(page, "Wrong");
  await expect(two).toBeDisabled();
  await page.getByRole("button", { name: "Try again" }).click();
  await answer(page, "Right");
  await expect(page.locator(".cf-lesson-held")).toHaveCount(0);
  await expect(page.getByText("Answer correctly to continue.")).toHaveCount(0);
  await page.locator(".cf-next").scrollIntoViewIfNeeded();
  await expect(two).toBeEnabled();
  await page.locator(".cf-next").click();
  await expect(page.getByText("Second")).toBeVisible();
  // Coming back to a finished lesson, nothing is held again.
  await page.locator(".cf-sidebar").getByRole("button", { name: /One/ }).click();
  await expect(page.getByText("After it")).toBeVisible();
  await expect(page.locator(".cf-lesson-held")).toHaveCount(0);
});

test("a Continue further down waits for it, and says why", async ({ page }) => {
  await open(page, { lessons: [{ id: "l1", title: "One", blocks: [kc(), text("t", "Between"), { id: "c", type: "continue", content: { label: "Go on" } }, text("u", "Behind it")] }] });
  await expect(page.getByRole("button", { name: "Go on" })).toBeDisabled();
  await expect(page.locator(".cf-continue__hint")).toHaveText("Answer the question above correctly to continue.");
  await answer(page, "Right");
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByText("Behind it")).toBeVisible();
});

test("without it, nothing changes", async ({ page }) => {
  await open(page, { lessons: [{ id: "l1", title: "One", blocks: [kc({ requireCorrect: false })] }, { id: "l2", title: "Two", blocks: [] }] });
  await expect(page.locator(".cf-next")).toBeVisible();
  await expect(page.locator(".cf-kc__must")).toHaveCount(0);
});

test("scenario: sharp background, narration, scene-setting words, expressions with feedback, try again", async ({ page }) => {
  const pic = (n: string) => ({ src: `/golden/${n}.jpg`, alt: n });
  const audio = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
  await open(page, { lessons: [{ id: "l1", title: "One", blocks: [{ id: "s", type: "scenario", content: {
    characters: [{ id: "x", name: "Ana", images: { neutral: pic("cafe"), worried: pic("desk") } }],
    scenes: [
      { id: "a", background: pic("canoe"), blur: false, characterId: "x", speaking: false, text: "<p>It is Monday.</p>", narration: { src: audio, transcript: "<p>It is Monday.</p>" }, choices: [{ id: "1", text: "Go in", next: "b" }] },
      { id: "b", background: pic("canoe"), characterId: "x", text: "<p>Hello.</p>", choices: [{ id: "2", text: "Ignore", feedback: "<p>Oh.</p>", emotion: "worried", next: "b" }, { id: "3", text: "Greet", next: "c" }] },
      { id: "c", text: "<p>Done.</p>", ending: "good" },
    ],
  } }] }] });
  const bg = page.locator(".cf-scenario__bg").last(), bubble = page.locator(".cf-scenario__bubble");
  await expect(bg).toHaveCSS("filter", "none");
  await expect(page.locator(".cf-scenario__name")).toHaveCount(0); // nobody is saying it
  await expect(page.locator(".cf-scenario .cf-narration")).toBeVisible();
  expect(await axe(page)).toEqual([]);
  await page.getByRole("button", { name: "Go in" }).click();
  await expect(bubble).toContainText("Ana");
  await expect(page.locator(".cf-scenario .cf-narration")).toHaveCount(0);
  await expect(page.locator(".cf-scenario__bg").last()).not.toHaveCSS("filter", "none");
  await page.getByRole("button", { name: "Ignore" }).click();
  await expect(page.locator(".cf-scenario__avatar")).toHaveAttribute("src", /desk/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".cf-scenario__avatar")).toHaveAttribute("src", /cafe/);
  await expect(page.getByRole("button", { name: "Greet" })).toBeVisible();
});

test("canvas audio comes with its words", async ({ page }) => {
  await open(page, { lessons: [{ id: "l1", title: "One", blocks: [{ id: "v", type: "canvas", content: { elements: [{ id: "e", kind: "audio", label: "Welcome", audio: "/golden/none.mp3", transcript: "<p>Hello there.</p>", frame: { x: 10, y: 10, w: 60, h: 20 } }] } }] }] });
  await page.getByText("Transcript: Welcome").click();
  await expect(page.getByText("Hello there.")).toBeVisible();
});
