// The edges of the page: nothing sticks out sideways while the cover opens, and what shows behind the course (when it's
// pulled past its top on a phone, or above a notice) is the course's own background.
import { expect, test, type Page } from "@playwright/test";

const PICTURE = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#0b2a45"/></svg>');
async function open(page: Page, layout = "split", mode?: string) {
  const course = { id: "c", title: "T", cover: { layout, image: { src: PICTURE, alt: "Navy" } }, theme: { preset: "meridian", ...(mode && { mode }) }, lessons: [{ id: "l1", title: "One", blocks: [{ id: "b", type: "text", content: { body: "<p>Hi</p>" } }] }] };
  await page.route((u) => u.pathname === "/_test/edges.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
  await page.goto("/?src=/_test/edges.json");
  await page.locator(".cf-cover__title").waitFor();
}

for (const layout of ["split", "two-thirds", "full-bleed", "card"])
  test(`phone: the ${layout} cover's picture never widens the page while it settles`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
      const w = window as unknown as { widest: number };
      w.widest = 0;
      const look = () => {
        if (document.querySelector(".cf-cover__media")) w.widest = Math.max(w.widest, document.documentElement.scrollWidth);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await open(page, layout);
    await page.waitForTimeout(1200);
    expect(await page.evaluate(() => (window as unknown as { widest: number }).widest)).toBe(390);
  });

test("behind the course is its own background, light and dark, and a notice leaves no gap above it", async ({ page }) => {
  await open(page);
  const colors = () => page.evaluate(() => [document.body, document.querySelector(".cf-app")!].map((e) => getComputedStyle(e).backgroundColor));
  await expect.poll(async () => new Set(await colors()).size).toBe(1);
  const light = (await colors())[0];
  await page.locator(".cf-app").evaluate((app) => app.insertAdjacentHTML("afterbegin", '<div class="cf-update"><p>A notice</p></div>'));
  expect(await page.locator(".cf-app").evaluate((e) => e.getBoundingClientRect().top)).toBe(0);
  await page.getByRole("button", { name: /Start course/ }).click();
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect.poll(async () => (await colors())[0] !== light && new Set(await colors()).size === 1).toBe(true);
});
