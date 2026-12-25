import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Purpose-built block panels: layouts chosen by picture, items added, edited, duplicated, reordered
// and deleted from the panel, every change reaching the canvas, and no WCAG 2.2 AA violations.
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];

async function newCourse(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Panels ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForLoadState("networkidle");
}

async function insert(page: Page, name: string, label: string) {
  await page.getByRole("button", { name: "Add block" }).click();
  const library = page.getByRole("dialog", { name: "Insert block" });
  await page.keyboard.type(label);
  await library.getByRole("option", { name: new RegExp(`^${label}\\b`) }).first().click();
  const settings = page.getByRole("complementary", { name: "Block settings" });
  const block = page.locator(`.ed-block:has([data-cf-block="${name}"])`).last();
  if (!(await settings.isVisible())) await block.getByRole("button", { name: "Block settings" }).click();
  await expect(settings).toBeVisible();
  return { settings, block };
}

async function axe(page: Page) {
  const r = await settled(() => new AxeBuilder({ page }).include('[aria-label="Block settings"]').withTags(TAGS).analyze());
  return r.violations.map((v) => `${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")}`);
}

test("flashcards: a panel made for cards", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await newCourse(page);
  const { settings, block } = await insert(page, "flashcards", "Flashcards");

  // Layout by picture.
  const layout = settings.getByRole("radiogroup", { name: "Layout" });
  await layout.getByRole("radio", { name: /Stack/ }).click();
  await expect(layout.getByRole("radio", { name: /Stack/ })).toHaveAttribute("aria-checked", "true");
  await expect(block.locator(".cf-stack")).toBeVisible();
  await layout.getByRole("radio", { name: /Grid/ }).click();
  await expect(block.locator(".cf-cardgrid")).toBeVisible();

  // Add a card, write its front and back.
  const cards = settings.getByRole("list", { name: "Cards" }).or(settings.locator('[aria-label="Cards"]'));
  const before = await cards.locator("> *").count();
  await settings.getByRole("button", { name: "Add card" }).click();
  await expect(cards.locator("> *")).toHaveCount(before + 1);
  const front = settings.getByRole("textbox", { name: "Text" }).last();
  await front.click();
  await page.keyboard.type("What does SSO stand for?");
  await expect(block).toContainText("What does SSO stand for?");
  await settings.getByRole("tab", { name: "Back" }).click();
  await settings.getByRole("textbox", { name: "Text" }).last().click();
  await page.keyboard.type("Single sign-on");
  await expect(settings.getByText("Back: Single sign-on")).toBeVisible();

  // A picture side offers its own choices; fill shows the picture prompt.
  await settings.getByRole("radiogroup", { name: "This side shows" }).getByRole("radio", { name: "Fill" }).click();
  await expect(settings.getByText("Drop or paste a picture, or")).toBeVisible();
  await settings.getByRole("radiogroup", { name: "This side shows" }).getByRole("radio", { name: "Text" }).click();

  // Duplicate, move up, delete from the row menu.
  const last = before;
  await settings.getByRole("button", { name: `card ${last + 1} actions` }).click();
  await settings.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(cards.locator("> *")).toHaveCount(before + 2);
  await settings.getByRole("button", { name: `card ${last + 2} actions` }).click();
  await settings.getByRole("menuitem", { name: "Move up" }).click();
  await settings.getByRole("button", { name: "card 1 actions" }).click();
  await settings.getByRole("menuitem", { name: "Delete" }).click();
  await expect(cards.locator("> *")).toHaveCount(before + 1);
  await expect(block).toContainText("What does SSO stand for?");

  expect(await axe(page)).toEqual([]);
});

test("image and process: only what the layout uses", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await newCourse(page);
  const { settings } = await insert(page, "image", "Image");
  const layout = settings.getByRole("radiogroup", { name: "Layout" });

  // Centered: a caption and a shape, no heading.
  await expect(settings.getByLabel("Caption")).toBeVisible();
  await expect(settings.getByRole("radiogroup", { name: "Shape" })).toBeVisible();
  await expect(settings.getByLabel("Heading")).toHaveCount(0);
  // Text on picture: heading, position and darkness; no caption, no zoom.
  await layout.getByRole("radio", { name: /Text on picture/ }).click();
  await expect(settings.getByLabel("Heading")).toBeVisible();
  await expect(settings.getByRole("radiogroup", { name: "Text position" })).toBeVisible();
  await expect(settings.getByLabel("Darken the picture")).toBeVisible();
  await expect(settings.getByLabel("Caption")).toHaveCount(0);
  await expect(settings.getByRole("switch", { name: "Zoom to full screen" })).toHaveCount(0);
  // Picture and text: which side and how wide.
  await layout.getByRole("radio", { name: /Picture and text/ }).click();
  await expect(settings.getByRole("radiogroup", { name: "Picture on the" })).toBeVisible();
  await expect(settings.getByRole("radiogroup", { name: "Picture width" })).toBeVisible();
  expect(await axe(page)).toEqual([]);

  // Process: a timeline asks for dates.
  const p = await insert(page, "process", "Process");
  await p.settings.getByRole("radiogroup", { name: "Layout" }).getByRole("radio", { name: /Timeline/ }).click();
  await p.settings.getByRole("button", { name: "Add event" }).click();
  await expect(p.settings.getByLabel("Date")).toBeVisible();
  await p.settings.getByLabel("Date").fill("Q3 2026");
  await expect(p.block).toContainText("Q3 2026");
  expect(await axe(page)).toEqual([]);

  // Searching the library by a block's name puts that block first: Enter inserts it.
  const count = await page.locator('.ed-block:has([data-cf-block="process"])').count();
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type("process");
  await page.keyboard.press("Enter");
  await expect(page.locator('.ed-block:has([data-cf-block="process"])')).toHaveCount(count + 1);
});

test("a button's website opens in a new tab, a new window or the same tab", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await newCourse(page);
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  const action = async () => {
    const c = (await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()) as { lessons: { blocks: { type: string; content: { items: { action: object }[] } }[] }[] };
    return c.lessons.flatMap((l) => l.blocks).filter((b) => b.type === "button").at(-1)?.content.items[0]?.action;
  };
  const { settings } = await insert(page, "button", "Button");
  await settings.getByRole("textbox", { name: "Web address" }).fill("https://example.com/guide");
  const choice = (name: string) => settings.getByRole("radio", { name, exact: true });
  await expect(choice("New tab")).toBeChecked();
  await settings.getByText("New window", { exact: true }).click();
  await expect(settings.getByText("Phones open a tab instead")).toBeVisible();
  await expect.poll(action).toEqual({ kind: "url", url: "https://example.com/guide", opens: "window" });
  // By keyboard; and the usual isn't written down.
  await choice("New window").focus();
  await page.keyboard.press("ArrowRight");
  await expect(choice("Same tab")).toBeChecked();
  await expect.poll(action).toMatchObject({ opens: "same" });
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/button-opens.png` });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0); // only the panel scrolls
  expect(await axe(page)).toEqual([]);
  await settings.getByText("New tab", { exact: true }).click();
  await expect.poll(action).toEqual({ kind: "url", url: "https://example.com/guide" });
  // An email has nowhere to choose.
  await settings.getByRole("radio", { name: "Email" }).click();
  await expect(choice("New tab")).toHaveCount(0);
});
