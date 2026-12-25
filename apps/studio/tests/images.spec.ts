import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { settled } from "./steady.ts";

// The image library: folders (nested), uploading into a folder, labels in bulk, editing an
// image's details, search, stale and unused views, archive and restore, deleting unused images,
// and deleting a folder (its contents move up).
const DB = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}
const png = (r: number, g: number, b: number) => sharp({ create: { width: 64, height: 48, channels: 3, background: { r, g, b } } }).png().toBuffer();

test("folders, uploads, labels, details, freshness, archive and delete", async ({ page }) => {
  test.setTimeout(120_000);
  const stamp = Date.now().toString(36);
  const top = `Product ${stamp}`;
  const sub = `Admin ${stamp}`;
  const label = `onboarding-${stamp}`;
  await signIn(page);
  await page.goto("/images");
  await page.waitForLoadState("networkidle");
  const folders = page.getByRole("navigation", { name: "Image folders" });

  // A folder, and a subfolder inside it.
  await folders.getByRole("button", { name: "New folder" }).click();
  await page.getByRole("dialog").getByLabel("Folder name").fill(top);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await folders.getByRole("button", { name: new RegExp(`^${top}`) }).click();
  await expect(page.locator("#library-view")).toContainText(top);
  await page.getByRole("button", { name: "New subfolder" }).click();
  await page.getByRole("dialog").getByLabel("Folder name").fill(sub);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await page.getByRole("list", { name: "Folders here" }).getByRole("button", { name: new RegExp(`^${sub}`) }).click();
  await expect(page.locator("#library-view")).toContainText(sub);

  // Upload two images straight into the subfolder.
  await page.locator('input[type="file"]').setInputFiles([
    { name: `red-${stamp}.png`, mimeType: "image/png", buffer: await png(220, 40, 40) },
    { name: `blue-${stamp}.png`, mimeType: "image/png", buffer: await png(40, 60, 220) },
  ]);
  await expect(page.getByText(`Uploaded 2 images to ${sub}.`)).toBeVisible({ timeout: 20_000 });
  const grid = page.getByRole("list", { name: "Images" });
  await expect(grid.getByRole("listitem")).toHaveCount(2);
  await expect(folders.getByRole("button", { name: new RegExp(`^${sub}\\s*2$`) })).toBeVisible();
  const axe = await settled(() => new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);

  // Label both in one go; the label appears in the sidebar and filters.
  await page.getByRole("button", { name: "Select all shown" }).click();
  await expect(page.getByRole("region", { name: "Selected images" })).toContainText("2 selected");
  await page.getByRole("region", { name: "Selected images" }).getByRole("button", { name: "Label" }).click();
  await page.getByLabel("Label", { exact: true }).fill(label);
  await page.getByRole("button", { name: `Create “${label}”` }).click();
  await expect(page.getByText(`Labeled 2 “${label}”.`)).toBeVisible();
  await expect(grid.getByText(label)).toHaveCount(2);

  // Details: rename one and give it alt text; search finds it by alt text.
  await grid.getByRole("button", { name: `red-${stamp}` }).click();
  const details = page.getByRole("dialog", { name: `red-${stamp}` });
  await details.getByLabel("Name").fill(`Red swatch ${stamp}`);
  await details.getByLabel(/^Alt text/).fill(`A solid red rectangle ${stamp}`);
  await details.getByRole("button", { name: "Save" }).click();
  const open = page.getByRole("dialog");
  await expect(open.getByRole("status")).toHaveText("Saved.");
  await expect(open).toContainText("Uploaded or imported image");
  await expect(open).toContainText("Not used in any course");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await page.goto(`/images?q=${encodeURIComponent(`solid red rectangle ${stamp}`)}`);
  await expect(page.getByRole("list", { name: "Images" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Images" })).toContainText(`Red swatch ${stamp}`);

  // Label filter (from the URL, as the sidebar sets it) and list view.
  await page.goto(`/images?label=${encodeURIComponent(label)}&view=list`);
  await expect(page.getByRole("table")).toContainText(`Red swatch ${stamp}`);
  await expect(page.getByRole("table")).toContainText(`blue-${stamp}`);
  await expect(page.getByRole("table")).toContainText(sub);

  // Stale: an image uploaded long ago is flagged and listed under Stale.
  const db = new pg.Client(DB);
  await db.connect();
  try {
    await db.query(`update "Asset" set "createdAt" = now() - interval '400 days' where name = $1`, [`blue-${stamp}.png`]);
  } finally {
    await db.end();
  }
  await page.goto(`/images?fresh=stale&label=${encodeURIComponent(label)}`);
  await expect(page.getByRole("list", { name: "Images" }).getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Images" })).toContainText("Stale");
  await page.goto(`/images?added=older&label=${encodeURIComponent(label)}`);
  await expect(page.getByRole("list", { name: "Images" })).toContainText(`blue-${stamp}`);

  // Archive one: it leaves the folder and shows under Archived; restore brings it back.
  await page.goto(`/images?label=${encodeURIComponent(label)}`);
  await page.getByRole("checkbox", { name: `Select blue-${stamp}` }).check({ force: true });
  await page.getByRole("region", { name: "Selected images" }).getByRole("button", { name: "Archive" }).click();
  await expect(page.getByRole("list", { name: "Images" }).getByRole("listitem")).toHaveCount(1);
  await folders.getByRole("button", { name: /^Archived/ }).click();
  await expect(page.getByRole("list", { name: "Images" })).toContainText(`blue-${stamp}`);
  await page.getByRole("checkbox", { name: `Select blue-${stamp}` }).check({ force: true });
  await page.getByRole("region", { name: "Selected images" }).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Restored 1." })).toBeVisible();
  await expect(page.getByRole("list", { name: "Images" })).toHaveCount(0);

  // Deleting the top folder moves the subfolder (and its images) up to the top level.
  await page.goto("/images");
  await folders.getByRole("button", { name: new RegExp(`^${top}`) }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete folder" }).click();
  await expect(folders.getByRole("button", { name: new RegExp(`^${top}`) })).toHaveCount(0);
  await expect(folders.getByRole("button", { name: new RegExp(`^${sub}\\s*2$`) })).toBeVisible();

  // Delete the unused images.
  await page.goto(`/images?label=${encodeURIComponent(label)}`);
  await page.getByRole("button", { name: "Select all shown" }).click();
  page.once("dialog", (d) => void d.accept());
  await page.getByRole("region", { name: "Selected images" }).getByRole("button", { name: "Delete unused" }).click();
  await expect(page.getByText("No images match these filters.")).toBeVisible();
});

test("an image block can use a library image, with its saved alt text", async ({ page }) => {
  test.setTimeout(90_000);
  const stamp = Date.now().toString(36);
  await signIn(page);
  // An image in the library with alt text.
  await page.goto("/images");
  await page.waitForLoadState("networkidle");
  await page.locator('input[type="file"]').setInputFiles([{ name: `pick-${stamp}.png`, mimeType: "image/png", buffer: await png(30, 160, 90) }]);
  await expect(page.getByRole("status").filter({ hasText: "Uploaded 1 image" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: `pick-${stamp}` }).click();
  await page.getByRole("dialog").getByLabel(/^Alt text/).fill(`A green swatch ${stamp}`);
  // Saving refreshes the library. Cut off halfway, the app loads the page again instead, over the one the test goes to.
  // (The app hangs up once it has read the answer, so the browser may call it finished or failed.)
  const isRefresh = (r: { url(): string }) => new URL(r.url()).searchParams.has("_rsc") && new URL(r.url()).pathname === "/images";
  const refreshed = Promise.race([page.waitForEvent("requestfinished", isRefresh), page.waitForEvent("requestfailed", isRefresh)]);
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toHaveText("Saved.");
  await refreshed;

  // A course with an image block; choose the picture from the library.
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Picker ${stamp}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("/");
  const picker = page.locator('[aria-label="Insert block"]');
  await picker.waitFor();
  await picker.getByRole("option", { name: /^Image\b/ }).first().click();
  const panel = page.locator('aside[aria-label="Block settings"]');
  // A new image block starts with a sample picture: swap it through Replace.
  await panel.getByRole("button", { name: "Replace" }).click();
  await panel.getByRole("menu").getByRole("menuitem", { name: "Your library" }).click();
  const lib = page.getByRole("dialog", { name: "Choose from the image library" });
  await lib.getByRole("searchbox", { name: "Search the library" }).fill(`green swatch ${stamp}`);
  await expect(lib.getByRole("list", { name: "Library images" }).getByRole("listitem")).toHaveCount(1);
  await lib.getByRole("button", { name: new RegExp(`pick-${stamp}`) }).click();
  await expect(lib).toHaveCount(0);
  const image = async () => {
    const c = await (await page.request.get(`/api/courses/${id}/export?format=json`)).json();
    return c.lessons.flatMap((l: { blocks: { type: string; content: { image?: { src: string; alt: string } } }[] }) => l.blocks).find((b: { type: string }) => b.type === "image")?.content.image;
  };
  await expect.poll(async () => (await image())?.alt).toBe(`A green swatch ${stamp}`);
  expect((await image()).src).toMatch(/^\/assets\/[a-f0-9]+\.webp$/);
});
