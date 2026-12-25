import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test, type Page } from "@playwright/test";
import { answerData } from "./mcp-answer.mjs";

/** An AI assistant's changes can be undone in the editor, the last first, without touching what people did since. */
const TOKEN = "undo assistant";
async function setUp(page: Page, baseURL: string) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.goto("/settings/connections");
  await page.fill("#t-name", TOKEN);
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  const mcp = new Client({ name: "undo", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await mcp.callTool({ name, arguments: args })) as { isError?: boolean; content: { text?: string }[] };
    expect(r.isError, `${name}: ${r.content[0]?.text}`).toBeFalsy();
    return answerData(r.content);
  };
  const text = (heading: string) => ({ type: "text", variant: "heading-paragraph", content: { heading, body: `<p>About ${heading}</p>` } });
  const made = await call("create_course", { title: `Undo ${Date.now().toString(36)}`, lessons: [{ title: "Welcome", blocks: [text("One"), text("Two"), text("Three")] }] });
  const course = async () => (await call("get_course", { course_id: made.id, detail: "full" })) as { id: string; lessons: { id: string; title: string; blocks: { id: string; content: { heading: string; body: string } }[] }[] };
  await page.goto(`/courses/${made.id}`);
  await page.locator(".ed-block").first().waitFor();
  const headings = async () => (await course()).lessons[0]!.blocks.map((b) => b.content.heading).join(" ");
  return { id: made.id as string, call, course, headings, text };
}
const button = (page: Page) => page.getByRole("button", { name: "Undo AI change" });
const panel = (page: Page) => page.getByRole("dialog", { name: "Last change by an AI assistant" });

test("one at a time, the last first; Undo brings it back; what people did stays", async ({ page, baseURL }) => {
  const { id, call, course, headings, text } = await setUp(page, baseURL!);
  await expect(button(page)).toHaveCount(0); // a new course isn't a change to undo
  const [one, two] = (await course()).lessons[0]!.blocks;
  await call("update_block", { course_id: id, block_id: one!.id, content: { heading: "First", body: "<p>Rewritten</p>" } });
  await call("delete_block", { course_id: id, block_id: two!.id });
  await expect(page.locator(".ed-block")).toHaveCount(2);

  await button(page).click();
  await expect(panel(page)).toContainText("Deleted the block “Two” in “Welcome”");
  await expect(panel(page)).toContainText(/, for .+ · /);
  await expect(panel(page).getByRole("listitem")).toContainText(["Changed the block “First” in “Welcome”"]);
  const axe = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/undo-ai.png` });
  await panel(page).getByRole("button", { name: "Undo this change" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Undone. Undo brings it back." })).toBeVisible();
  await expect.poll(headings).toBe("First Two Three");
  // The one before it is next.
  await expect(panel(page)).toContainText("Changed the block “First” in “Welcome”");
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(button(page)).toBeFocused();

  // It was this person's edit, so their Undo and Redo cover it.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(headings).toBe("First Three");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(headings).toBe("First Two Three");

  // Someone has reworded the paragraph since: only the heading goes back. And a block of theirs stays.
  await page.locator(".ed-block").first().locator(".cf-rich-edit").last().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("My own words");
  await expect.poll(async () => (await course()).lessons[0]!.blocks[0]!.content.body).toContain("My own words");
  await button(page).click();
  await panel(page).getByRole("button", { name: "Undo this change" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "One place changed since then was left as it is." })).toBeVisible();
  await expect.poll(headings).toBe("One Two Three");
  expect((await course()).lessons[0]!.blocks[0]!.content.body).toContain("My own words");
  await expect(button(page)).toHaveCount(0); // nothing left

  // It shows up by itself while the editor is open, and survives a reload.
  await call("add_blocks", { course_id: id, lesson_id: (await course()).lessons[0]!.id, blocks: [text("Four"), text("Five")] });
  await expect(button(page)).toBeVisible();
  await page.reload();
  await button(page).click();
  await expect(panel(page)).toContainText("Added 2 blocks in “Welcome”");
  await panel(page).getByRole("button", { name: "Undo this change" }).click();
  await expect.poll(headings).toBe("One Two Three");
});

test("two people press it at once: undone once", async ({ page, browser, baseURL }) => {
  const { id, call, headings, text, course } = await setUp(page, baseURL!);
  await call("add_blocks", { course_id: id, lesson_id: (await course()).lessons[0]!.id, blocks: [text("Four")] });
  const other = await (await browser.newContext({ storageState: await page.context().storageState() })).newPage();
  await other.goto(page.url());
  for (const p of [page, other]) await button(p).click();
  await Promise.all([page, other].map((p) => panel(p).getByRole("button", { name: "Undo this change" }).click()));
  await expect.poll(headings).toBe("One Two Three");
  const said = await Promise.all([page, other].map((p) => p.getByRole("alert").filter({ hasText: /undone/i }).textContent()));
  expect(said.sort()).toEqual(["Someone else has just undone that.", "Undone. Undo brings it back."]);
  await expect(button(page)).toHaveCount(0);
  await expect(button(other)).toHaveCount(0);
  await other.context().close();
});

test("on a phone", async ({ page, baseURL }) => {
  const { id, call, headings, course } = await setUp(page, baseURL!);
  await page.setViewportSize({ width: 390, height: 800 });
  await call("delete_lesson", { course_id: id, lesson_id: ((await call("add_lesson", { course_id: id, lesson: { title: "Part two with a rather long name that has to wrap" } })) as { lesson_id: string }).lesson_id });
  await call("delete_block", { course_id: id, block_id: (await course()).lessons[0]!.blocks[0]!.id });
  await button(page).click();
  const box = (await panel(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/undo-ai-phone.png` });
  await panel(page).getByRole("button", { name: "Undo this change" }).click();
  await expect.poll(headings).toBe("One Two Three");
});
