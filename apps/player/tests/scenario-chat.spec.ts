import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Rise parity B10: the scenario start card and the "chat" style (the character's photo beside the
// conversation so far, the learner's replies on the right). Keyboard journey, AA in light and dark,
// screenshots at 1440 and 390.
const base = JSON.parse(readFileSync(new URL("./fixtures/scenario-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const withBlock = (patch: Record<string, unknown>) => {
  const f = structuredClone(base);
  Object.assign(f.lessons[0].blocks[0], patch);
  return f;
};
const intro = { heading: "A tricky conversation", body: "<p>Maya's launch didn't go to plan. Talk it through with her.</p>", image: { src: "/golden/cafe.jpg", alt: "A quiet café" }, startLabel: "Start the conversation" };

async function open(page: Page, fixture: unknown, { dark = false, width = 1440 } = {}) {
  await page.setViewportSize({ width, height: 900 });
  await page.route((u) => u.pathname === "/_test/scen-chat.json", (r) => r.fulfill({ json: fixture }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:scen:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/scen-chat.json#/lesson/l1");
  await page.locator(".cf-scenario__stage").waitFor();
}
async function axe(page: Page, label: string) {
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-scenario__stage *")].every((el) => ["0", "1"].includes(getComputedStyle(el).opacity)))).toBe(true);
  // The lesson header fades in too; under load axe can catch it half-transparent and report false contrast failures.
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-lesson-header__title")].every((el) => getComputedStyle(el).opacity === "1"))).toBe(true);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test("start card: shown first, started by keyboard, then focus is on the first line of dialogue", async ({ page }) => {
  await open(page, withBlock({ content: { ...base.lessons[0].blocks[0].content, intro } }));
  const card = page.locator(".cf-scenario__intro");
  await expect(card.getByRole("heading", { name: "A tricky conversation" })).toBeVisible();
  await expect(page.locator(".cf-scenario__bubble")).toHaveCount(0);
  await axe(page, "start card");
  const start = page.getByRole("button", { name: "Start the conversation" });
  await start.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cf-scenario__bubble")).toBeFocused();
  await expect(page.locator(".cf-scenario__name").first()).toHaveText("Maya");
});

for (const dark of [false, true]) {
  test(`chat style${dark ? " (dark)" : ""}: the conversation builds up, the learner's replies on the right`, async ({ page }) => {
    await open(page, withBlock({ variant: "chat" }), { dark });
    await expect(page.locator(".cf-scenario__portrait img")).toBeVisible();
    await expect(page.locator(".cf-scenario__log")).toHaveCount(0);
    await axe(page, "chat start");
    await page.getByRole("button", { name: /The launch was a mess/ }).focus();
    await page.keyboard.press("Enter");
    const log = page.getByRole("list", { name: "Conversation so far" });
    await expect(log.getByRole("listitem")).toHaveCount(2);
    const [them, you] = await log.getByRole("listitem").all();
    await expect(them!).toHaveAttribute("data-who", "them");
    await expect(you!).toHaveAttribute("data-who", "you");
    await expect(you!).toContainText("The launch was a mess");
    // The reply sits on the right of the column, the character's line on the left.
    const [tb, yb, lb] = await Promise.all([them!.locator(".cf-scenario__said").boundingBox(), you!.locator(".cf-scenario__said").boundingBox(), log.boundingBox()]);
    expect(Math.abs(yb!.x + yb!.width - (lb!.x + lb!.width))).toBeLessThan(2);
    expect(Math.abs(tb!.x - lb!.x)).toBeLessThan(2);
    await expect(page.locator(".cf-scenario__bubble")).toBeFocused();
    await expect(page.locator(".cf-scenario__you")).toBeHidden(); // the log already shows the reply
    await axe(page, "chat with feedback");
    await page.getByRole("button", { name: "Continue" }).focus();
    await page.keyboard.press("Enter");
    await expect(log.getByRole("listitem")).toHaveCount(3);
    await expect(page.locator(".cf-scenario__outcome")).toBeVisible();
    await axe(page, "chat ending");
    // Starting again clears the conversation.
    await page.getByRole("button", { name: /Try a different approach/ }).click();
    await expect(page.locator(".cf-scenario__log")).toHaveCount(0);
  });
}

for (const width of [1440, 390]) {
  test(`screenshots at ${width}`, async ({ page }, info) => {
    await open(page, withBlock({ variant: "chat", content: { ...base.lessons[0].blocks[0].content, intro } }), { width });
    const stage = page.locator(".cf-scenario__stage");
    await stage.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await info.attach(`intro-${width}`, { body: await stage.screenshot(), contentType: "image/png" });
    if (process.env.SHOTS) (await import("node:fs")).writeFileSync(`${process.env.SHOTS}/intro-${width}.png`, await stage.screenshot());
    await page.getByRole("button", { name: "Start the conversation" }).click();
    await page.getByRole("button", { name: /The launch was a mess/ }).click();
    await page.waitForTimeout(400);
    await info.attach(`chat-${width}`, { body: await stage.screenshot(), contentType: "image/png" });
    if (process.env.SHOTS) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(`${process.env.SHOTS}/chat-${width}.png`, await stage.screenshot());
    }
  });
}
