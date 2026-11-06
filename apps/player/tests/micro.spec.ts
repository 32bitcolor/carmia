import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Microlearning (Rise's one-page course type) and stepped pacing (one block at a time).
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const text = (id: string, body: string) => ({ id, type: "text", variant: "paragraph", content: { body: `<p>${body}</p>` } });
const kc = { id: "q1", type: "knowledge-check", variant: "default", content: { kind: "single", question: "<p>Which is right?</p>", choices: [{ id: "a", text: "Right", correct: true }, { id: "b", text: "Wrong" }] } };
const micro = (patch: Record<string, unknown> = {}) => ({
  id: `micro-${Math.random().toString(36).slice(2, 7)}`,
  title: "Giving feedback in 3 minutes",
  description: "<p>One idea, one example, one question.</p>",
  format: "microlearning",
  lessons: [{ id: "only", title: "Ignored for microlearning", blocks: [text("t1", "First idea."), text("t2", "An example."), kc, text("t3", "The end.")] }],
  ...patch,
});

async function open(page: Page, course: Record<string, unknown>, dark = false) {
  await page.route((u) => u.pathname === "/_test/micro.json", (r) => r.fulfill({ json: course }));
  await page.addInitScript(([k, d]) => localStorage.setItem(k as string, String(d)), [`cf:${course.id}:dark`, dark]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto("/?src=/_test/micro.json");
}

test("microlearning opens on its one page: course title, no cover, no menu, a summary at the end", async ({ page }) => {
  await open(page, micro());
  await expect(page.getByRole("heading", { level: 1, name: "Giving feedback in 3 minutes" })).toBeVisible();
  await expect(page.locator(".cf-cover, .cf-sidebar, .cf-topbar, .cf-next, .cf-lessonbar")).toHaveCount(0);
  await expect(page.getByText("One idea, one example, one question.")).toBeVisible();
  await page.locator(".cf-kc .cf-choice").first().click();
  await page.locator(".cf-kc").getByRole("button", { name: "Submit" }).click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const done = page.locator(".cf-microdone");
  await expect(done).toBeVisible();
  await expect(done).toContainText("You've finished");
  await expect(done).toHaveAttribute("data-done", "true");
  await done.getByRole("button", { name: "Back to the top" }).click();
});

test("display settings: dark mode from the corner menu; Escape closes it", async ({ page }) => {
  await open(page, micro());
  const btn = page.getByRole("button", { name: "Display settings" });
  await btn.click();
  await page.getByRole("button", { name: "Dark mode" }).click();
  await expect(page.locator(".cf-app")).toHaveAttribute("data-mode", "dark");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Light mode" })).toHaveCount(0);
  await expect(btn).toBeFocused();
});

test("stepped pacing: one block at a time; a question must be answered first", async ({ page }) => {
  await open(page, micro({ navigation: { blocks: "step" } }));
  await expect(page.getByText("First idea.")).toBeVisible();
  await expect(page.getByText("An example.")).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("An example.")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator(".cf-kc")).toBeVisible();
  // The question gates the next step until it's answered.
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await page.locator(".cf-kc .cf-choice").first().click();
  await page.locator(".cf-kc").getByRole("button", { name: "Submit" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("The end.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
});

for (const dark of [false, true])
  test(`microlearning is AA (${dark ? "dark" : "light"})`, async ({ page }) => {
    await open(page, micro({ navigation: { blocks: "step" } }), dark);
    await page.locator(".cf-lesson-header__title").waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll(".cf-lesson-header *")].every((e) => getComputedStyle(e).opacity === "1"));
    await page.getByRole("button", { name: "Display settings" }).click();
    const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    expect(r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
