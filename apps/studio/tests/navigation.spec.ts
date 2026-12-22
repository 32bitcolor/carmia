import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// The studio's left navigation (sidebar on wide screens, drawer on small ones)
// and the course library's search, filters, sort and views.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
async function scan(page: Page, label: string) {
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("sidebar: every section, the current page marked, collapse remembered", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Courses" })).toHaveAttribute("aria-current", "page");
  for (const [name, url, heading] of [["In review", "/review", "In review"], ["Brand kits", "/brand", "Brand kits"], ["AI connections", "/settings/connections", null], ["Admin", "/admin", null]] as const) {
    await nav.getByRole("link", { name }).click();
    await page.waitForURL(url);
    await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    if (heading) await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
  await scan(page, "admin with sidebar");
  // The sidebar is grouped: the shared libraries sit under their own heading.
  await expect(nav.getByRole("list", { name: "Library" }).getByRole("link")).toHaveText(["Images", "Captures", "Question banks", "Brand kits"]);
  // Account settings and sign-out live in the menu on the person's name.
  const account = nav.locator('button[aria-haspopup="menu"]');
  await account.click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu.getByRole("menuitem")).toHaveText(["Account settings", "Notification settings", "Sign out"]);
  await expect(menu.getByRole("menuitem", { name: "Account settings" })).toBeFocused();
  await scan(page, "account menu");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(account).toBeFocused();
  await page.goto("/review");
  await scan(page, "review");

  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
  // Icons only, but every link keeps its accessible name.
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Brand kits" })).toBeVisible();
  await scan(page, "collapsed sidebar");
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeVisible();
});

test("small screens: a menu button opens the navigation as a drawer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const menu = page.getByRole("button", { name: "Open menu" });
  await expect(menu).toBeVisible();
  await menu.click();
  const drawer = page.getByRole("dialog", { name: "Menu" });
  await expect(drawer).toBeVisible();
  await expect(drawer.locator(":focus")).toHaveCount(1);
  await scan(page, "drawer");
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Brand kits" }).click();
  await page.waitForURL("/brand");
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
});

test("library: search, filters, sort and list view live in the URL", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const stamp = Date.now().toString(36);
  for (const t of [`Zebra onboarding ${stamp}`, `Aardvark safety ${stamp}`]) {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "New course" }).click();
    await page.fill("#title", t);
    await page.click("button:has-text('Create course')");
    await page.waitForURL(/\/courses\//);
  }
  await page.goto("/");
  await page.waitForLoadState("networkidle"); // hydrated: the search box is live
  await page.getByRole("searchbox", { name: /Search courses/ }).fill(stamp);
  await expect(page).toHaveURL(new RegExp(`q=${stamp}`));
  await expect(page.locator("main ul > li")).toHaveCount(2);
  await expect(page.getByText("2 of ")).toBeVisible();
  await page.getByRole("combobox", { name: "Sort by" }).selectOption("title");
  await expect(page).toHaveURL(/sort=title/);
  await expect(page.locator("main ul > li h2").first()).toHaveText(`Aardvark safety ${stamp}`);
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page).toHaveURL(/view=list/);
  await expect(page.getByRole("table", { name: "Courses" }).getByRole("row")).toHaveCount(3);
  await scan(page, "library list");
  // Accents and case don't matter; every word must match.
  await page.goto(`/?q=${encodeURIComponent(`ZÉBRA ${stamp}`)}`);
  await expect(page.locator("main ul > li")).toHaveCount(1);
  await page.goto(`/?q=${stamp}+nothing-like-this`);
  await expect(page.getByText("No courses match")).toBeVisible();
  await page.goto(`/?q=${stamp}&owner=me&status=draft`);
  await expect(page.locator("main ul > li")).toHaveCount(2);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).not.toHaveURL(/q=/);
});
