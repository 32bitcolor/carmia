import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { settled } from "./steady.ts";

// The organization's font library: upload a family, see every style, use it in Theme mode.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const LATO = "/usr/share/fonts/lato-fonts";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

async function axe(page: Page, label: string) {
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test("rejects files that aren't fonts and asks for the license first", async ({ page }) => {
  await signIn(page);
  await page.goto("/brand/fonts");
  await expect(page.getByRole("heading", { name: "Font library" })).toBeVisible();
  await axe(page, "font library");
  await page.getByRole("button", { name: "Choose files" }).click();
  await expect(page.locator("p[role=alert]")).toContainText("license");
  await page.getByLabel(/license allows embedding/).check();
  await page.getByLabel("Font files").setInputFiles({ name: "not-a-font.ttf", mimeType: "font/ttf", buffer: Buffer.from("this is not a font file at all, just text") });
  await expect(page.locator("p[role=alert]")).toContainText(/font/i, { timeout: 15_000 });
  await expect(page.locator("p[role=alert]")).not.toContainText("license");
  const r = await page.request.post("/api/fonts?license=1&name=evil.ttf", { data: Buffer.from("<script>alert(1)</script>"), headers: { "content-type": "application/octet-stream" } });
  expect(r.status()).toBe(422);
  const noLicense = await page.request.post("/api/fonts?name=x.ttf", { data: Buffer.from("x"), headers: { "content-type": "application/octet-stream" } });
  expect(noLicense.ok()).toBe(false);
});

test("uploads a font family and offers it in Theme mode", async ({ page }) => {
  test.skip(!existsSync(`${LATO}/Lato-Regular.ttf`), "Needs the Lato font files on this machine");
  test.setTimeout(120_000);
  await signIn(page);
  await page.goto("/brand/fonts");
  await page.getByLabel(/license allows embedding/).check();
  await page.getByLabel("Font files").setInputFiles([`${LATO}/Lato-Regular.ttf`, `${LATO}/Lato-Italic.ttf`, `${LATO}/Lato-Bold.ttf`]);
  await expect(page.getByRole("status").filter({ hasText: /Added|added/ })).toBeVisible({ timeout: 60_000 });

  const styles = page.getByRole("list", { name: "Lato styles" });
  await expect(styles).toBeVisible();
  await expect(styles).toContainText("Regular");
  await expect(styles).toContainText("Italic");
  await expect(styles).toContainText("Bold");
  await axe(page, "font library with a family");

  // Library fonts are converted to WOFF2 and listed for pickers.
  const families = (await (await page.request.get("/api/fonts")).json()) as { families: { name: string; faces: { format: string; weight: string; style: string }[] }[] };
  const lato = families.families.find((f) => f.name === "Lato")!;
  expect(lato.faces.find((f) => f.weight === "400" && f.style === "italic")?.format).toBe("woff2");

  // Theme mode: the family is a recommended pairing and in the font pickers.
  await page.goto("/");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Library font ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  const dlg = page.getByRole("dialog", { name: "Theme" });
  await dlg.getByRole("navigation", { name: "Theme sections" }).getByRole("button", { name: "Fonts" }).click();
  await dlg.getByRole("radio", { name: /^Lato:/ }).click();
  const heading = () =>
    page
      .frameLocator('iframe[title="Theme preview"]')
      .locator(".cf-theme")
      .first()
      .evaluate((el) => getComputedStyle(el).getPropertyValue("--cf-font-heading"));
  await expect.poll(heading, { timeout: 15_000 }).toContain("Lato");
});
