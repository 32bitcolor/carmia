import { expect, test, type Page } from "@playwright/test";

/** Typing a search and picking a filter straight after keeps both: the search waits a moment, and must not undo the filter. */
async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

for (const [where, path, box, filter, value, param] of [
  ["courses", "/", /^Search courses/, "Sort by", "title", "sort"],
  ["images", "/images", "Search images", "Sort", "name", "sort"],
] as const)
  test(`${where}: a filter picked while the search is waiting is kept`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    // Both within the same moment, as a quick person (or a screen reader's shortcut) does.
    await page.getByRole("searchbox", { name: box }).fill("feedback");
    await page.getByRole("combobox", { name: filter, exact: true }).selectOption(value);
    await page.waitForTimeout(1200);
    const q = new URL(page.url()).searchParams;
    expect([q.get("q"), q.get(param)]).toEqual(["feedback", value]);
    // And the search still works by itself, and clears.
    await page.getByRole("searchbox", { name: box }).fill("");
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBeNull();
    expect(new URL(page.url()).searchParams.get(param)).toBe(value);
  });
