import { expect, test, type Locator, type Page } from "@playwright/test";

/** Small things that get in an author's way: tools over the words, lists cut off, new blocks shown from their end. */
async function newCourse(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Reach ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.locator(".ed-block").first().waitFor();
}
async function add(page: Page, name: string): Promise<Locator> {
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  const block = page.locator(".ed-block[data-selected]");
  await expect(block.getByRole("toolbar", { name: `${name} block` })).toBeVisible();
  return block;
}
const box = async (l: Locator) => (await l.boundingBox())!;

test("the block toolbar is clear of the block's words, and follows a long block", async ({ page }) => {
  await newCourse(page);
  for (const [name, part] of [["Stats", ".cf-stats"], ["Code snippet", ".cf-code__copy"], ["Cards", "h2"], ["Math", ".cf-math__formula"]] as const) {
    const block = await add(page, name);
    const bar = block.getByRole("toolbar", { name: `${name} block` });
    const words = part === ".cf-stats" ? block.getByText("87%").or(block.getByText(/^\d+%$/)).first() : block.locator(part).first();
    await bar.getByRole("button", { name: "Duplicate" }).click({ trial: true }); // nothing lies over its buttons
    await expect.poll(async () => (await box(bar)).y + (await box(bar)).height, { message: name }).toBeLessThanOrEqual((await box(words)).y + 1);
  }
  const survey = await add(page, "Survey");
  const bar = survey.getByRole("toolbar", { name: "Survey block" });
  await survey.evaluate((el) => { const m = el.closest("main")!; m.scrollTop += el.getBoundingClientRect().top + 200; });
  await expect(bar).toBeInViewport({ ratio: 1 });
});

test("a new block taller than the window opens at its start", async ({ page }) => {
  await newCourse(page);
  for (const name of ["Image", "Quote"]) await add(page, name);
  const story = await add(page, "Scrollytelling");
  await expect.poll(async () => (await box(story)).height).toBeGreaterThan(900);
  await expect.poll(async () => { const y = (await box(story)).y; return y > 40 && y < 540; }).toBe(true);
  // It grows in steps as its parts arrive. Safari can move the page to its end at each one: its start comes back.
  const grow = (px: number, jump: boolean) => story.evaluate((el, [px, jump]) => { (el as HTMLElement).style.minHeight = `${px}px`; const m = el.closest("main")!; if (jump) m.scrollTop = m.scrollHeight; }, [px, jump] as const);
  for (const px of [2600, 2900]) {
    await grow(px, true);
    await expect.poll(async () => { const y = (await box(story)).y; return y > 40 && y < 540; }, { message: `grown to ${px}` }).toBe(true);
  }
  // Once the author scrolls, the page is theirs, however much more it grows.
  await page.mouse.move(720, 500);
  await page.mouse.wheel(0, 700);
  await expect.poll(async () => (await box(story)).y).toBeLessThan(-100);
  await page.waitForTimeout(500);
  const y = (await box(story)).y;
  await grow(3300, false);
  await page.waitForTimeout(800);
  expect(Math.abs((await box(story)).y - y)).toBeLessThan(5);
});

test("one-line settings show their words whole; a code caption is clear of the code", async ({ page }) => {
  await newCourse(page);
  const code = await add(page, "Code snippet");
  const field = page.getByRole("textbox", { name: "Caption" }).last();
  await field.fill("How to say hello");
  const gaps = await field.evaluate((el) => { const outer = el.parentElement!.getBoundingClientRect(), p = el.querySelector("p")!.getBoundingClientRect(); return [p.top - outer.top, outer.bottom - p.bottom]; });
  expect(Math.abs(gaps[0]! - gaps[1]!)).toBeLessThanOrEqual(3);
  const caption = code.locator("figcaption"), pre = code.locator("pre");
  await expect(caption).toHaveText("How to say hello");
  expect((await box(caption)).y).toBeGreaterThanOrEqual((await box(pre)).y + (await box(pre)).height - 1);
});

test("Add lesson from template shows whole, over the lesson list", async ({ page }) => {
  await newCourse(page);
  await page.getByRole("button", { name: "Add lesson from template" }).click();
  const list = page.getByRole("dialog", { name: "Add lesson from template" });
  await expect(list).toContainText("Goes after the current lesson");
  await expect.poll(async () => (await box(list)).x).toBe(0);
  await expect(list.getByRole("button", { name: /Lesson opener/ }).first()).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
});

test("a quiz question has the knowledge check's settings, and its type can change", async ({ page }) => {
  await newCourse(page);
  await page.getByRole("button", { name: "Add quiz" }).click();
  await page.getByRole("button", { name: "One answer", exact: true }).click();
  const quiz = page.getByRole("region", { name: "Quiz" });
  await expect(quiz.getByRole("textbox", { name: "Question" })).toBeVisible();
  await expect(quiz).not.toContainText("Rise");
  await quiz.getByRole("radio", { name: "Choice 2 is correct" }).click();
  await expect(quiz.getByRole("radio", { name: "Choice 1 is correct" })).not.toBeChecked();
  await quiz.getByRole("spinbutton", { name: "Points" }).fill("3");
  await quiz.getByRole("radio", { name: "A number" }).click();
  await quiz.getByRole("spinbutton", { name: "Correct answer" }).fill("42");
  await page.waitForTimeout(1500);
  await page.reload();
  await page.getByRole("navigation", { name: "Lessons" }).getByText("Quiz", { exact: true }).click();
  await quiz.getByRole("button", { expanded: false }).filter({ hasText: "A number" }).first().click();
  await expect(quiz.getByRole("spinbutton", { name: "Correct answer" })).toHaveValue("42");
  await expect(quiz.getByRole("spinbutton", { name: "Points" })).toHaveValue("3");
});

test("a new lesson or quiz is ready to be named: type, Enter, done", async ({ page }) => {
  await newCourse(page);
  for (const [button, name] of [["Add lesson", "Second lesson"], ["Add quiz", "Final check"]] as const) {
    await page.getByRole("button", { name: button, exact: true }).click();
    const title = page.getByRole("textbox", { name: "Lesson title" });
    await expect(title).toBeFocused();
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await expect(title).toHaveValue(name);
    await expect(title).not.toBeFocused();
    await expect(page.getByRole("navigation", { name: "Lessons" })).toContainText(name);
  }
  // Going back to a lesson leaves its title alone.
  await page.getByRole("navigation", { name: "Lessons" }).getByText("Second lesson").click();
  await expect(page.getByRole("textbox", { name: "Lesson title" })).toHaveValue("Second lesson");
  await expect(page.getByRole("textbox", { name: "Lesson title" })).not.toBeFocused();
});

test("the top bar names its tools, and nothing is pushed out", async ({ page }) => {
  await newCourse(page);
  const bar = page.locator("header").first();
  for (const width of [1440, 1280, 1024, 800]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width}px`).toBe(0);
    await expect(bar.getByRole("button", { name: "Export" })).toBeInViewport({ ratio: 1 });
    expect((await box(bar.getByRole("textbox", { name: "Course title" }))).width, `${width}px`).toBeGreaterThan(90);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const name of ["Theme", "Design", "Share for review", "Collaborate"]) await expect(bar.getByRole("button", { name, exact: true }).getByText(name)).toBeVisible();
});

test("a long lesson title wraps in full at any width, clear of the first block's toolbar", async ({ page }) => {
  await newCourse(page);
  const title = page.getByRole("textbox", { name: "Lesson title" });
  const words = "Enrolling a new laptop, phone or tablet before someone's first day in the office";
  await title.fill(`${words.slice(0, 30)}\n${words.slice(30)}`); // a pasted line break is a space
  await expect(title).toHaveValue(/^Enrolling a new laptop, phone ?or tablet/);
  await title.fill(words);
  const first = page.locator(".ed-block").first();
  for (const width of [1920, 1440, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const fit = () => title.evaluate((el: HTMLTextAreaElement) => ({ lines: Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)), cut: el.scrollHeight - el.clientHeight > 2 || el.scrollWidth - el.clientWidth > 1 }));
    await expect.poll(async () => (await fit()).cut, { message: `${width}px` }).toBe(false);
    expect((await fit()).lines, `${width}px`).toBeGreaterThan(1);
    if (width >= 1024) {
      await first.click({ position: { x: 6, y: 40 } });
      const bar = first.getByRole("toolbar");
      await page.locator("main").evaluate((m) => (m.scrollTop = 0));
      await expect.poll(async () => (await box(bar)).y - (await box(title)).y - (await box(title)).height, { message: `${width}px` }).toBeGreaterThanOrEqual(0);
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // The lesson list gives it two lines.
  await expect.poll(() => page.getByRole("navigation", { name: "Lessons" }).getByTitle(words).evaluate((el) => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)))).toBe(2);
  // One endless word breaks instead of running out of the page.
  await title.fill("A single title with a verylongunbrokenwordthatnobodywouldtypebutsomebodywillpasteanywayintothebox");
  await expect.poll(() => title.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("the block library: a picture and a line for every block, by mouse, arrows or search", async ({ page }) => {
  await newCourse(page);
  await page.getByRole("button", { name: "Add block" }).click();
  const library = page.getByRole("dialog", { name: "Insert block" });
  const search = library.getByRole("combobox", { name: "Search blocks" });
  await expect(search).toBeFocused();
  const options = library.getByRole("option");
  const count = await options.count();
  expect(count).toBeGreaterThan(30);
  await expect(options.locator("svg")).toHaveCount(count);
  // Arrows go across and down the grid; the search box says which is chosen.
  const chosen = () => library.locator('[role="option"][aria-selected="true"]').evaluate((e) => e.id);
  await expect(search).toHaveAttribute("aria-activedescendant", await chosen());
  const first = (await box(library.locator('[role="option"][aria-selected="true"]')));
  await page.keyboard.press("ArrowDown");
  const below = (await box(library.locator('[role="option"][aria-selected="true"]')));
  expect([Math.round(below.x - first.x), below.y > first.y]).toEqual([0, true]);
  await page.keyboard.press("ArrowRight");
  expect((await box(library.locator('[role="option"][aria-selected="true"]'))).x).toBeGreaterThan(below.x);
  await page.keyboard.press("ArrowUp");
  expect(await search.getAttribute("aria-activedescendant")).toBe(await chosen());
  // Found by what it does, not only by its name.
  await search.fill("turn over");
  await expect(options.first()).toHaveAccessibleName(/^Flashcards/);
  await expect(library).toContainText("Cards that turn over: a term and its meaning");
  if (process.env.SHOT) { await search.fill(""); await page.waitForTimeout(300); await page.screenshot({ path: `${process.env.SHOT}/library.png` }); await search.fill("turn over"); }
  await page.keyboard.press("Enter");
  await expect(page.getByRole("toolbar", { name: "Flashcards block" })).toBeVisible();
});

test("a new quiz's questions are in view, with room for an introduction", async ({ page }) => {
  await newCourse(page);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.getByRole("button", { name: "Add quiz" }).click();
  await expect(page.getByRole("button", { name: "One answer", exact: true })).toBeInViewport({ ratio: 1 });
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/quiz.png` });
  await page.getByRole("button", { name: "Add an introduction" }).click();
  await expect(page.getByRole("dialog", { name: "Insert block" })).toContainText("Goes above the quiz");
  await page.keyboard.type("Text");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ed-block")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Add block" })).toBeVisible();
});

test("scrollytelling steps have room to write in, with their pictures above them", async ({ page }) => {
  await newCourse(page);
  const block = await add(page, "Scrollytelling");
  for (const variant of ["side", "overlay"]) {
    if (variant === "overlay") await page.getByRole("button", { name: /^Overlay/ }).or(page.getByRole("radio", { name: /^Overlay/ })).first().click();
    await expect(block.locator(".cf-scrolly")).toHaveAttribute("data-variant", variant);
    const step = block.locator(".cf-scrolly__step").first();
    const [picture, words, all] = [await box(step.locator(".cf-scrolly__inline")), await box(step.locator(".cf-scrolly__card")), await box(block.locator(".cf-scrolly__steps"))];
    expect(picture.y + picture.height).toBeLessThanOrEqual(words.y);
    expect(words.width).toBeGreaterThan(Math.min(400, all.width * 0.6));
  }
});
