import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// The course card's ⋯ menu (Duplicate, Delete → Deleted tab → Restore / Delete
// forever) and the editor's top bar at narrow widths (icons, then a More menu;
// nothing is ever cut off).
const stamp = Date.now().toString(36);
async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}
const card = (page: Page, title: string) => page.getByRole("heading", { name: title, exact: true });

test("duplicate, delete, restore and delete forever from the course menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const title = `Menu course ${stamp}`;
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", title);
  await page.locator("label:has(input[name=template][value=sample])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!;

  // Duplicate: a private copy with the same lessons.
  await page.goto(`/?q=${stamp}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(card(page, `${title} (copy)`)).toBeVisible();
  const lessons = async (t: string) => (await page.locator("li", { has: card(page, t) }).textContent())!.match(/(\d+) lessons?/)![1];
  expect(await lessons(`${title} (copy)`)).toBe(await lessons(title));

  // Delete: confirm, it leaves the library and can't be opened.
  await page.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
  await page.getByRole("button", { name: "Delete…" }).click();
  const dialog = page.getByRole("dialog", { name: `Delete “${title}”?` });
  await expect(dialog.getByText("restore it for 30 days")).toBeVisible();
  await page.waitForTimeout(450);
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await dialog.getByRole("button", { name: "Delete course" }).click();
  await expect(card(page, title)).toHaveCount(0);
  expect((await page.request.get(`/api/courses/${id}/token`)).status()).toBe(404);
  expect((await page.goto(`/courses/${id}`))!.status()).toBe(404);

  // Deleted tab: restore brings it back where it was.
  await page.goto("/?tab=deleted");
  const row = page.getByRole("row", { name: new RegExp(title.replace(/[()]/g, "\\$&")) });
  await expect(row.getByText("In 30 days")).toBeVisible();
  await row.getByRole("button", { name: `Restore ${title}` }).click();
  await expect(row).toHaveCount(0);
  await page.goto(`/?q=${stamp}`);
  await expect(card(page, title)).toBeVisible();
  expect((await page.request.get(`/api/courses/${id}/token`)).status()).toBe(200);

  // Delete forever.
  await page.getByRole("button", { name: `Actions for ${title}`, exact: true }).click();
  await page.getByRole("button", { name: "Delete…" }).click();
  await page.getByRole("button", { name: "Delete course" }).click();
  await expect(card(page, title)).toHaveCount(0);
  await page.goto("/?tab=deleted");
  await page.getByRole("button", { name: `Delete ${title} forever` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(page.getByRole("row", { name: new RegExp(title) })).toHaveCount(0);
});

test("the editor's top bar fits at every width; tools and narrow-window actions are in a More menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Bar check ${stamp}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  for (const width of [1600, 1280, 1024, 800, 640, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(250);
    const cut = await page.evaluate(() => {
      const h = document.querySelector("header")!;
      const r = h.getBoundingClientRect();
      return [...h.querySelectorAll<HTMLElement>("button, a, input, select")]
        .filter((e) => e.offsetParent !== null)
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return b.right > r.right + 0.5 || b.left < r.left - 0.5;
        })
        .map((e) => e.getAttribute("aria-label") || e.textContent);
    });
    expect(cut, `cut off at ${width}px`).toEqual([]);
    // Every action stays reachable: on the bar, or in More.
    const more = page.getByRole("button", { name: "More", exact: true });
    if (width < 768) {
      await more.click();
      const menu = page.getByRole("menu", { name: "More" });
      for (const name of ["Check", "Comments", "Collaborate", "Share for review", "Help"]) await expect(menu.getByRole("menuitem", { name })).toBeVisible();
      await page.keyboard.press("Escape");
    } else {
      // Main actions stay on the bar; occasional tools are in More at every width.
      for (const name of ["Check", "Comments", "Collaborate", "Share for review"]) await expect(page.locator("header").getByRole("button", { name, exact: true })).toBeVisible();
      await more.click();
      const menu = page.getByRole("menu", { name: "More" });
      for (const name of ["Find and replace", "Snapshots", "Source content", "Help"]) await expect(menu.getByRole("menuitem", { name })).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await expect(page.locator("header").getByRole("button", { name: "Export" })).toBeVisible();
    await expect(page.locator("header").getByRole("button", { name: "Preview" })).toBeVisible();
  }
  // The More menu works: Comments opens the comments panel.
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("menuitem", { name: "Comments" }).click();
  await expect(page.getByRole("button", { name: "Comments" }).first()).toBeAttached();
});
