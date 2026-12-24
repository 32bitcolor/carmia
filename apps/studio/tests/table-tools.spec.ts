import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** A table's rows and columns are changed on the table itself, with the mouse, the keyboard or a spreadsheet's cells. */
async function withTable(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Tables ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.locator(".ed-block").first().waitFor();
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type("Table");
  await page.keyboard.press("Enter");
  await page.locator(".ed-block table").waitFor();
}
const cells = (page: Page) => page.locator(".ed-block table").evaluate((t: HTMLTableElement) => [...t.rows].map((r) => [...r.cells].map((c) => c.querySelector(".is-editor-empty") ? "" : c.innerText.trim()).join("|")));
const cell = (page: Page, row: number, col: number) => page.getByRole("textbox", { name: row === 0 ? `Heading of column ${col + 1}` : `Row ${row + 1}, column ${col + 1}`, exact: true });
const pick = async (page: Page, button: string, item: string) => {
  await page.getByRole("button", { name: button, exact: true }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};
/** The words in the table that a tool lies over. */
const covered = (page: Page) =>
  page.locator(".ed-table").evaluate((el) => {
    const tools = [...el.querySelectorAll(".ed-table__grip, .ed-table__add")].map((b) => b.getBoundingClientRect());
    return [...el.querySelectorAll("caption p, th p, td p")].filter((p) => {
      const range = document.createRange();
      range.selectNodeContents(p);
      return [...range.getClientRects()].some((w) => tools.some((b) => w.left < b.right - 1 && w.right > b.left + 1 && w.top + 3 < b.bottom && w.bottom - 3 > b.top));
    }).map((p) => p.textContent);
  });
const START = ["Plan|Users|Support", "Starter|Up to 10|Email", "Team|Up to 100|Chat and email", "Enterprise|Unlimited|Dedicated manager"];
const undo = (page: Page) => page.getByRole("button", { name: "Undo" }).click();

test("rows and columns: insert, move, copy, clear and delete where you are; one undo each", async ({ page }) => {
  await withTable(page);
  await cell(page, 2, 1).hover();
  await pick(page, "Row 3 options", "Insert row above");
  await expect.poll(() => cells(page)).toEqual([START[0], START[1], "||", START[2], START[3]]);
  // Typing goes on in the new row, in the same column.
  await expect(cell(page, 2, 1)).toBeFocused();
  await page.keyboard.type("Up to 50");
  await expect.poll(async () => (await cells(page))[2]).toBe("|Up to 50|");

  await cell(page, 0, 0).hover();
  await pick(page, "Column 1 options", "Insert column after");
  await expect.poll(async () => (await cells(page))[0]).toBe("Plan||Users|Support");
  await expect(cell(page, 0, 1)).toBeFocused();
  await undo(page);
  await expect.poll(async () => (await cells(page))[0]).toBe("Plan|Users|Support"); // every row, in one undo
  expect((await cells(page))[3]).toBe(START[2]);

  await cell(page, 1, 2).hover();
  await pick(page, "Column 3 options", "Move column back");
  await expect.poll(async () => (await cells(page))[1]).toBe("Starter|Email|Up to 10");
  await cell(page, 1, 0).hover();
  await pick(page, "Row 2 options", "Move row down");
  await expect.poll(async () => (await cells(page))[2]).toBe("Starter|Email|Up to 10");
  await cell(page, 4, 0).hover();
  await pick(page, "Row 5 options", "Delete row");
  await expect.poll(async () => (await cells(page)).length).toBe(4);
  await cell(page, 0, 0).hover();
  await page.getByRole("button", { name: "Row 1 options" }).click();
  await expect(page.getByRole("menuitem", { name: "Move row up" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add a row at the end" }).click();
  await expect(cell(page, 4, 0)).toBeFocused();
  await page.getByRole("button", { name: "Add a column at the end" }).click();
  await expect.poll(async () => (await cells(page))[0]!.split("|").length).toBe(4);
});

test("from the keyboard alone", async ({ page }) => {
  await withTable(page);
  await cell(page, 1, 0).focus();
  await page.keyboard.press("Tab"); // cell to cell, as ever
  await expect(cell(page, 1, 1)).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await expect(page.getByRole("button", { name: "Row 2 options" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: "Column 2 options" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(cell(page, 1, 1)).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Insert row above" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(cell(page, 2, 1)).toBeFocused();
  await expect.poll(async () => (await cells(page)).length).toBe(5);
});

test("cells copied from a spreadsheet fill the table from where they're pasted", async ({ page }) => {
  await withTable(page);
  const paste = async (row: number, col: number, html: string, text: string) => {
    await cell(page, row, col).click();
    await cell(page, row, col).evaluate((el, [html, text]) => { const d = new DataTransfer(); if (html) d.setData("text/html", html); d.setData("text/plain", text!); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, [html, text]);
  };
  await paste(3, 1, `<html><body><!--StartFragment--><table><tr><td>Up to 5,000</td><td>Phone<br>and chat</td><td>$99</td></tr><tr><td>"No" limit</td><td>A &lt; B</td><td></td></tr></table><!--EndFragment--></body></html>`, "Up to 5,000\tPhone and chat\t$99\n");
  await expect.poll(async () => (await cells(page)).slice(3).map((r) => r.replace(/\s+/g, " "))).toEqual(["Enterprise|Up to 5,000|Phone and chat|$99", `|"No" limit|A < B|`]);
  await undo(page);
  await expect.poll(() => cells(page)).toEqual(START);
  // One word, or a paragraph, pastes as text into the cell.
  await cell(page, 1, 0).press("End");
  await paste(1, 0, "", " plan");
  await expect.poll(async () => (await cells(page))[1]).toContain("plan");
  expect((await cells(page)).length).toBe(4);
  // More than a table can hold says so.
  await paste(0, 0, "", Array.from({ length: 70 }, (_, i) => Array.from({ length: 10 }, (_, j) => `${i}.${j}`).join("\t")).join("\n"));
  await expect(page.getByRole("alert").filter({ hasText: "up to 60 rows and 8 columns" })).toBeVisible();
  await expect.poll(async () => (await cells(page)).length).toBe(60);
});

test("accessible; the settings add a column in one undo; usable on a phone", async ({ page }) => {
  await withTable(page);
  await cell(page, 1, 1).hover();
  await page.waitForTimeout(300);
  const r = await new AxeBuilder({ page }).include(".ed-table").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  for (const [r, c] of [[0, 0], [1, 0], [2, 1], [3, 2]] as const) {
    await cell(page, r, c).hover();
    await expect(page.getByRole("button", { name: `Row ${r + 1} options` })).toBeVisible();
    expect(await covered(page), `row ${r + 1}, column ${c + 1}`).toEqual([]);
  }
  await cell(page, 1, 1).hover();
  if (process.env.SHOT) await page.locator(".ed-block").nth(1).screenshot({ path: `${process.env.SHOT}/table-hover.png` });
  await page.getByRole("button", { name: "Row 2 options" }).click();
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/table-menu.png` });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "More columns" }).click();
  await expect.poll(async () => (await cells(page))[0]!.split("|").length).toBe(4);
  await undo(page);
  await expect.poll(() => cells(page)).toEqual(START);
  await page.getByRole("button", { name: "Close block settings" }).or(page.getByRole("button", { name: "Close settings" })).first().click();
  await page.setViewportSize({ width: 390, height: 800 });
  await cell(page, 2, 0).click();
  const grip = (await page.getByRole("button", { name: "Row 3 options" }).boundingBox())!;
  expect(grip.x).toBeGreaterThanOrEqual(0);
  expect(await covered(page), "phone").toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/table-phone.png` });
  await pick(page, "Row 3 options", "Delete row");
  await expect.poll(async () => (await cells(page)).length).toBe(3);
});

test("with a co-editor: the menu keeps to its row, and nobody's cursor is moved", async ({ page, browser }) => {
  await withTable(page);
  const other = await (await browser.newContext({ storageState: await page.context().storageState() })).newPage();
  await other.goto(page.url());
  await other.locator(".ed-block table").waitFor();
  // I open Team's menu; meanwhile a row is added above it.
  await cell(page, 2, 0).hover();
  await page.getByRole("button", { name: "Row 3 options" }).click();
  await cell(other, 0, 0).hover();
  await pick(other, "Row 1 options", "Insert row below");
  await expect.poll(async () => (await cells(page)).length).toBe(5);
  await page.getByRole("menuitem", { name: "Delete row" }).click();
  await expect.poll(() => cells(page)).toEqual([START[0], "||", START[1], START[3]]);
  // Clearing an empty row changes nothing; the next change elsewhere must not pull the cursor there.
  await cell(page, 1, 0).hover();
  await pick(page, "Row 2 options", "Clear row");
  await expect(cell(page, 1, 0)).toBeFocused();
  await page.getByRole("textbox", { name: "Lesson title" }).click();
  await cell(other, 3, 0).hover();
  await pick(other, "Row 4 options", "Duplicate row");
  await expect.poll(async () => (await cells(page)).length).toBe(5);
  await page.waitForTimeout(400);
  await expect(page.getByRole("textbox", { name: "Lesson title" })).toBeFocused();
  // The row whose menu is open is deleted: the menu goes with it.
  await cell(page, 4, 0).hover();
  await page.getByRole("button", { name: "Row 5 options" }).click();
  await cell(other, 4, 0).hover();
  await pick(other, "Row 5 options", "Delete row");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await other.context().close();
});

test("right to left: the row's button is at the row's start; a whole spreadsheet pasted by mistake is quick", async ({ page }) => {
  await withTable(page);
  await page.locator(".ed-canvas").evaluate((el) => el.setAttribute("dir", "rtl"));
  await cell(page, 2, 0).hover();
  const [grip, first, table] = await Promise.all([page.getByRole("button", { name: "Row 3 options" }).boundingBox(), cell(page, 2, 0).boundingBox(), page.locator(".ed-block table").boundingBox()]);
  expect(grip!.x).toBeGreaterThan(first!.x);
  expect(Math.abs(grip!.x - (table!.x + table!.width))).toBeLessThan(24);
  expect(await covered(page)).toEqual([]);
  await page.locator(".ed-canvas").evaluate((el) => el.setAttribute("dir", "ltr"));
  await cell(page, 0, 0).click();
  const ms = await cell(page, 0, 0).evaluate((el) => {
    const d = new DataTransfer();
    d.setData("text/plain", Array.from({ length: 50_000 }, (_, i) => Array.from({ length: 20 }, (_, j) => `${i}.${j}`).join("\t")).join("\n"));
    const t = performance.now();
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true }));
    return performance.now() - t;
  });
  expect(ms).toBeLessThan(4000);
  await expect.poll(async () => (await cells(page)).length).toBe(60);
});
