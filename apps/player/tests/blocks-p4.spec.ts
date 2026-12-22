import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled, steady } from "./steady.ts";

// Phase 4 Tier-1 blocks: every one is AA in light and dark, and every interaction works by keyboard.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/blocks-p4.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, lesson: string, dark = false) {
  await page.route((u) => u.pathname === "/_test/p4.json", (r) => r.fulfill({ json: fixture }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:blocks-p4:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/?src=/_test/p4.json#/lesson/${lesson}`);
  await page.locator(".cf-lesson-header__title").waitFor();
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForTimeout(700);
}

for (const dark of [false, true])
  for (const lesson of ["l1", "l2", "l3"])
    test(`axe: ${lesson} ${dark ? "dark" : "light"}`, async ({ page }) => {
      await open(page, lesson, dark);
      if (dark) await expect(page.locator(".cf-app")).toHaveAttribute("data-mode", "dark");
      // Embedded third-party pages and the author's sandboxed code aren't ours to audit.
      await steady(page);
      const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).exclude(".cf-embed__frame iframe").exclude(".cf-codeblock iframe").analyze());
      expect(r.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
    });

test("table sorts by keyboard, numbers numerically", async ({ page }) => {
  await open(page, "l1");
  const seats = page.getByRole("button", { name: /Seats/ });
  await seats.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cf-datatable").first().locator("tbody th")).toHaveText(["Starter", "Team", "Enterprise"]);
  await expect(page.locator("th", { has: seats })).toHaveAttribute("aria-sort", "ascending");
  await page.keyboard.press("Enter");
  await expect(page.locator(".cf-datatable").first().locator("tbody th")).toHaveText(["Enterprise", "Team", "Starter"]);
});

test("charts have a data table; math renders as MathML; code copies", async ({ page, context, browserName }) => {
  // Only Chromium asks (and lets a test read the clipboard back).
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "l1");
  await page.locator(".cf-chart__data summary").first().click();
  await expect(page.locator(".cf-chart__data").first().locator("tbody tr")).toHaveCount(4);
  await expect(page.locator(".cf-math__formula math")).toBeVisible();
  await page.getByRole("button", { name: "Copy" }).click();
  await expect(page.getByText("Code copied to the clipboard")).toBeAttached();
  if (browserName === "chromium") expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("function greet");
  // Quote carousel
  await page.getByRole("button", { name: "Next quote" }).click();
  await expect(page.getByText("The scenarios felt real.")).toBeVisible();
});

test("audio player: play, speed and seek controls are labeled", async ({ page }) => {
  await open(page, "l2");
  await expect(page.getByRole("button", { name: /Play Interview/ })).toBeVisible();
  await expect(page.getByRole("slider", { name: /Seek Interview/ })).toBeAttached();
  await page.getByRole("button", { name: /Playback speed/ }).click();
  await expect(page.getByRole("button", { name: "Playback speed 1.25×" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Download/ })).toHaveAttribute("download", "credits.txt");
  await expect(page.locator(".cf-embed__frame iframe")).toHaveAttribute("sandbox", /allow-scripts/);
});

test("labeled graphic: Enter opens, Esc closes and returns focus", async ({ page }) => {
  await open(page, "l3");
  const m = page.getByRole("button", { name: /^1\. Laptop/ });
  await m.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Laptop" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Laptop" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^1\. Laptop \(viewed\)/ })).toBeFocused();
});

test("sorting: place by keyboard, check, retry only moves wrong items", async ({ page }) => {
  await open(page, "l3");
  const sort = page.locator(".cf-sort");
  for (const [item, cat] of [["Apple", "Fruit"], ["Carrot", "Fruit"], ["Banana", "Fruit"]]) {
    await sort.getByRole("button", { name: item, exact: true }).press("Enter");
    await sort.getByRole("button", { name: `Place “${item}” here` }).filter({ hasText: item }).nth(cat === "Fruit" ? 0 : 1).press("Enter");
  }
  await sort.getByRole("button", { name: "Check answers" }).click();
  await expect(sort.getByText("2 of 3 correct")).toBeVisible();
  await sort.getByRole("button", { name: "Try again" }).click();
  await expect(sort.locator(".cf-sort__pool .cf-sort__item")).toHaveText(["Carrot"]);
});

test("scenario: a choice with feedback, then an ending, then restart", async ({ page }) => {
  await open(page, "l3");
  await page.getByRole("button", { name: "What would make it work?" }).click();
  await expect(page.getByText("Sam relaxes a little.")).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: false }).first().click();
  await expect(page.getByText("Great outcome")).toBeVisible();
  await page.getByRole("button", { name: /Try a different approach/ }).click();
  await expect(page.getByRole("button", { name: "It's fixed, sorry." })).toBeVisible();
});

test("code block runs sandboxed and its completion opens the Continue gate", async ({ page }) => {
  await open(page, "l3");
  const frame = page.frameLocator(".cf-codeblock iframe");
  await expect(page.locator(".cf-btn--continue")).toBeDisabled();
  await frame.getByRole("button", { name: "Click me" }).click();
  await frame.getByRole("button", { name: "Click me" }).click();
  await expect(page.locator(".cf-btn--continue")).toBeEnabled();
  await page.locator(".cf-btn--continue").click();
  await expect(page.getByText("Unlocked after the code block completes.")).toBeVisible();
  // The sandbox has no access to the course's origin.
  expect(await frame.locator("body").evaluate(() => { try { return String(window.parent.document.title); } catch { return "blocked"; } })).toBe("blocked");
});
