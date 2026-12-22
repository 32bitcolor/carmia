import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { settled } from "./steady.ts";

// Phase 5 step 5: the custom canvas. Triggers by keyboard (click and focus),
// states (toggle buttons report aria-pressed), variables in text, a timed
// trigger, a variable trigger that completes the block (unlocking Continue)
// and navigates, the entrance timeline (and reduced motion), stacking and
// scaling on small screens. AA in light and dark.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/canvas-course.json", import.meta.url), "utf8"));
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function open(page: Page, lesson: string, { dark = false, reduced = true, course = fixture } = {}) {
  await page.unroute((u) => u.pathname === "/_test/canvas.json");
  await page.route((u) => u.pathname === "/_test/canvas.json", (r) => r.fulfill({ json: course }));
  await page.addInitScript((d) => {
    try {
      localStorage.setItem("cf:canvas:dark", String(d));
    } catch {
      /* sandboxed frames */
    }
  }, dark);
  if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
  // A real page load each time (a hash change alone would navigate with a view transition).
  await page.goto("about:blank");
  await page.goto(`/?src=/_test/canvas.json#/lesson/${lesson}`);
  await page.locator(".cf-cv__stage").first().waitFor();
}
async function axe(page: Page, label: string) {
  // Everything on screen must have finished fading in (the header, the canvas block and its visible elements).
  await expect
    .poll(() => page.evaluate(() => [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-lesson-header__title, .cf-canvas .cf-block__inner, .cf-cv__el[data-visible='true']")].every((el) => getComputedStyle(el).opacity === "1")))
    .toBe(true);
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}
const el = (page: Page, id: string) => page.locator(`.cf-cv__el[data-el="${id}"]`);

test("click to reveal, by keyboard: cards swap, visits count, all three complete the block", async ({ page }) => {
  await open(page, "l1");
  const stage = page.getByRole("group", { name: "Explore the workspace" });
  await expect(stage).toBeVisible();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeDisabled();
  const cards = stage.locator('.cf-cv__el[data-kind="shape"]');
  await expect(cards.locator("visible=true")).toHaveCount(0);

  await stage.getByRole("button", { name: "The desk" }).focus();
  await page.keyboard.press("Enter");
  await expect(stage.getByText("Clear surfaces make it easier to focus.")).toBeVisible();
  await expect(page.locator(".cf-cv .cf-sr[aria-live]")).toContainText("Clear surfaces");
  await page.keyboard.press("Tab");
  await expect(stage.getByRole("button", { name: "The light" })).toBeFocused();
  await page.keyboard.press("Space");
  // The light's card replaces the desk's.
  await expect(stage.getByText("Daylight from the side")).toBeVisible();
  await expect(stage.getByText("Clear surfaces make it easier to focus.")).toBeHidden();
  await axe(page, "canvas mid-way");
  await expect(cont).toBeDisabled();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(stage.getByText("Nice work: you've explored the whole space.")).toBeVisible();
  await expect(cont).toBeEnabled();
  // Hidden cards leave the tab order and the accessibility tree.
  await expect(stage.getByText("Daylight from the side")).toBeHidden();
  await expect(stage.locator('.cf-cv__el[data-visible="false"]').first()).toHaveAttribute("aria-hidden", "true");
});

test("toggles, variables in text, focus-as-hover, a timed hint, and a variable trigger that navigates", async ({ page }) => {
  await open(page, "l2");
  const stage = page.getByRole("group", { name: "Pack your bag" });
  await expect(stage.getByText("0 of 2 packed")).toBeVisible();
  // The timed trigger (1 s after the canvas comes into view).
  await expect(el(page, "hint")).toHaveAttribute("data-visible", "false");
  await expect(stage.getByText("Hint: you'll need to see in the dark.")).toBeVisible({ timeout: 3000 });

  const map = stage.getByRole("button", { name: "Map" });
  await expect(map).toHaveAttribute("aria-pressed", "false");
  await map.focus();
  await page.keyboard.press("Enter");
  await expect(map).toHaveAttribute("aria-pressed", "true");
  await expect(stage.getByText("1 of 2 packed")).toBeVisible();
  // Unpacking takes it back off ("if on … otherwise …" triggers read the value at the moment of the click).
  await page.keyboard.press("Enter");
  await expect(map).toHaveAttribute("aria-pressed", "false");
  await expect(stage.getByText("0 of 2 packed")).toBeVisible();

  // Hover triggers also fire on keyboard focus.
  await stage.getByRole("button", { name: "A tip" }).focus();
  await expect(stage.getByText("Pack light: two things are enough.")).toBeVisible();

  await map.click();
  await stage.getByRole("button", { name: "Torch" }).click();
  await expect(stage.getByText("All packed. Off you go!")).toBeVisible();
  await axe(page, "canvas toggles");
  await stage.getByRole("button", { name: "Next lesson" }).click();
  await expect(page.locator(".cf-lesson-header__title")).toHaveText("The end");
});

test("the entrance timeline plays when the canvas comes into view; reduced motion shows everything at once", async ({ page }) => {
  await open(page, "l1", { reduced: false });
  const heading = el(page, (fixture.lessons[0].blocks[0].content.elements as { id: string; kind: string }[]).find((e) => e.kind === "text")!.id);
  await expect(heading).toHaveAttribute("data-entered", "true");
  await expect.poll(() => heading.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");

  const page2 = await page.context().newPage();
  await open(page2, "l1", { reduced: true });
  const opacities = await page2.locator(".cf-cv__el[data-enter]").evaluateAll((els) => els.map((e) => getComputedStyle(e).opacity));
  expect(opacities.every((o) => o === "1")).toBe(true);
  await page2.close();
});

test("small screens: 'stack' lists elements in reading order at readable sizes; 'scale' keeps the shape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "l1");
  const stage = page.locator(".cf-cv__stage").first();
  const kids = await stage.locator(".cf-cv__el:visible").evaluateAll((els) => els.map((e) => ({ id: (e as HTMLElement).dataset.el, pos: getComputedStyle(e).position, top: e.getBoundingClientRect().top })));
  expect(kids.every((k) => k.pos === "relative")).toBe(true);
  // Picture first, then the heading, then the buttons: top to bottom.
  expect(kids.map((k) => k.top)).toEqual([...kids.map((k) => k.top)].sort((a, b) => a - b));
  const size = await stage.getByRole("button", { name: "The desk" }).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(size).toBeGreaterThanOrEqual(15);
  await stage.getByRole("button", { name: "The desk" }).click();
  await expect(stage.getByText("Clear surfaces make it easier to focus.")).toBeVisible();
  await axe(page, "canvas stacked");

  await open(page, "l2");
  const s2 = page.locator(".cf-cv__stage").first();
  const r = (await s2.boundingBox())!;
  expect(Math.abs(r.width / r.height - 4 / 3)).toBeLessThan(0.02);
});

for (const dark of [false, true])
  test(`axe: canvas ${dark ? "dark" : "light"}`, async ({ page }) => {
    await open(page, "l1", { dark });
    await axe(page, `canvas ${dark ? "dark" : "light"}`);
    await open(page, "l2", { dark });
    await axe(page, `canvas 2 ${dark ? "dark" : "light"}`);
  });

test("device layouts (C6): tablets and phones use their own frames, shapes and hidden elements", async ({ page }) => {
  const course = structuredClone(fixture);
  const cv = course.lessons[0].blocks.find((b: { type: string }) => b.type === "canvas").content;
  cv.devices = { tablet: { aspect: "4:3" }, phone: { aspect: "4:5" } };
  const byName = (n: string) => cv.elements.find((e: { name: string }) => e.name === n);
  byName("Photo").devices = { tablet: { frame: { x: 0, y: 0, w: 100, h: 45 } }, phone: { frame: { x: 5, y: 5, w: 90, h: 40 } } };
  byName("Heading").devices = { phone: { hide: true } };
  byName("Button: The desk").devices = { phone: { frame: { x: 5, y: 50, w: 90, h: 12 } } };
  const photo = byName("Photo").id;
  const heading = byName("Heading").id;
  const shape = async () => {
    const st = (await page.locator(".cf-cv__stage").first().boundingBox())!;
    const ph = (await el(page, photo).boundingBox())!;
    return { ratio: st.width / st.height, x: (ph.x - st.x) / st.width, w: ph.width / st.width, h: ph.height / st.height };
  };

  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "l1", { course });
  let s = await shape();
  expect(s.ratio).toBeCloseTo(16 / 9, 1);
  expect(s.w).toBeCloseTo(0.48, 2);

  await page.setViewportSize({ width: 820, height: 1100 });
  await open(page, "l1", { course });
  s = await shape();
  expect(s.ratio).toBeCloseTo(4 / 3, 1);
  expect(s.w).toBeCloseTo(1, 2);
  expect(s.h).toBeCloseTo(0.45, 2);
  await expect(el(page, heading)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "l1", { course });
  s = await shape();
  expect(s.ratio).toBeCloseTo(0.8, 1);
  expect(s.x).toBeCloseTo(0.05, 2);
  expect(s.w).toBeCloseTo(0.9, 2);
  // Placed, not stacked; the heading is left out on phones; text is readable.
  expect(await el(page, photo).evaluate((e) => getComputedStyle(e).position)).toBe("absolute");
  await expect(el(page, heading)).toBeHidden();
  const desk = page.getByRole("button", { name: "The desk" });
  expect(await desk.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(15);
  await desk.click();
  await expect(el(page, byName("Card: The desk").id)).toBeVisible();
  await axe(page, "canvas phone layout");
});

test("reading order: DOM, screen-reader and Tab order follow the author's order; the layout doesn't move", async ({ page }) => {
  const course = structuredClone(fixture);
  const cv = course.lessons[0].blocks.find((b: { type: string }) => b.type === "canvas").content;
  const id = (n: string) => cv.elements.find((e: { name: string }) => e.name === n).id as string;
  const [desk, light, plants, heading, photo] = ["Button: The desk", "Button: The light", "Button: The plants", "Heading", "Photo"].map(id) as [string, string, string, string, string];
  const boxes = async () => Promise.all([desk, light, plants, heading].map(async (x) => (await el(page, x).boundingBox())!));

  await open(page, "l1", { course });
  const before = await boxes();
  const domOrder = () => page.locator(".cf-cv__stage").first().evaluate((s) => [...s.querySelectorAll(":scope > .cf-cv__el")].map((e) => (e as HTMLElement).dataset.el));
  const mine = (list: (string | undefined)[]) => list.filter((x) => [photo, heading, desk, light, plants].includes(x!));
  // No order set: top to bottom, then left to right.
  expect(mine(await domOrder())).toEqual([photo, heading, desk, light, plants]);

  // The buttons read bottom-up, then the heading; everything else follows in visual order.
  cv.focusOrder = [plants, light, desk, heading, "deleted-element"];
  await open(page, "l1", { course });
  const order = await domOrder();
  expect(order.slice(0, 4)).toEqual([plants, light, desk, heading]);
  expect(order).toContain(photo);
  // Positions and layers are unchanged.
  const after = await boxes();
  for (const [i, b] of after.entries()) {
    expect(b.x).toBeCloseTo(before[i]!.x, 0);
    expect(b.y).toBeCloseTo(before[i]!.y, 0);
  }
  expect(await el(page, desk).evaluate((e) => getComputedStyle(e).zIndex)).toBe(String(cv.elements.findIndex((e: { id: string }) => e.id === desk) + 1));
  // Tab follows the reading order.
  const stage = page.getByRole("group", { name: "Explore the workspace" });
  await stage.getByRole("button", { name: "The plants" }).focus();
  await page.keyboard.press("Tab");
  await expect(stage.getByRole("button", { name: "The light" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(stage.getByRole("button", { name: "The desk" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(stage.getByRole("button", { name: "The light" })).toBeFocused();
  // The accessibility tree reads in the same order.
  const tree = await stage.ariaSnapshot();
  expect(tree.indexOf("The plants")).toBeLessThan(tree.indexOf("The light"));
  expect(tree.indexOf("The light")).toBeLessThan(tree.indexOf("The desk"));
  expect(tree.indexOf("The desk")).toBeLessThan(tree.lastIndexOf("Explore the workspace"));
  await axe(page, "canvas custom reading order");

  // Phones without a layout stack in reading order.
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "l1", { course });
  const tops = await Promise.all([plants, light, desk].map(async (x) => (await el(page, x).boundingBox())!.y));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
});
