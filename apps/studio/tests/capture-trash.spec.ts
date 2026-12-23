import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Deleting captures asks first, says what's at stake, and can be undone for 30 days.
async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}
const axe = async (page: Page) => (await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze())).violations.map((v) => `${v.id} ${v.nodes[0]?.target}`);

async function collection(page: Page, screens: string[]) {
  const name = `Trash ${Date.now().toString(36)}`;
  const col = (await (await page.request.post("/api/captures/collections", { data: { name, appUrl: "https://admin.acme.example/", viewport: { width: 1280, height: 800 } } })).json()) as { id: string };
  const ids: string[] = [];
  for (const s of screens) {
    const up = await page.request.post(`/api/captures/collections/${col.id}/captures`, { data: { format: "cf-capture/1", click: null, capturedAt: new Date().toISOString(), extension: "e2e", url: "https://admin.acme.example/users", title: s, viewport: { width: 1280, height: 800, dpr: 1 }, html: `<!DOCTYPE html><html data-cf="1"><head data-cf="2"><title data-cf="3">${s}</title></head><body data-cf="4"><h1 data-cf="5">${s}</h1></body></html>`, scroll: [], assets: [] } });
    expect(up.ok(), await up.text()).toBe(true);
    ids.push(((await up.json()) as { id: string }).id);
  }
  return { id: col.id, name, ids };
}
const titles = (page: Page) => page.locator("main ol h3").allInnerTexts();

test("a collection: asks, says what goes, and comes back whole", async ({ page }) => {
  await signIn(page);
  const col = await collection(page, ["First", "Second"]);
  await page.goto(`/captures/${col.id}`);
  // Opening the question deletes nothing, and Cancel or Escape leaves it alone.
  const ask = page.getByRole("button", { name: "Delete collection" });
  await ask.click();
  const box = page.getByRole("dialog", { name: `Delete “${col.name}”?` });
  await expect(box).toContainText("all 2 of its screens");
  await expect(box).toContainText("30 days");
  expect(await axe(page)).toEqual([]);
  await box.getByRole("button", { name: "Cancel" }).click();
  await expect(box).toHaveCount(0);
  await ask.click();
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  expect((await page.request.get(`/api/captures/collections/${col.id}`)).status()).toBe(200);

  await ask.click();
  await box.getByRole("button", { name: "Delete collection" }).click();
  await page.waitForURL(/\/captures\?deleted=/);
  await expect(page.getByRole("status").filter({ hasText: `“${col.name}” was deleted.` })).toBeVisible();
  await expect(page.locator("main ul h2", { hasText: col.name })).toHaveCount(0);
  // Gone everywhere, by any road.
  for (const path of [`/captures/${col.id}`, `/captures/${col.id}/${col.ids[0]}`, `/api/captures/collections/${col.id}`, `/api/captures/${col.ids[0]}/render`]) expect((await page.request.get(path)).status(), path).toBe(404);
  const up = await page.request.post(`/api/captures/collections/${col.id}/captures`, { data: {} });
  expect(up.ok()).toBe(false);

  await page.goto("/captures/deleted");
  const row = page.getByRole("row", { name: new RegExp(col.name) });
  await expect(row).toContainText("2 screens");
  await expect(row).toContainText("In 30 days");
  expect(await axe(page)).toEqual([]);
  await row.getByRole("button", { name: `Restore ${col.name}` }).click();
  await page.waitForURL(`/captures/${col.id}`);
  expect(await titles(page)).toEqual(["First", "Second"]);
  expect((await page.request.get(`/api/captures/${col.ids[0]}/render`)).status()).toBe(200);
});

test("a screen: the rest close up, and it goes back to its place; or it goes for good", async ({ page }) => {
  await signIn(page);
  const col = await collection(page, ["One", "Two", "Three"]);
  await page.goto(`/captures/${col.id}/${col.ids[1]}`);
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete screen" }).click();
  await page.waitForURL(new RegExp(`/captures/${col.id}\\?deleted=`));
  expect(await titles(page)).toEqual(["One", "Three"]);
  await expect(page.locator("main ol li").nth(1)).toContainText("2");
  await page.getByRole("status").getByRole("button", { name: "Restore Two" }).click();
  await expect.poll(() => titles(page)).toEqual(["One", "Two", "Three"]);

  // The extension's own Delete goes to the same place.
  const r = await page.request.delete(`/api/captures/${col.ids[0]}`);
  expect(await r.json()).toMatchObject({ ok: true, count: 2 });
  await page.goto("/captures/deleted");
  const row = page.getByRole("row", { name: new RegExp(`One.*${col.name}`) });
  await row.getByRole("button", { name: "Delete forever: One" }).click();
  await expect(page.getByRole("dialog")).toContainText("can't be undone");
  await page.getByRole("dialog").getByRole("button", { name: "Delete forever" }).click();
  await expect(row).toHaveCount(0);
  await page.goto(`/captures/${col.id}`);
  expect(await titles(page)).toEqual(["Two", "Three"]);
});
