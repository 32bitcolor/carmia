import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Phase 5 step 3, Scenario 2.0: a cast with expressions, visible variables,
// choice effects, a text-less decision scene that routes on a variable, and
// {{variable}} text. Played by keyboard; AA in light and dark.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/scenario-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, dark = false) {
  await page.route((u) => u.pathname === "/_test/scen.json", (r) => r.fulfill({ json: fixture }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:scen:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/scen.json#/lesson/l1");
  await page.locator(".cf-scenario__stage").waitFor();
  await expect.poll(() => page.locator(".cf-lesson-header__eyebrow").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
}
async function axe(page: Page, label: string) {
  // Scenes fade in (even with reduced motion): check contrast once they've settled.
  await expect.poll(() => page.locator(".cf-scenario__scene").evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
const press = async (page: Page, name: RegExp | string) => {
  const b = page.getByRole("button", { name });
  await b.focus();
  await page.keyboard.press("Enter");
};

test("good path: effects raise trust, the decision routes to the good ending", async ({ page }) => {
  await open(page);
  const vars = page.getByRole("definition");
  await expect(page.locator(".cf-scenario__var")).toHaveText(["Trust1"]); // only 'show' variables appear
  await expect(page.locator(".cf-scenario__name")).toHaveText("Maya");
  await axe(page, "scenario start");
  await press(page, /Can I share what I noticed/);
  // The decision scene has no text, so it routes straight to the ending.
  await expect(page.locator(".cf-scenario__outcome")).toHaveText("Great outcome");
  await expect(vars).toHaveText("3");
  await expect(page.locator(".cf-scenario__bubble")).toContainText("Trust is now 3.");
  await expect(page.locator(".cf-scenario__name")).toContainText("(looks happy)");
  await expect(page.locator(".cf-scenario__bubble")).toBeFocused();
  await axe(page, "scenario good ending");
});

test("bad path: feedback, trust reset, the fallback ending; restart resets variables", async ({ page }) => {
  await open(page, true);
  await press(page, /The launch was a mess/);
  await expect(page.locator(".cf-scenario__bubble")).toContainText("That's a judgment");
  await expect(page.getByRole("definition")).toHaveText("0");
  await press(page, "Continue");
  await expect(page.locator(".cf-scenario__outcome")).toHaveText("That didn't go well");
  await expect(page.locator(".cf-scenario__avatar")).toHaveAttribute("src", /cafe/); // the upset picture
  await axe(page, "scenario bad ending, dark");
  await press(page, /Try a different approach/);
  await expect(page.getByRole("definition")).toHaveText("1");
  await expect(page.locator(".cf-scenario__bubble")).toContainText("You wanted to talk");
});
