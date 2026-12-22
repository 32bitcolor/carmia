import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Multi-language packages: one package holds the course in English (the original) and Arabic.
// The learner picks a language at first launch (the browser's preselected), can switch from the
// menu, keeps their progress, and the page follows each language's labels and text direction.
const arabic = JSON.parse(readFileSync(new URL("./fixtures/rtl-course.json", import.meta.url), "utf8"));
const english = {
  ...arabic,
  locale: "en",
  title: "Feedback basics",
  description: "<p>A short course on giving clear, kind feedback.</p>",
  labels: {},
  lessons: arabic.lessons.map((l: { title: string }, i: number) => ({ ...l, title: `Lesson ${i + 1} in English` })),
};
const bundle = { course: english, languages: [{ locale: "ar", course: { ...arabic, id: english.id } }] };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, query = "", progress?: object) {
  await page.route((u) => u.pathname === "/_test/multi.json", (r) => r.fulfill({ json: bundle }));
  if (progress)
    await page.addInitScript((p) => {
      if (!sessionStorage.getItem("seeded")) localStorage.setItem("cf:rtl:progress", JSON.stringify(p)), sessionStorage.setItem("seeded", "1");
    }, progress);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/multi.json${query}`);
}
async function axe(page: Page, label: string, only?: string) {
  // Let the picker finish fading in.
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-langs__box")].every((el) => getComputedStyle(el).opacity === "1"))).toBe(true);
  const r = await settled(() => {
    const builder = new AxeBuilder({ page }).withTags(TAGS);
    return (only ? builder.include(only) : builder).analyze();
  });
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test.describe("first launch", () => {
  test.use({ locale: "ar-EG" });
  test("asks for a language with the browser's preselected, then remembers the choice", async ({ page }) => {
    await open(page);
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    // The picker speaks the preselected language (Arabic labels), and names each language in itself.
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const ar = dialog.getByRole("button", { name: /العربية/ });
    const en = dialog.getByRole("button", { name: /English/ });
    await expect(ar).toHaveAttribute("aria-current", "true");
    await expect(ar).toBeFocused();
    await expect(en).toHaveAttribute("lang", "en");
    await expect(en).toHaveAttribute("dir", "ltr");
    // A translation made before the picker existed has no wording for it: the built-in Arabic is used.
    await expect(dialog.getByRole("heading")).toHaveText("اختر لغتك");
    // No way out without a language: no close button, and clicking outside does nothing.
    await expect(dialog.getByRole("button")).toHaveCount(2);
    // The course behind the modal is covered by its backdrop: check the picker itself here, the cover below.
    await axe(page, "launch picker", ".cf-langs");
    // Keyboard: arrows move through the list, Enter chooses.
    await page.keyboard.press("ArrowDown");
    await expect(en).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator(".cf-cover__title")).toHaveText("Feedback basics");
    await expect(page).toHaveTitle("Feedback basics");
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-cover__content > *")].every((el) => getComputedStyle(el).opacity === "1"))).toBe(true);
    await axe(page, "cover with the language button");
    await page.reload();
    await expect(page.locator(".cf-cover__title")).toHaveText("Feedback basics");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("Escape keeps the preselected language", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await page.reload();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  });
});

test.describe("a browser language the package doesn't have", () => {
  test.use({ locale: "ja-JP" });
  test("preselects the original", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("dialog").getByRole("button", { name: /English/ })).toHaveAttribute("aria-current", "true");
  });
});

test("a ?lang= link opens in that language without asking", async ({ page }) => {
  await open(page, "&lang=ar");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("switching from the menu keeps the lesson and the progress", async ({ page }) => {
  await open(page, "#/lesson/l2", { done: ["l1"], quizzes: {}, lang: "en" });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".cf-progress > span")).toHaveText("33% complete");
  const button = page.locator(".cf-sidebar [data-cf-language]");
  await expect(button).toContainText("Language: English");
  await button.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /English/ })).toHaveAttribute("aria-current", "true");
  await axe(page, "menu picker", ".cf-langs");
  await dialog.getByRole("button", { name: /العربية/ }).click();
  await expect(dialog).toBeHidden();
  // Same lesson, now in Arabic and right to left, with the same progress.
  await expect(page).toHaveURL(/#\/lesson\/l2$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".cf-lesson-link[aria-current] .cf-lesson-link__title")).toHaveText(arabic.lessons[1].title);
  await expect(page.locator(".cf-sidebar [data-cf-language]")).toBeFocused();
  await expect(page.locator(".cf-sidebar [data-cf-language]")).toContainText("اللغة: العربية"); // built-in wording
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("cf:rtl:progress")))!)).toMatchObject({ done: ["l1"], lang: "ar" });
  // The menu's picker can be closed without changing anything.
  await page.locator(".cf-sidebar [data-cf-language]").click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".cf-sidebar [data-cf-language]")).toBeFocused();
});

test("single-language courses show no language switch", async ({ page }) => {
  await page.route((u) => u.pathname === "/_test/one.json", (r) => r.fulfill({ json: english }));
  await page.goto("/?src=/_test/one.json");
  await expect(page.locator(".cf-cover__title")).toHaveText("Feedback basics");
  await expect(page.locator("[data-cf-language]")).toHaveCount(0);
});
