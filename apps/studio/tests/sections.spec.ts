import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { settled } from "./steady.ts";

// Lesson sections in the editor: "+ Section" adds a section (with a lesson) and names it,
// clicking a section heading renames it, "Start a section here" groups existing lessons, and
// the remove button takes the heading away (its lessons stay). Learners see the headings.
test("add, rename and remove lesson sections", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Sections ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const nav = page.getByRole("navigation", { name: "Lessons" });
  const lessons = async () => (await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).lessons as { title: string; section?: string }[];

  // + Section: a new section with a lesson in it, its title ready to type.
  await nav.getByRole("button", { name: "Add section" }).click();
  const title = nav.getByRole("textbox", { name: "Section title" });
  await expect(title).toBeFocused();
  await title.fill("Module 1: Getting started");
  await title.press("Enter");
  await expect(nav.getByRole("heading", { name: "Section: Module 1: Getting started" })).toBeVisible();
  await expect.poll(async () => (await lessons()).map((l) => l.section ?? "")).toEqual(["", "Module 1: Getting started"]);

  // Click the heading to rename it.
  await nav.getByRole("button", { name: "Section: Module 1: Getting started" }).click();
  await title.fill("Module 1: Basics");
  await title.press("Enter");
  await expect.poll(async () => (await lessons())[1]!.section).toBe("Module 1: Basics");

  // Start a section at the first lesson from its menu.
  const first = nav.getByRole("listitem").first();
  await first.hover();
  await first.getByRole("button", { name: /^Lesson options/ }).click();
  await page.getByRole("menuitem", { name: "Start a section here" }).click();
  await title.fill("Introduction");
  await title.press("Enter");
  await expect.poll(async () => (await lessons())[0]!.section).toBe("Introduction");
  // Scan once the lesson menu has finished its exit animation (it fades over the outline).
  await expect(page.getByRole("menu")).toHaveCount(0);
  const axe = await settled(() => new AxeBuilder({ page }).include('nav[aria-label="Lessons"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Learners see the sections in the course menu.
  const preview = await page.request.get(`/api/courses/${id}/export?format=json`);
  expect((await preview.json()).lessons.map((l: { section?: string }) => l.section)).toEqual(["Introduction", "Module 1: Basics"]);

  // Remove a heading: its lesson stays.
  await nav.getByRole("button", { name: "Remove section Introduction (its lessons stay)" }).click({ force: true });
  await expect.poll(async () => (await lessons()).map((l) => l.section ?? "")).toEqual(["", "Module 1: Basics"]);
  expect((await lessons()).length).toBe(2);
});
