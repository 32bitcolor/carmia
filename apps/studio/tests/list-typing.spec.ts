import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** A list is typed straight down on the canvas, as in any word processor; and an interactive video's moments stay inside the video. */
async function newCourse(page: Page, block: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Typing ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.locator(".ed-block").first().waitFor();
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type(block);
  await page.keyboard.press("Enter");
  await expect(page.locator(".ed-block")).toHaveCount(2);
  return page.locator(".ed-block").nth(1);
}
type Content = { items: { id: string; text: string }[] };
const saved = async (page: Page) => {
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  const c = (await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()) as { lessons: { blocks: { content: Content }[] }[] };
  return c.lessons[0]!.blocks[1]?.content.items ?? []; // not saved yet
};
const words = async (page: Page) => (await saved(page)).map((x) => x.text.replace(/<br\s*\/?>/g, "⏎").replace(/<[^>]+>/g, "").replace(/(?:\u00a0|&nbsp;)$/, ""));

for (const layout of ["Bulleted", "Numbered", "Checklist", "Cards"])
  test(`${layout}: Enter starts the next item, Backspace joins it again, one undo each`, async ({ page }) => {
    const list = await newCourse(page, "List");
    if (layout !== "Bulleted") await page.getByRole("button", { name: new RegExp(`^${layout}`) }).or(page.getByRole("radio", { name: new RegExp(`^${layout}`) })).first().click();
    const items = list.getByRole("textbox", { name: /^Item \d+$/ });
    await expect(items).toHaveCount(3);
    await items.first().click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type("Lights", { delay: 20 });
    await page.keyboard.press("Enter");
    await expect(items).toHaveCount(4);
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.type("Alarm off", { delay: 20 });
    await expect.poll(() => words(page)).toEqual(["Lights", "Alarm off", "Point 2", "Point 3"]);

    // In the middle of an item, the words after the caret go along.
    for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft", { delay: 50 });
    await page.waitForTimeout(100);
    await page.keyboard.press("Enter");
    await expect.poll(() => words(page)).toEqual(["Lights", "Alarm", "off", "Point 2", "Point 3"]);
    await expect(items.nth(2)).toBeFocused();
    await page.keyboard.press("Backspace");
    await expect.poll(() => words(page)).toEqual(["Lights", "Alarm off", "Point 2", "Point 3"]);
    // The caret is where the two met: before "off".
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.type("s", { delay: 20 });
    await expect.poll(() => words(page)).toEqual(["Lights", "Alarm soff", "Point 2", "Point 3"]);

    await page.keyboard.press("Control+z");
    await page.keyboard.press("Control+z");
    await expect.poll(() => words(page)).toEqual(["Lights", "Alarm", "off", "Point 2", "Point 3"]);
    await page.keyboard.press("Control+z");
    await expect.poll(() => words(page)).toEqual(["Lights", "Alarm off", "Point 2", "Point 3"]);
    const ids = (await saved(page)).map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

test("a line break, a nested list and an empty item stay in their item", async ({ page }) => {
  const list = await newCourse(page, "List");
  const items = list.getByRole("textbox", { name: /^Item \d+$/ });
  await items.first().click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Lights");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("Front first");
  await expect.poll(() => words(page)).toEqual(["Lights⏎Front first", "Point 2", "Point 3"]);
  // Backspace at the very start of the list leaves it alone.
  await page.keyboard.press("Control+Home", { delay: 50 });
  await page.keyboard.press("Backspace");
  await expect(items).toHaveCount(3);
  // One empty item, not a run of them; Backspace takes it away and goes back to the end of the line above.
  await items.nth(1).click();
  await page.waitForTimeout(100); // the caret moves a moment after the press
  await page.keyboard.press("End", { delay: 50 });
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(4);
  await expect(items.nth(2)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(items).toHaveCount(4);
  await page.keyboard.press("Backspace");
  await expect(items).toHaveCount(3);
  await page.keyboard.type("!");
  await expect.poll(() => words(page)).toEqual(["Lights⏎Front first", "Point 2!", "Point 3"]);
  // "- " starts a list inside the item: Enter is its own there.
  await items.nth(2).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("- one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  await expect(items).toHaveCount(3);
  await expect(items.nth(2).locator("li")).toHaveText(["one", "two"]);
});

test("an interactive video's next question lands inside the video, and one past its end says what happens", async ({ page }) => {
  const video = await newCourse(page, "Interactive video");
  const file = { name: "sbi-intro.mp4", mimeType: "video/mp4", buffer: readFileSync(new URL("../../player/public/golden/sbi-intro.mp4", import.meta.url)) };
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), video.getByRole("button", { name: /Upload/ }).first().click()]);
  await picker.setFiles(file);
  const length = await video.locator("video").evaluate(async (el) => {
    const v = el as HTMLVideoElement;
    if (!v.duration) await new Promise((r) => v.addEventListener("loadedmetadata", r, { once: true }));
    return v.duration;
  });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /^Add question$/i }).first().click();
  const at = page.getByRole("textbox", { name: "Pause the video at" });
  const [m, s] = (await at.inputValue()).split(":").map(Number);
  expect(m! * 60 + s!).toBeLessThan(length);
  await expect(page.getByText(/The video ends at/)).toHaveCount(0);
  await at.fill("0:35");
  await expect(page.getByText("The video ends at 0:06. Learners get this question when it's over.")).toBeVisible();
});

test("Backspace in an empty item takes away that item, never the block", async ({ page }) => {
  const list = await newCourse(page, "List");
  const items = list.getByRole("textbox", { name: /^Item \d+$/ });
  // The last item, then one in the middle.
  for (const n of [2, 1]) {
    await items.nth(n).click();
    await page.waitForTimeout(150);
    await page.keyboard.press("End", { delay: 50 });
    await page.keyboard.press("Enter");
    await expect(items).toHaveCount(4);
    await page.waitForTimeout(150);
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(300);
    await expect(items).toHaveCount(3);
    await expect(items.nth(n)).toBeFocused();
  }
  await expect(page.locator(".ed-block")).toHaveCount(2);
});

test("typed faster than the page redraws, every letter still lands in its own item", async ({ page }) => {
  const list = await newCourse(page, "List");
  const items = list.getByRole("textbox", { name: /^Item \d+$/ });
  await items.last().click();
  await page.waitForTimeout(150);
  await page.keyboard.press("Control+a");
  // Every key is sent at once, none waiting for the page to answer the one before.
  const burst = (keys: string[]) => Promise.all(keys.map((k) => page.keyboard.press(k)));
  const lines = ["Lights", "Alarm", "Doors", "Keys", "Safe", "Blinds", "Till", "Heating"];
  await burst([...lines.join("\n")].map((c) => (c === "\n" ? "Enter" : c)));
  await expect.poll(async () => (await words(page)).slice(2)).toEqual(lines);
  // An empty item taken away: the next letters go on at the end of the line above.
  await burst(["Enter", "Backspace", "!", "?"]);
  await expect.poll(async () => (await words(page)).slice(2)).toEqual([...lines.slice(0, -1), "Heating!?"]);
});
