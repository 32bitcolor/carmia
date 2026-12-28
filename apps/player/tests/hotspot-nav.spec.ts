import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Labeled graphic: an open marker's card has previous / next arrows that step through the
// markers (wrapping round), and the arrow keys do the same; on a marker with no card open they move focus.
const fixture = {
  id: "hotspot-nav",
  title: "Hotspot test",
  cover: { layout: "minimal" },
  theme: { preset: "meridian" },
  lessons: [
    {
      id: "l1",
      title: "Markers",
      blocks: [
        {
          id: "lg",
          type: "labeled-graphic",
          variant: "numbered",
          content: {
            image: { src: "/golden/meeting-room.jpg", alt: "A meeting room" },
            markers: [
              { id: "m1", x: 0.2, y: 0.3, title: "The screen", body: "<p>Shows the agenda.</p>" },
              { id: "m2", x: 0.5, y: 0.5, title: "The table", body: "<p>Room for six.</p>" },
              { id: "m3", x: 0.8, y: 0.7, title: "The door", body: "<p>Close it at the start.</p>" },
            ],
          },
        },
      ],
    },
  ],
};

async function open(page: Page) {
  await page.route((u) => u.pathname === "/_test/hotspot.json", (r) => r.fulfill({ json: fixture }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/hotspot.json#/lesson/l1`);
  await page.locator(".cf-hotspot").first().waitFor();
  // Markers sit on the picture once it has loaded.
  await page.waitForFunction(() => (document.querySelector(".cf-hotspots__img") as HTMLImageElement).naturalWidth > 0);
}
const title = (page: Page) => page.locator(".cf-hotspot__title");

test("the card's arrows step through the markers, wrapping round, and count every one as explored", async ({ page }) => {
  await open(page);
  await page.locator(".cf-hotspot").first().click();
  await expect(title(page)).toHaveText("The screen");
  await expect(page.locator(".cf-hotspot__count")).toHaveText("1 of 3");
  await page.getByRole("button", { name: "Next marker" }).click();
  await expect(title(page)).toHaveText("The table");
  await expect(page.getByRole("button", { name: "Next marker" })).toBeFocused();
  await page.getByRole("button", { name: "Next marker" }).click();
  await expect(title(page)).toHaveText("The door");
  await expect(page.locator(".cf-hotspots__hint")).toHaveText("3 of 3 explored");
  await page.getByRole("button", { name: "Next marker" }).click();
  await expect(title(page)).toHaveText("The screen");
  await page.getByRole("button", { name: "Previous marker" }).click();
  await expect(title(page)).toHaveText("The door");
  await expect(page.getByRole("button", { name: "Previous marker" })).toBeFocused();
  await expect(page.locator(".cf-hotspot").nth(2)).toHaveAttribute("aria-expanded", "true");
  const axe = await settled(() => new AxeBuilder({ page }).include(".cf-hotspots").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});

test("arrow keys: ←/→ step through open cards; on a closed marker they move between markers", async ({ page }) => {
  await open(page);
  const markers = page.locator(".cf-hotspot");
  await markers.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(markers.nth(1)).toBeFocused();
  await expect(page.locator(".cf-hotspot__pop")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(title(page)).toHaveText("The table");
  await page.keyboard.press("ArrowRight");
  await expect(title(page)).toHaveText("The door");
  await expect(markers.nth(2)).toBeFocused();
  await page.getByRole("button", { name: "Next marker" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(title(page)).toHaveText("The table");
  await page.keyboard.press("ArrowLeft");
  await expect(title(page)).toHaveText("The screen");
  await page.keyboard.press("Escape");
  await expect(page.locator(".cf-hotspot__pop")).toHaveCount(0);
  await expect(markers.first()).toBeFocused();
});

test("a phone shows the card and its arrows under the picture, with every marker still on it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await page.locator(".cf-hotspot").first().click();
  await expect(page.getByRole("button", { name: "Next marker" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The card sits under the picture without moving the markers: each stays on the picture.
  const img = (await page.locator(".cf-hotspots__img").boundingBox())!;
  for (const box of await page.locator(".cf-hotspot").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
    const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
    expect(cx > img.x && cx < img.x + img.width && cy > img.y && cy < img.y + img.height).toBe(true);
  }
});
