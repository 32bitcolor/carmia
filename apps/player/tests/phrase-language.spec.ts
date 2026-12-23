import { expect, test } from "@playwright/test";

// A phrase in another language (WCAG 3.1.2): the learner's page says which, with its direction, and nothing else gets through.
test("phrases carry their language and direction, and only that", async ({ page }) => {
  const body = '<p>He said <span lang="fr" onclick="window.x=1" style="color:red" class="a">bon <strong>appétit</strong></span>, then <span lang="ar">مرحبا</span>.</p><p><span>Plain</span> and <span lang="not a language!">odd</span>.</p>';
  const course = { id: "langs", title: "Languages", lessons: [{ id: "l1", title: "One", blocks: [{ id: "t", type: "text", content: { body } }] }] };
  await page.route((u) => u.pathname === "/_test/langs.json", (r) => r.fulfill({ json: course }));
  await page.goto("/?src=/_test/langs.json#/lesson/l1");
  const spans = page.locator('[data-cf-block="text"] .cf-prose span, [data-cf-block="text"] p span');
  await expect(page.getByText("bon appétit")).toBeVisible();
  expect(await spans.evaluateAll((els) => els.map((e) => e.outerHTML))).toEqual(['<span lang="fr" dir="ltr">bon <strong>appétit</strong></span>', '<span lang="ar" dir="rtl">مرحبا</span>']);
  await expect(page.getByText("Plain and odd.")).toBeVisible();
});

test("titles and headings say the course's phrases in their language, everywhere they show", async ({ page }) => {
  const course = {
    id: "phr", title: "Hygge at work", phrases: [{ id: "a", text: "Hygge", lang: "da" }, { id: "b", text: "مرحبا", lang: "ar" }],
    lessons: [
      { id: "l1", title: "What Hygge means", blocks: [
        { id: "h", type: "text", variant: "heading-paragraph", content: { heading: "Hygge, briefly", body: "<p>Hygge in body text is left alone.</p>" } },
        { id: "acc", type: "accordion", content: { items: [{ id: "1", title: "Say مرحبا", body: "<p>Hi.</p>" }, { id: "2", title: "Plain", body: "<p>Ok.</p>" }] } },
      ] },
      { id: "l2", title: "More", blocks: [] },
    ],
  };
  await page.route((u) => u.pathname === "/_test/phr.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/phr.json");
  const da = (sel: string) => page.locator(`${sel} span[lang="da"]`);
  await expect(da("h1.cf-cover__title")).toHaveText("Hygge");
  await expect(da(".cf-cover__lesson")).toHaveCount(1);
  await expect(page.locator("h1.cf-cover__title")).toHaveText("Hygge at work");
  // The tab's name is still plain words.
  expect(await page.title()).toContain("Hygge at work");
  await page.goto("/?src=/_test/phr.json#/lesson/l1");
  await expect(da("h1.cf-lesson-header__title")).toHaveText("Hygge");
  await expect(da(".cf-lesson-link__title")).toHaveCount(1);
  await expect(da('[data-cf-block="text"] :is(h2, h3)')).toHaveText("Hygge");
  await expect(da('[data-cf-block="text"] p')).toHaveCount(0);
  const row = page.getByRole("button", { name: "Say مرحبا" });
  await expect(row.locator('span[lang="ar"]')).toHaveAttribute("dir", "rtl");
  // A split title still takes the room of one.
  const plain = await page.getByRole("button", { name: "Plain", exact: true }).boundingBox();
  expect((await row.boundingBox())!.height).toBeCloseTo(plain!.height, -1);
});
