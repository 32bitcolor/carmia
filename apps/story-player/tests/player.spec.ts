import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const axe = async (page: Page) => {
  const r = await new AxeBuilder({ page }).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
};
const obj = (page: Page, id: string) => page.locator(`[data-sf-obj="${id}"]`);

test("engine tour: timeline, layers, states, variables, dialog and lightbox", async ({ page }) => {
  await page.goto("/?noresume");
  await expect(page.getByRole("heading", { name: "Meet StoryForge" })).toBeVisible();
  // "Start" enters at 1.2 s on the timeline.
  await expect(obj(page, "start")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible({ timeout: 4000 });
  await axe(page);
  await page.getByRole("button", { name: "Start" }).click();

  await expect(page.getByRole("heading", { name: "Click each idea to explore it" })).toBeVisible();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Layers" }).click();
  await expect(page.getByRole("heading", { name: "Layers" })).toBeVisible();
  await expect(obj(page, "bA")).toHaveAttribute("data-state", /Visited|Hover/);
  await page.getByRole("button", { name: "States" }).click();
  // Hide other slide layers: the Layers tip closed when States opened.
  await expect(page.getByRole("heading", { name: "Layers", exact: true })).toHaveCount(0);
  // Keyboard: Enter on a focused object is a click.
  await page.getByRole("button", { name: "Variables" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("3 of 3")).toBeVisible();
  await expect(cont).not.toHaveAttribute("aria-disabled", "true");
  await axe(page);

  // Dialog layer: modal, blocks the base layer, closes from its own trigger.
  await page.getByRole("button", { name: "Help" }).click();
  const dialog = page.getByRole("dialog", { name: "How this slide works" });
  await expect(dialog).toBeVisible();
  await expect(obj(page, "bA")).toHaveAttribute("aria-disabled", "true");
  await axe(page);
  await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Tab");
  // Focus stays in the dialog (the rest of the slide is inert).
  await expect(page.locator(".sf-layer[inert] :focus")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
  // Focus returns to the control that opened the dialog.
  await expect(page.getByRole("button", { name: "Help" })).toBeFocused();

  await cont.click();
  await expect(page.getByText("You explored 3 of 3 ideas on slide 3 of 4.")).toBeVisible();

  // Lightbox slide over the current one, closed with ×.
  await page.getByRole("button", { name: "Open reference" }).click();
  const lb = page.getByRole("dialog", { name: "Reference" });
  await expect(lb).toBeVisible();
  await axe(page);
  await lb.getByRole("button", { name: "Close" }).click();
  await expect(lb).toHaveCount(0);

  // Menu jumps back (navigation is Free).
  await page.getByRole("navigation", { name: "Menu" }).getByRole("button", { name: "Welcome" }).click();
  await expect(page.getByRole("heading", { name: "Meet StoryForge" })).toBeVisible();
});

test("player chrome: seekbar, play/pause, shortcuts dialog, zoom to fit", async ({ page }) => {
  await page.goto("/?noresume");
  const seek = page.getByRole("slider", { name: "Seekbar" });
  await expect(seek).toHaveAttribute("max", "3000");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeVisible();
  await page.keyboard.press("Shift+?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+Alt+z");
  await expect(page.locator(".sf-zoom")).toHaveCount(1);
  await expect(page.getByRole("navigation", { name: "Menu" })).toHaveCount(0);
});

test("resume prompt after reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start" }).click({ timeout: 4000 });
  await expect(page.getByRole("heading", { name: "Click each idea to explore it" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("alertdialog", { name: "Resume" })).toBeVisible();
  await page.getByRole("button", { name: "Yes" }).click();
  await expect(page.getByRole("heading", { name: "Click each idea to explore it" })).toBeVisible();
});
