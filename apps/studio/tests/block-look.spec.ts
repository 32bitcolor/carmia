import { expect, test, type Page } from "@playwright/test";

// The block settings' controls: what's chosen in the side panel is what's stored, and "usual" stores nothing.
async function signIn(page: Page) {
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

async function newCourse(page: Page) {
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Looks ${Date.now().toString(36)}`);
  await page.locator("label:has(input[name=template][value=blank])").click();
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  const id = page.url().split("/courses/")[1]!.split("?")[0]!;
  type B = { type: string; variant: string; style: Record<string, unknown>; content: Record<string, unknown> };
  const last = async () => ((await (await page.request.get(`/api/courses/${id}/export?format=json`)).json()).lessons[0].blocks as B[]).at(-1)!;
  const side = page.locator('aside[aria-label="Block settings"]');
  const seg = (label: string, to: string) => side.getByRole("radiogroup", { name: label }).or(side.getByRole("group", { name: label })).getByRole("radio", { name: to, exact: true }).click();
  let n = 1;
  const add = async (name: string) => {
    await page.click(".ed-inserter--always button");
    await page.getByRole("combobox", { name: "Search blocks" }).last().fill(name);
    await page.getByRole("listbox", { name: "Blocks" }).last().getByRole("option", { name: new RegExp(`^${name}\\b`) }).first().click();
    await expect(page.locator(".ed-block")).toHaveCount(++n);
    await expect(side).toBeVisible();
  };
  return { add, last, seg, side };
}

test("statement, note, quote, list, button and Continue settings", async ({ page }) => {
  test.setTimeout(90_000);
  const { add, last, seg, side } = await newCourse(page);

  await add("Statement");
  await side.getByRole("button", { name: /^Framed/ }).or(side.getByRole("radio", { name: /^Framed/ })).first().click();
  await seg("Thickness", "L");
  await expect.poll(async () => (await last()).content.dividerSize).toBe("L");
  await seg("Thickness", "S");
  await expect.poll(async () => "dividerSize" in (await last()).content && (await last()).content.dividerSize !== undefined).toBe(false);
  await side.getByRole("switch", { name: /Show the lines/ }).click();
  await expect.poll(async () => (await last()).content.divider).toBe(false);

  await add("List");
  const space = side.getByRole("textbox", { name: "Space between items" });
  await space.fill("120");
  await expect(side.getByText("From 0 to 100 pixels.")).toBeVisible();
  await space.fill("24");
  await expect.poll(async () => (await last()).content.spacing).toBe(24);
  await space.fill("");
  await expect.poll(async () => (await last()).content.spacing).toBeUndefined();
  await seg("Indent", "M");
  await expect.poll(async () => (await last()).content.indent).toBe("M");

  await add("Button");
  await side.getByRole("textbox", { name: "Width", exact: true }).fill("240");
  await side.getByRole("textbox", { name: "Exact corners" }).fill("6");
  await expect.poll(async () => { const c = (await last()).content; return [c.width, c.radius]; }).toEqual([240, 6]);
  await expect(page.locator(".ed-block").last().locator(".cf-btn").first()).toHaveCSS("border-top-left-radius", "6px");

  await add("Accordion");
  await side.getByRole("tab", { name: /style/i }).click();
  await seg("Corners", "exact");
  await expect.poll(async () => (await last()).style.cornerRadius).toBe(12);
  await side.getByRole("checkbox", { name: /White cards/ }).uncheck();
  await expect.poll(async () => (await last()).style.plainCards).toBe(true);
  await seg("Corners", "theme");
  await expect.poll(async () => (await last()).style.cornerRadius).toBeUndefined();
});

test("columns, tables, charts, markers and dividers", async ({ page }) => {
  test.setTimeout(120_000);
  const { add, last, seg, side } = await newCourse(page);
  const content = async () => (await last()).content as Record<string, never>;

  await add("Text");
  await side.getByRole("button", { name: /^Columns/ }).or(side.getByRole("radio", { name: /^Columns/ })).first().click();
  // The panel's columns are the page's columns, in the same order.
  await side.getByRole("textbox", { name: "Column 2" }).click();
  await page.keyboard.type("Second");
  await expect(page.locator(".ed-block").last().locator(".cf-columns > div").nth(1)).toHaveText("Second");
  await side.getByRole("button", { name: "+ Add a column" }).click();
  await expect.poll(async () => (await content()).columns).toHaveLength(3);
  await side.getByRole("switch", { name: "Pictures above the columns" }).click();
  await expect.poll(async () => (await content()).columnImages).toEqual([{}, {}, {}]);
  await side.getByRole("button", { name: "Remove column 3" }).click();
  await expect.poll(async () => (await content()).columnImages).toHaveLength(2);

  await add("Table");
  await seg("Space in the cells", "L");
  await expect.poll(async () => (await content()).cellPadding).toBe("L");

  await add("Chart");
  await side.getByRole("textbox", { name: /Name of the bottom axis/ }).fill("Month");
  await side.getByRole("button", { name: /^Remove series/ }).last().click();
  await side.getByText("Colors", { exact: true }).click();
  // One label's color, in a chart where no label had one.
  const second = await side.getByRole("textbox", { name: /^Label 2$/ }).inputValue();
  const hex = side.getByRole("textbox", { name: new RegExp(`^${second}`) }).last();
  await hex.fill("#204060");
  await hex.press("Tab");
  await expect.poll(async () => ((await content()).colors as string[] | undefined)?.slice(0, 2)).toEqual(["", "#204060"]);
  await side.getByRole("button", { name: "Clear" }).last().click();
  await expect.poll(async () => (await content()).colors).toBeUndefined();
  await expect.poll(async () => { const c = await content(); return c.categoryLabel ?? c.valueLabel; }).toBe("Month");

  await add("Divider");
  await side.getByRole("button", { name: /^Number/ }).or(side.getByRole("radio", { name: /^Number/ })).first().click();
  await add("Divider");
  await side.getByRole("button", { name: /^Number/ }).or(side.getByRole("radio", { name: /^Number/ })).first().click();
  await expect(page.locator(".cf-divider__numbered span")).toHaveText(["1", "2"]);
  await side.getByRole("textbox", { name: "Number" }).fill("7");
  await expect(page.locator(".cf-divider__numbered span")).toHaveText(["1", "7"]);

  await add("Knowledge check");
  await side.getByRole("switch", { name: /Must answer correctly/ }).click();
  await expect.poll(async () => (await content()).requireCorrect).toBe(true);
  await expect(side.getByLabel("Tries after the first")).toHaveCount(0); // they can always try again
  await expect(page.locator(".ed-block").last().getByText("Answer correctly to continue.")).toBeVisible();
});
