// Going to another lesson: a screen reader hears its title, and the keyboard goes on from there. Before, focus was lost
// with the button that was pressed, so nothing was said and Tab started over at the top of the page.
import { expect, test, type Page } from "@playwright/test";

const text = (id: string) => ({ id, type: "text", content: { body: `<p>Words and <a href="https://example.com/${id}">a link ${id}</a></p>` } });
const course = { id: "c", title: "Safety", glossary: [{ id: "g", term: "Alarm", definition: "<p>It rings.</p>" }], lessons: [{ id: "l1", title: "One", blocks: [text("a")] }, { id: "l2", title: "Two", blocks: [text("b")] }] };
async function open(page: Page, hash = "", phone = false) {
  if (phone) await page.setViewportSize({ width: 390, height: 844 });
  await page.route((u) => u.pathname === "/_test/focus.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
  await page.goto(`/?src=/_test/focus.json${hash}`);
}
const title = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

for (const reducedMotion of ["no-preference", "reduce"] as const)
  test(`each way to another page puts the keyboard on its title (motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page);
    const start = page.getByRole("button", { name: /Start course/ });
    await start.waitFor();
    expect(await page.evaluate(() => document.activeElement === document.body), "opening a course takes nothing").toBe(true);
    await start.press("Enter");
    await expect(title(page, "One")).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "a link a" })).toBeFocused();
    await page.locator(".cf-next").press("Enter");
    await expect(title(page, "Two")).toBeFocused();
    await page.locator(".cf-lesson-link").first().press("Enter");
    await expect(title(page, "One")).toBeFocused();
    await page.goBack();
    await expect(title(page, "Two")).toBeFocused();
  });

test("phone: a lesson chosen in the menu", async ({ page }) => {
  await open(page, "#/lesson/l1", true);
  await title(page, "One").waitFor();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  await page.getByRole("button", { name: "Open course menu" }).click();
  await page.locator(".cf-lesson-link").nth(1).click();
  await expect(title(page, "Two")).toBeFocused();
  await page.waitForTimeout(500); // the menu has closed, and didn't take the keyboard back
  await expect(title(page, "Two")).toBeFocused();
});

test("a link to one block goes to the block, not the title", async ({ page }) => {
  await open(page, "#/lesson/l1");
  await title(page, "One").waitFor();
  await page.evaluate(() => void (location.hash = "#/lesson/l2/b"));
  await expect(page.locator("#block-b")).toBeFocused();
});
