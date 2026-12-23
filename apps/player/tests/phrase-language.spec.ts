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
