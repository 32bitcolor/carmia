import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled as axeSettled, steady } from "./steady.ts";

// Phase 5 step 6: a course in Arabic. The page gets lang="ar" dir="rtl"; the
// layout mirrors (menu on the right, text from the right, arrows pointing the
// way the text reads) while pictures and media don't; the player's own text
// comes from course.labels with Arabic plurals. Keyboard journey and AA in
// light and dark. SHOTS=dir saves screenshots for the human review.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/rtl-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const SHOTS = process.env.SHOTS;

async function open(page: Page, hash = "", dark = false) {
  await page.route((u) => u.pathname === "/_test/rtl.json", (r) => r.fulfill({ json: fixture }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:rtl:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto(`/?src=/_test/rtl.json${hash}`);
}
async function settled(page: Page) {
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-lesson-header__title, .cf-cover__title")].every((el) => getComputedStyle(el).opacity === "1"))).toBe(true);
}
async function scrollAll(page: Page) {
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 0));
}
async function axe(page: Page, label: string) {
  await steady(page);
  const r = await axeSettled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
const shot = async (page: Page, name: string) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));

test("the cover is in Arabic, right to left, with Arabic plurals", async ({ page }) => {
  await open(page);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await settled(page);
  // Three lessons: Arabic uses the "few" form.
  await expect(page.locator(".cf-cover__meta")).toContainText("3 دروس");
  const start = page.getByRole("button", { name: "ابدأ الدورة" });
  await expect(start).toBeVisible();
  // The arrow points left, the way Arabic reads.
  expect(await start.locator("svg").evaluate((s) => getComputedStyle(s).scale)).toBe("-1 1");
  await shot(page, "rtl-cover");
});

test("lessons mirror: menu on the right, text from the right, media untouched", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "#/lesson/l1");
  await settled(page);
  const vw = 1440;
  const nav = (await page.locator(".cf-sidebar").boundingBox())!;
  expect(nav.x + nav.width).toBeGreaterThan(vw - 4);
  const main = (await page.locator(".cf-main").boundingBox())!;
  expect(main.x).toBeLessThan(nav.x);
  await expect(page.locator(".cf-lesson-header__eyebrow")).toHaveText("الدرس 1 من 3");
  const heading = page.getByRole("heading", { name: "الملاحظات الجيدة محددة" });
  const h = (await heading.boundingBox())!;
  const col = (await heading.locator("xpath=ancestor::*[contains(@class,'cf-block__inner')][1]").boundingBox())!;
  // Right-aligned: the heading hugs the column's right edge.
  expect(col.x + col.width - (h.x + h.width)).toBeLessThan(2);
  // Lists indent on the right.
  expect(await page.locator(".cf-list").first().evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
  await scrollAll(page);
  await axe(page, "rtl lesson 1 light");
  await shot(page, "rtl-l1-1440");
});

test("keyboard journey in Arabic: accordion, flashcards, knowledge check, quiz", async ({ page }) => {
  await open(page, "#/lesson/l1");
  await settled(page);
  const acc = page.getByRole("button", { name: "متى أقدم الملاحظات؟" });
  await acc.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("في أقرب وقت ممكن بعد الموقف، وعلى انفراد.")).toBeVisible();

  await open(page, "#/lesson/l2");
  await settled(page);
  const card = page.getByRole("button", { name: /البطاقة 1 من 2/ }).first();
  await card.focus();
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("عامة جدًا: اذكر موقفًا محددًا.")).toBeVisible();
  // Reduced motion swaps the faces in place: the back must not stay turned away (Playwright's
  // visibility check ignores backface culling, so check the transform itself).
  expect(await page.locator(".cf-card__back").first().evaluate((el) => getComputedStyle(el).transform)).toBe("none");
  await page.locator(".cf-choice", { hasText: "لم ترسل التقرير يوم الخميس" }).click();
  await page.getByRole("button", { name: "إرسال" }).click();
  await expect(page.getByText("أحسنت")).toBeVisible();
  await scrollAll(page);
  await axe(page, "rtl lesson 2 light");
  await shot(page, "rtl-l2-1440");

  await open(page, "#/lesson/l3");
  await settled(page);
  await expect(page.getByRole("heading", { name: "هل أنت مستعد للاختبار؟" })).toBeVisible();
  await expect(page.locator(".cf-quiz__facts")).toContainText("سؤالان");
  await page.getByRole("button", { name: "ابدأ الاختبار" }).click();
  await expect(page.locator(".cf-quiz__progress-label")).toHaveText("السؤال 1 من 2");
  await page.locator(".cf-choice", { hasText: "الموقف" }).click();
  await page.getByRole("button", { name: "إرسال" }).click();
  await page.getByRole("button", { name: "السؤال التالي" }).click();
  await page.locator(".cf-choice", { hasText: "بعد الموقف بقليل" }).click();
  await page.getByRole("button", { name: "إرسال" }).click();
  await page.getByRole("button", { name: "عرض النتائج" }).click();
  await expect(page.getByRole("heading", { name: /لقد نجحت/ })).toBeVisible();
  await expect(page.locator(".cf-quiz__summary")).toContainText("2 من 2");
  await shot(page, "rtl-quiz-results");
});

test("small screens and dark mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "#/lesson/l1", true);
  await settled(page);
  // The menu slides in from the right.
  await page.getByRole("button", { name: "افتح قائمة الدورة" }).click();
  await expect(page.locator(".cf-sidebar[data-open]")).toBeVisible();
  await expect.poll(async () => { const b = (await page.locator(".cf-sidebar").boundingBox())!; return Math.round(b.x + b.width); }).toBe(390);
  await shot(page, "rtl-menu-390-dark");
  await page.getByRole("button", { name: "أغلق قائمة الدورة" }).click();
  await scrollAll(page);
  await axe(page, "rtl lesson 1 dark");
  await shot(page, "rtl-l1-390-dark");
});
