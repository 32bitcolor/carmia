import { expect, test, type Page } from "@playwright/test";

// Labeled graphic: however much a marker says, its card stays in the block. It never runs over the blocks around it,
// and none of it is hidden behind them.
const words = (n: number) => `<p>${"A typical network environment during this time is one where users would access their files from a shared folder. ".repeat(n)}</p>`;
const at = [[0.4, 0.24], [0.29, 0.43], [0.69, 0.46], [0.56, 0.57], [0.69, 0.73], [0.03, 0.97], [0.97, 0.03]] as const;
const markers = (n: number, side?: "left" | "right") => at.map(([x, y], i) => ({ id: `m${i}`, x, y, title: `Marker ${i + 1}`, body: words(n), side }));
const text = (id: string) => ({ id, type: "text", content: { html: "<h2>Mobility and directory models</h2><p>The early 2000s saw the rise of mobile computing.</p>" } });
const image = { src: "/golden/meeting-room.jpg", alt: "A meeting room" };

async function open(page: Page, content: object, width: number, locale = "en") {
  await page.setViewportSize({ width, height: 900 });
  const course = { id: "hotspot-long", title: "Long text", locale, cover: { layout: "minimal" }, theme: { preset: "meridian" }, lessons: [{ id: "l1", title: "Markers", blocks: [text("before"), { id: "lg", type: "labeled-graphic", content: { image, ...content } }, text("after")] }] };
  await page.route((u) => u.pathname === "/_test/hotspot-long.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/hotspot-long.json#/lesson/l1");
  await page.locator(".cf-hotspot").first().waitFor();
  await page.waitForFunction(() => (document.querySelector(".cf-hotspots__img") as HTMLImageElement)?.naturalWidth > 0);
}

/** How far the card runs out of its block on each side, and into its neighbors; all 0 when it's right. */
const spill = (page: Page) =>
  page.evaluate(() => {
    const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const [card, block, before, after] = [box(".cf-hotspot__pop"), box(".cf-hotspots"), box("#block-before"), box("#block-after")];
    const over = (n: number) => Math.max(0, Math.round(n - 1));
    return { top: over(block.top - card.top), bottom: over(card.bottom - block.bottom), left: over(block.left - card.left), right: over(card.right - block.right), before: over(before.bottom - card.top), after: over(card.bottom - after.top) };
  });
const NONE = { top: 0, bottom: 0, left: 0, right: 0, before: 0, after: 0 };

for (const width of [1440, 900, 640, 390]) {
  test(`cards with short, long and very long text stay in the block at ${width} px`, async ({ page }) => {
    for (const n of [1, 4, 12]) {
      await open(page, { markers: markers(n) }, width);
      for (let i = 0; i < at.length; i++) {
        await page.locator(".cf-hotspot").nth(i).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(".cf-hotspot__title")).toHaveText(`Marker ${i + 1}`);
        await expect.poll(() => spill(page), { message: `marker ${i + 1}, ${n} sentences` }).toEqual(NONE);
        await page.keyboard.press("Escape");
        await expect(page.locator(".cf-hotspot__pop")).toHaveCount(0);
      }
    }
  });
}

test("the author's side is kept with long text; the block grows for a card taller than the picture, then shrinks back", async ({ page }) => {
  await open(page, { markers: markers(12, "right") }, 1440);
  const block = page.locator(".cf-hotspots");
  const closed = (await block.boundingBox())!.height;
  await page.locator(".cf-hotspot").first().click();
  await expect(page.locator(".cf-hotspot__pop")).toHaveAttribute("data-side", "right");
  await expect.poll(() => spill(page)).toEqual(NONE);
  expect((await block.boundingBox())!.height).toBeGreaterThan(closed);
  // The end of the card can be used: nothing lies over it.
  await page.getByRole("button", { name: "Next marker" }).click();
  await expect(page.locator(".cf-hotspot__title")).toHaveText("Marker 2");
  await page.keyboard.press("Escape");
  await expect.poll(async () => Math.round((await block.boundingBox())!.height)).toBe(Math.round(closed));
});

test("right to left", async ({ page }) => {
  await open(page, { markers: markers(4) }, 1440, "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  for (const i of [0, 1, 4]) {
    await page.locator(".cf-hotspot").nth(i).focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => spill(page)).toEqual(NONE);
    await page.keyboard.press("Escape");
  }
});
