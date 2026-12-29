import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

/** Marking a phrase as being in another language, from the formatting toolbar: choose, change by typing a code, remove. */
async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("an author marks a phrase's language", async ({ page }) => {
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Phrases ${Date.now().toString(36)}`);
  await page.locator("label:has(input[name=template][value=blank])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const body = async () => JSON.stringify(await (await page.request.get(`/api/courses/${id}/export?format=json`)).json());

  const field = page.locator(".ed-block .cf-rich-edit").first();
  await field.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("We wish you bon appetit");
  // Select the last two words with the keyboard, no faster than a person can: keys within the same
  // millisecond arrive before the browser has drawn the text.
  await page.waitForTimeout(150);
  for (let i = 0; i < "bon appetit".length; i++) await page.keyboard.press("Shift+ArrowLeft", { delay: 15 });
  await page.getByRole("button", { name: "Language", exact: true }).click();
  const panel = page.getByRole("group", { name: "Language of the phrase" });
  await expect(panel.getByRole("searchbox", { name: "Language of “bon appetit”" })).toBeFocused();
  const axe = await settled(() => new AxeBuilder({ page }).include('[aria-label="Language of the phrase"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.type("fr");
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(field.locator('span[lang="fr"]')).toHaveText("bon appetit");
  await expect.poll(body).toContain('We wish you <span lang=\\"fr\\">bon appetit</span>');

  // A regional variety, by its code.
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await expect(panel.getByText("Marked as French")).toBeVisible();
  await panel.getByRole("searchbox", { name: "Change the language" }).fill("fr-ca");
  await panel.getByRole("button", { name: /Canadian French/ }).click();
  await expect.poll(body).toContain('<span lang=\\"fr-CA\\">bon appetit</span>');

  // Escape leaves it as it is; Remove takes it off; typing after the phrase isn't in it.
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expect.poll(body).toContain('bon appetit</span>!');
  await field.locator("span[lang]").dblclick();
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await panel.getByRole("button", { name: "Remove" }).click();
  await expect.poll(body).toContain("We wish you bon appetit!");
});

// The editor library puts the selection back 20 ms after a focus. On a busy page that came just after End had moved the
// caret, and the "!" replaced the selected words. Here it always comes then.
test("a key pressed right after Escape moves the caret, however busy the page is", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { hold: boolean; ran: number; setTimeout: unknown };
    w.hold = false;
    w.ran = 0;
    const held: (() => void)[] = [];
    const later = window.setTimeout.bind(window);
    w.setTimeout = (f: () => void, ms?: number, ...rest: unknown[]) => (w.hold && ms === 20 ? (held.push(f), 0) : later(f, ms, ...rest));
    let end = false;
    document.addEventListener("keydown", (e) => (end = e.key === "End"), true);
    document.addEventListener("selectionchange", () => {
      if (!end) return;
      end = false;
      for (const f of held.splice(0)) (w.ran++, f());
    }, true);
  });
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Caret ${Date.now().toString(36)}`);
  await page.locator("label:has(input[name=template][value=blank])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const field = page.locator(".ed-block .cf-rich-edit").first();
  await field.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("We wish you bon appetit");
  await page.waitForTimeout(150);
  for (let i = 0; i < "bon appetit".length; i++) await page.keyboard.press("Shift+ArrowLeft", { delay: 15 });
  await page.getByRole("button", { name: "Language", exact: true }).click();
  const panel = page.getByRole("group", { name: "Language of the phrase" });
  await expect(panel.getByRole("searchbox")).toBeFocused();
  await page.evaluate(() => void ((window as unknown as { hold: boolean }).hold = true));
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await page.keyboard.press("End");
  // The library's own timer did run, at that moment.
  await expect.poll(() => page.evaluate(() => (window as unknown as { ran: number }).ran)).toBeGreaterThan(1);
  await page.keyboard.type("!");
  await expect(field).toHaveText("We wish you bon appetit!");
});

test("an author marks words in a heading and a lesson title, and sees them listed", async ({ page }) => {
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Headings ${Date.now().toString(36)}`);
  await page.locator("label:has(input[name=template][value=blank])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const phrases = async () => ((await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).phrases as { text: string; lang: string }[]).map((p) => `${p.text}=${p.lang}`);

  // In a heading on the canvas, which carries it itself.
  const heading = page.locator(".ed-block h2 .cf-rich-edit").first();
  const words = async () => ((await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).lessons[0].blocks[0].content as { heading: string }).heading;
  await heading.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Finding hygge");
  await page.waitForTimeout(150);
  for (let i = 0; i < "hygge".length; i++) await page.keyboard.press("Shift+ArrowLeft", { delay: 15 });
  const button = page.getByRole("button", { name: "Language", exact: true });
  await button.click();
  const panel = page.getByRole("group", { name: "Language of the phrase" });
  await expect(panel.getByRole("searchbox", { name: "Language of “hygge”" })).toBeFocused();
  await page.keyboard.type("danish");
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expect.poll(words).toBe('Finding <span lang="da">hygge</span>');
  await expect(heading).toHaveText("Finding hygge");

  // In the lesson's title, which is an input. The same words again would show the language they have.
  const title = page.getByRole("textbox", { name: "Lesson title" });
  await title.fill("Joie de vivre");
  await expect(page.getByRole("toolbar", { name: "Text formatting" })).toBeHidden(); // the heading's, once it's left
  await title.press("Control+a");
  await button.click();
  await panel.getByRole("searchbox").fill("french");
  await panel.getByRole("button", { name: /^French/ }).first().click();
  await expect.poll(phrases).toEqual(["Joie de vivre=fr"]);
  await title.press("Control+a");
  await button.click();
  await expect(panel.getByText("Marked as French")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(title).toBeFocused();

  // Listed under Glossary and notes, where the language can be changed and entries removed.
  await page.getByRole("button", { name: "Glossary and notes" }).click();
  await expect(page.getByText("Words in other languages (1)")).toBeVisible();
  await page.getByRole("button", { name: "Joie de vivre", exact: true }).click();
  const select = page.getByRole("combobox", { name: "Language", exact: true });
  await expect(select).toHaveValue("fr");
  await select.selectOption({ label: "Norwegian Bokmål" });
  await expect.poll(phrases).toEqual(["Joie de vivre=nb"]);
  const axe = await settled(() => new AxeBuilder({ page }).include("main, [aria-label='Glossary and footnotes']").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
});
