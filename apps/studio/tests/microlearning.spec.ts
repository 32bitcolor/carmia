import { expect, test } from "@playwright/test";

// Microlearning in the studio: create one, a one-page outline, its library label and the
// Type filter, and switching the format (and pacing) in the Design panel.
test("create a microlearning, filter the library, convert it to a course and back", async ({ page }) => {
  const title = `Micro ${Date.now().toString(36)}`;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", title);
  await page.locator("label:has(input[name=template][value=microlearning])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const id = page.url().split("/courses/")[1]!;
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const course = async () => (await page.request.get(`/api/courses/${id}/export?format=json`)).json();
  expect(await course()).toMatchObject({ format: "microlearning" });

  // One page: no lesson list or lesson/quiz buttons; the canvas header is the course title.
  const outline = page.getByRole("navigation", { name: "Lessons" });
  await expect(outline.getByText("MICROLEARNING")).toBeVisible();
  await expect(outline.getByRole("button", { name: /^Page/ })).toHaveAttribute("aria-current", "page");
  await expect(outline.getByRole("button", { name: /^Add (lesson|quiz|section)$/ })).toHaveCount(0);
  await expect(page.getByLabel("Page title")).toHaveValue(title);

  // Design: pacing, then convert to a course (the lesson list comes back) and back again.
  await page.getByRole("button", { name: "Design", exact: true }).click();
  const design = page.getByRole("complementary", { name: "Design" });
  await expect(design.getByRole("heading", { name: "Cover page" })).toHaveCount(0);
  await design.getByRole("radiogroup", { name: "Pacing" }).getByRole("radio", { name: "Stepped" }).click();
  await expect.poll(async () => (await course()).navigation.blocks).toBe("step");
  await design.getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: "Course" }).click();
  await expect.poll(async () => (await course()).format).toBe("course");
  await expect(outline.getByText("LESSONS")).toBeVisible();
  await expect(design.getByRole("heading", { name: "Cover page" })).toBeVisible();
  await design.getByRole("radiogroup", { name: "Format" }).getByRole("radio", { name: "Microlearning" }).click();
  await expect.poll(async () => (await course()).format).toBe("microlearning");

  // Library: labeled Microlearning, and the Type filter finds it (and leaves it out of Courses).
  await page.goto(`/?q=${encodeURIComponent(title)}`);
  await page.waitForLoadState("networkidle");
  const card = page.locator("li", { has: page.getByRole("heading", { name: title, exact: true }) });
  await expect(card).toContainText("Microlearning");
  await page.getByLabel("Type").selectOption("course");
  await expect(page).toHaveURL(/type=course/);
  await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
  await page.getByLabel("Type").selectOption("microlearning");
  await expect(page).toHaveURL(/type=microlearning/);
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
});
