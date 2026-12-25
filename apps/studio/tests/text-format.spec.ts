import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { paste } from "./paste";
import { unzipSync } from "fflate";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { settled } from "./steady.ts";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

// The bar over selected text, on body text and on headings: stored cleanly and shown on the canvas.
async function course(page: Page) {
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Format ${Date.now().toString(36)}`);
  await page.locator("label:has(input[name=template][value=blank])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  return async () => ((await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).lessons[0].blocks[0].content as { heading: string; body: string });
}
const select = async (page: Page, n: number) => {
  await page.waitForTimeout(150);
  for (let i = 0; i < n; i++) await page.keyboard.press("Shift+ArrowLeft", { delay: 12 });
};

test("body text: every tool in the bar", async ({ page }) => {
  const saved = await course(page);
  const body = page.locator(".ed-block .cf-rich-edit").last();
  await body.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Plain words");
  await select(page, 5);
  const bar = page.getByRole("toolbar", { name: "Text formatting" });
  const tool = (name: string) => bar.getByRole("button", { name, exact: true });
  await expect(bar).toBeVisible();
  // Everything fits in two rows on a computer.
  expect((await bar.boundingBox())!.height).toBeLessThan(90);
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="toolbar"][aria-label="Text formatting"]').options({ rules: { "label-content-name-mismatch": { enabled: true } } }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await tool("Align").click();
  await bar.getByRole("group", { name: "Align" }).getByRole("button", { name: "Center" }).click();
  await expect.poll(async () => (await saved()).body).toBe('<p style="text-align: center">Plain words</p>');
  await expect(body.locator("p")).toHaveCSS("text-align", "center");

  await tool("Strikethrough").click();
  await tool("Superscript").click();
  await tool("Subscript").click(); // the two exclude each other
  await expect.poll(async () => (await saved()).body).toBe('<p style="text-align: center">Plain <s><sub>words</sub></s></p>');
  await tool("Clear formatting").click();
  await expect.poll(async () => (await saved()).body).toBe("<p>Plain words</p>");

  await tool("Text color").click();
  await page.getByRole("button", { name: "Color #dc2626" }).click();
  await tool("Larger").click();
  await tool("Letter spacing").click();
  await bar.getByRole("group", { name: "Letter spacing" }).getByRole("button", { name: "+2", exact: true }).click();
  await expect.poll(async () => (await saved()).body).toMatch(/^<p>Plain <span style="color: #dc2626; font-size: \d+px; letter-spacing: 2px">words<\/span><\/p>$/);
  await bar.getByRole("combobox", { name: "Paragraph style" }).selectOption({ label: "Heading 3" });
  await tool("Line height").click();
  await bar.getByRole("group", { name: "Line height" }).getByRole("button", { name: "2", exact: true }).click();
  await tool("Move in").click();
  await expect.poll(async () => (await saved()).body).toMatch(/^<h3 style="line-height: 2; margin-left: 2em">Plain /);
  await tool("Clear formatting").click();
  await expect.poll(async () => (await saved()).body).toBe("<p>Plain words</p>");

  // A link, typed as people type them.
  await tool("Link").click();
  await page.getByRole("textbox", { name: "Web address or email" }).fill("example.com/a");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <a href="https://example.com/a">words</a></p>');
  // Clearing the look keeps what means something.
  await tool("Bold").click();
  await tool("Clear formatting").click();
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <a href="https://example.com/a">words</a></p>');
});

test("a heading has the bar too, stays one line, and is plain words until formatted", async ({ page }) => {
  const saved = await course(page);
  const heading = page.locator(".ed-block h2 .cf-rich-edit").first();
  await heading.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Q&A for <new> people");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved()).heading).toBe("Q&A for <new> people");
  await select(page, 6);
  const bar = page.getByRole("toolbar", { name: "Text formatting" });
  await expect(bar.getByRole("button", { name: "Bulleted list" })).toHaveCount(0);
  await bar.getByRole("button", { name: "Highlight", exact: true }).click();
  await page.getByRole("button", { name: "Color #fef08a" }).click();
  await expect.poll(async () => (await saved()).heading).toBe('Q&amp;A for &lt;new&gt; <span style="background-color: #fef08a">people</span>');
  await bar.getByRole("button", { name: "Align", exact: true }).click();
  await bar.getByRole("button", { name: "Right" }).click();
  await expect.poll(async () => (await saved()).heading).toMatch(/^<p style="text-align: right">Q&amp;A for/);
  await bar.getByRole("button", { name: "Clear formatting" }).click();
  await bar.getByRole("button", { name: "Highlight", exact: true }).click();
  await page.getByRole("button", { name: "None" }).click();
  await expect.poll(async () => (await saved()).heading).toBe("Q&A for <new> people");
  // The side panel shows and edits the same words.
  await expect(page.locator('aside[aria-label="Block settings"]').getByRole("textbox", { name: "Heading" })).toHaveText("Q&A for <new> people");
});

test("pasting from Word or a web page brings the words, not the look", async ({ page }) => {
  const saved = await course(page);
  await page.locator(".ed-block .cf-rich-edit").last().click();
  await page.keyboard.press("Control+a");
  await paste(page.locator(":focus"), { text: "Big bold", html: '<p class="MsoNormal" style="text-align:center;color:red"><span style="font-size:40px" lang="de">Big</span> <b style="color:blue">bold</b></p>' });
  await expect.poll(async () => (await saved()).body).toBe("<p>Big <strong>bold</strong></p>");
});

test("bars go away when they're not in use: one text bar, one block bar, never both", async ({ page }) => {
  await course(page);
  await page.click(".ed-inserter--always button");
  await page.getByRole("combobox", { name: "Search blocks" }).last().fill("Statement");
  await page.getByRole("listbox", { name: "Blocks" }).last().getByRole("option", { name: /^Statement\b/ }).first().click();
  await expect(page.locator(".ed-block")).toHaveCount(2);
  const [heading, body, statement] = [page.locator(".ed-block h2 .cf-rich-edit").first(), page.locator(".ed-block").first().locator(".cf-prose .cf-rich-edit, .cf-rich-edit").last(), page.locator('[data-cf-block="statement"] .cf-rich-edit').first()];
  const bars = page.getByRole("toolbar", { name: "Text formatting" });
  const blockBars = () => page.locator(".ed-toolbar").evaluateAll((els) => els.filter((e) => getComputedStyle(e).opacity !== "0").length);

  for (const [el, words] of [[heading, "Laptops lost on trains every Monday"], [body, "A store manager leaves a laptop on the train, and what happens next was decided long before that day."], [statement, "Set it up once, and a bad day stays a small problem for everyone"]] as const) {
    await el.click();
    await page.keyboard.press("Control+a");
    await page.keyboard.type(words);
  }
  // From text to text by mouse, using a tool on the way: only the text in use has a bar. (The bar sits over the line
  // below, so each press is on words to its side.)
  // At a person's pace: with no time between the clicks, Firefox on a busy machine sometimes selects nothing.
  const word = (el: typeof body, x: number) => el.dblclick({ position: { x, y: 12 }, delay: 50 });
  await word(body, 20);
  await expect(bars.filter({ visible: true })).toHaveCount(1);
  await bars.filter({ visible: true }).getByRole("button", { name: "Bold" }).click();
  await expect.poll(blockBars).toBe(0);
  let side = false;
  for (const next of [statement, heading, body, statement]) {
    await word(next, side ? 20 : 560);
    side = !side;
    await expect(bars.filter({ visible: true })).toHaveCount(1);
    await expect.poll(blockBars).toBe(0);
  }
  // It keeps to the page: never over the lesson list or the settings.
  await word(body, 20);
  const [bar, canvas] = [(await bars.filter({ visible: true }).boundingBox())!, (await page.locator('main[aria-label="Lesson canvas"]').boundingBox())!];
  expect(bar.x).toBeGreaterThanOrEqual(canvas.x);
  expect(bar.x + bar.width).toBeLessThanOrEqual(canvas.x + canvas.width + 1);
  // Escape puts it away; so does the empty canvas, and a field in the side panel.
  await page.keyboard.press("Escape");
  await expect(bars.filter({ visible: true })).toHaveCount(0);
  await word(heading, 20);
  await expect(bars.filter({ visible: true })).toHaveCount(1);
  await page.locator('main[aria-label="Lesson canvas"]').click({ position: { x: 6, y: 300 } });
  await expect(bars.filter({ visible: true })).toHaveCount(0);

  // Block bars: the selected block's, or the one being pointed at instead.
  await page.locator(".ed-block").first().click({ position: { x: 12, y: 12 } });
  await expect.poll(blockBars).toBe(1);
  await page.locator(".ed-block").nth(1).hover({ position: { x: 12, y: 12 } });
  await expect.poll(blockBars).toBe(1);
  await expect(page.locator(".ed-block").nth(1).locator(".ed-toolbar")).toHaveCSS("opacity", "1");
});

test("a font for some words, and a formula in the sentence", async ({ page }) => {
  test.setTimeout(90_000);
  const saved = await course(page);
  const body = page.locator(".ed-block .cf-rich-edit").last();
  const bar = page.getByRole("toolbar", { name: "Text formatting" });
  const tool = (name: string) => bar.getByRole("button", { name, exact: true });
  await body.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Plain words");
  await select(page, 5);
  await tool("Font: Usual font").click();
  await bar.getByRole("group", { name: "Font" }).getByRole("button", { name: "Heading font" }).click();
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <span style="font-family: heading">words</span></p>');
  await tool("Font: Heading font").click();
  await bar.getByRole("textbox", { name: "Search fonts" }).fill("fraun");
  await bar.getByRole("button", { name: "Fraunces", exact: true }).click();
  await expect.poll(async () => (await saved()).body).toBe(`<p>Plain <span style="font-family: 'Fraunces Variable'">words</span></p>`);
  await expect(body.locator("span[style]")).toHaveCSS("font-family", /Fraunces Variable/);
  await expect(tool("Font: Fraunces")).toBeVisible();

  // A formula from the bar, starting from the selected words.
  await tool("Clear formatting").click();
  await tool("Formula").click();
  const latex = page.getByRole("textbox", { name: "Formula (LaTeX)" });
  await expect(latex).toHaveValue("words");
  await latex.fill("\\frac{");
  await expect(bar.getByRole("button", { name: "Add formula" })).toBeDisabled();
  await latex.fill("a < b");
  await expect(bar.getByLabel("Preview").locator("math")).toBeVisible();
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="toolbar"][aria-label="Text formatting"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <span data-math="a \\lt b"></span></p>');
  await expect(body.locator(".ed-math math")).toBeVisible();

  // Select it to change it; type one between dollar signs.
  await body.locator(".ed-math").click();
  await tool("Formula").click();
  await expect(latex).toHaveValue("a \\lt b");
  await latex.fill("x^2");
  await bar.getByRole("button", { name: "Change formula" }).click();
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <span data-math="x^2"></span></p>');
  await body.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" costs $5 or $6, $$y^2$$ ok");
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <span data-math="x^2"></span> costs $5 or $6, <span data-math="y^2"></span> ok</p>');
  await select(page, 2);
  await tool("Select all the text").click();
  await page.keyboard.type("New");
  await expect.poll(async () => (await saved()).body).toBe("<p>New</p>");
});

test("an uploaded font for some words goes with the course: theme changes and packages keep it", async ({ page }) => {
  test.setTimeout(120_000);
  const saved = await course(page);
  const at = page.url();
  const id = at.split("/courses/")[1]!.split("?")[0]!;
  // Real font files that aren't among Carmia's own.
  const file = join(process.cwd(), "../../packages/blocks/node_modules/katex/dist/fonts/KaTeX_Script-Regular.ttf");
  const up = await page.request.post("/api/fonts?license=1&name=KaTeX_Script-Regular.ttf", { data: readFileSync(file), headers: { "content-type": "application/octet-stream" } });
  expect(up.ok()).toBe(true);
  const family = ((await (await page.request.get("/api/fonts")).json()) as { families: { name: string }[] }).families.find((f) => /katex/i.test(f.name))!.name;
  await page.goto(at);
  await page.waitForSelector(".ed-block");
  const body = page.locator(".ed-block .cf-rich-edit").last();
  const bar = page.getByRole("toolbar", { name: "Text formatting" });
  await body.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Signed by Ana");
  await select(page, 3);
  await bar.getByRole("button", { name: "Font: Usual font" }).click();
  await bar.getByRole("button", { name: new RegExp(`^${family}`) }).click();
  await expect.poll(async () => (await saved()).body).toBe(`<p>Signed by <span style="font-family: '${family}'">Ana</span></p>`);
  type C = { theme: { preset: string; textFonts?: { family: string; src: string }[] } };
  const json = async () => (await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()) as C;
  expect((await json()).theme.textFonts?.map((f) => f.family)).toEqual([family]);
  await expect.poll(() => page.evaluate((f) => [...document.fonts].some((x) => x.family.replace(/"/g, "") === f && x.status === "loaded"), family)).toBe(true);

  // Another theme keeps it.
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Theme" });
  const look = async () => JSON.stringify({ ...(await json()).theme, textFonts: undefined });
  const was = await look();
  await dlg.getByRole("radiogroup", { name: "Starter themes" }).getByRole("radio", { name: /Atelier/ }).click();
  await expect.poll(look).not.toBe(was);
  expect((await json()).theme.textFonts?.map((f) => f.family)).toEqual([family]);

  // And the package holds the file, so it shows in any LMS.
  const zip = unzipSync(new Uint8Array(await (await page.request.get(`/api/courses/${id}/export?format=web`)).body()));
  const src = (await json()).theme.textFonts![0]!.src.split("/").at(-1)!;
  expect(Object.keys(zip).some((n) => n.endsWith(src))).toBe(true);
});

test("a link to a website opens in a new tab, a new window or the same tab", async ({ page }) => {
  const saved = await course(page);
  const body = page.locator(".ed-block .cf-rich-edit").last();
  await body.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.type("Plain words");
  await select(page, 5);
  const bar = page.getByRole("toolbar", { name: "Text formatting" });
  const link = bar.getByRole("button", { name: "Link", exact: true });
  const address = bar.getByRole("textbox", { name: "Web address or email" });
  const choice = (name: string) => bar.getByRole("radio", { name });
  await link.click();
  await expect(choice("New tab")).toBeChecked();
  await address.fill("example.com/guide");
  await bar.getByText("New window").click();
  await expect(bar).toContainText("Phones open a tab instead");
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/link.png` });
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="toolbar"][aria-label="Text formatting"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await bar.getByRole("button", { name: "Add link" }).click();
  await expect.poll(async () => (await saved()).body).toBe('<p>Plain <a data-open="window" href="https://example.com/guide">words</a></p>');

  // Opened again it says what it is; by keyboard, the arrows change it.
  await body.locator("a").dblclick();
  await link.click();
  await expect(choice("New window")).toBeChecked();
  await choice("New window").focus();
  await page.keyboard.press("ArrowRight");
  await expect(choice("Same tab")).toBeChecked();
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await saved()).body).toContain('data-open="same"');
  // In the preview it opens beside the editor, so the author keeps their place.
  await page.context().route("https://example.com/**", (r) => r.fulfill({ contentType: "text/html", body: "<p>The guide</p>" }));
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const [beside] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("dialog", { name: "Learner preview" }).frameLocator("iframe").getByRole("link", { name: "words" }).click()]);
  await expect(beside.getByText("The guide")).toBeVisible();
  await beside.close();
  await expect(page.getByRole("dialog", { name: "Learner preview" })).toBeVisible();
  // Kept through a reload, bold on top of it, and undone in one step.
  await page.reload();
  await expect(async () => {
    await page.locator(".ed-block .cf-rich-edit").last().locator("a").dblclick();
    await expect(bar).toBeVisible({ timeout: 2000 }); // the editor may still be starting
  }).toPass();
  await bar.getByRole("button", { name: "Bold", exact: true }).click();
  await expect.poll(async () => (await saved()).body).toContain('data-open="same"');
  await link.click();
  await expect(choice("Same tab")).toBeChecked();
  await bar.getByText("New tab", { exact: true }).click();
  await bar.getByRole("button", { name: "Change link" }).click();
  await expect.poll(async () => (await saved()).body).not.toContain("data-open"); // the usual isn't written down
  // An email has nowhere to choose.
  await link.click();
  await address.fill("help@example.com");
  await expect(choice("New tab")).toHaveCount(0);
  await bar.getByRole("button", { name: "Change link" }).click();
  await expect.poll(async () => (await saved()).body).toContain('href="mailto:help@example.com"');
});
