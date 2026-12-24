import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Keyboard use of the studio's dialogs and menus. A dialog takes focus when it opens, keeps Tab inside, closes on
 * Escape and gives focus back to what opened it. A menu starts on its first item, moves with the arrow keys, and
 * closes on Escape or Tab.
 */
async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}
const holdsFocus = (l: Locator) => l.evaluate((el) => el.contains(document.activeElement));

async function newCourse(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Dialogs ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
}

const DIALOGS: { menu?: string; item?: string; button?: string; name: string | RegExp }[] = [
  { menu: "Export", item: "Share link…", name: "Share link" },
  { menu: "Export", item: "LMS link (LTI)…", name: "LMS link (LTI 1.3)" },
  { menu: "Export", item: "LMS package…", name: /LMS/ },
  { menu: "Export", item: "Language and translations…", name: /ranslations/ },
  { menu: "More", item: "Find and replace", name: "Find and replace" },
  { menu: "More", item: "Snapshots", name: /Snapshots/ },
  { menu: "More", item: "Source content", name: /Source content/ },
  { button: "Share for review", name: "Share for review" },
  { button: "Collaborate", name: /^Collaborate on “/ },
  { button: "Preview", name: "Learner preview" },
];

test("every editor dialog takes focus, keeps it, and gives it back", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page);
  await newCourse(page);
  const header = page.locator("header").first();
  for (const d of DIALOGS) {
    const opener = header.getByRole("button", { name: d.menu ?? d.button, exact: true });
    await opener.focus();
    await page.keyboard.press("Enter");
    if (d.item) {
      const item = page.getByRole("menu", { name: d.menu }).getByRole("menuitem", { name: d.item });
      await expect(item).toBeVisible();
      await item.focus();
      await page.keyboard.press("Enter");
    }
    const dialog = page.getByRole("dialog", { name: d.name });
    await expect(dialog, String(d.name)).toBeVisible();
    await expect.poll(() => holdsFocus(dialog), { message: `${d.name}: focus moves in` }).toBe(true);
    // The preview is a frame: Tab goes through the course inside it, which isn't ours to count.
    if (d.button !== "Preview") {
      for (const key of ["Tab", "Shift+Tab"])
        for (let i = 0; i < 30; i++) {
          await page.keyboard.press(key);
          if (!(await holdsFocus(dialog))) throw new Error(`${d.name}: ${key} left the dialog after ${i + 1} presses`);
        }
    }
    await page.keyboard.press("Escape");
    await expect(dialog, `${d.name}: Escape closes it`).toHaveCount(0);
    await expect(opener, `${d.name}: focus goes back`).toBeFocused();
  }
});

test("menus answer the arrow keys", async ({ page }) => {
  await signIn(page);
  await newCourse(page);
  for (const name of ["Export", "More"]) {
    const button = page.locator("header").first().getByRole("button", { name, exact: true });
    await button.focus();
    await page.keyboard.press("Enter");
    const items = page.getByRole("menu", { name }).getByRole("menuitem");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.last()).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu", { name })).toHaveCount(0);
    await expect(button).toBeFocused();
  }
  const lesson = page.getByRole("button", { name: /^Lesson options for/ }).first();
  await lesson.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "Lesson options" }).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(lesson).toBeFocused();

  // Admin → Members: the last row, which a long list has to scroll to.
  await page.goto("/admin/members");
  await page.setViewportSize({ width: 1280, height: 320 });
  const row = page.getByRole("button", { name: /^Actions for/ }).last();
  await row.click();
  const menu = page.getByRole("menu", { name: /^Actions for/ });
  await expect(menu.getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("End");
  await expect(menu.getByRole("menuitem").last()).toBeFocused();
  await page.waitForTimeout(400);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
});
