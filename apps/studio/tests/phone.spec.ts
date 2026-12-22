import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { devices, expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Carmia on a phone: every page fits a 390px iPhone screen (nothing wider than the screen, which
// would make iOS zoom the whole page out), with no WCAG 2.2 AA violations, and a reviewer can
// comment from a phone. Width is measured against the device, not innerWidth: once a page is too
// wide, the browser widens innerWidth to match and the overflow hides itself.
const { defaultBrowserType: _, isMobile, ...iPhone } = devices["iPhone 14"];
// (Firefox has no phone emulation: there it's just the size.)
test.use(process.env.BROWSER === "firefox" ? iPhone : { ...iPhone, isMobile });

const PHONE = 390;
const TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const width = (page: Page) => page.evaluate(() => Math.max(innerWidth, document.documentElement.scrollWidth));

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

async function check(page: Page, path: string, problems: string[]) {
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  const w = await width(page);
  if (w > PHONE) problems.push(`${path}: ${w}px wide`);
  const axe = await settled(() => new AxeBuilder({ page }).withTags(TAGS).exclude("iframe").analyze());
  for (const v of axe.violations) problems.push(`${path}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target.join(" ")}`);
}

test("every page fits an iPhone screen", async ({ page }) => {
  test.setTimeout(300_000);
  const problems: string[] = [];
  for (const p of ["/login", "/forgot", "/join"]) await check(page, p, problems);
  await signIn(page);
  await page.getByRole("button", { name: "New course" }).click();
  // A title as long as real ones: it has to be cut off or wrap, not push the page wider.
  const title = `Phone ${Date.now().toString(36)}: Managing Devices, Users and Conditional Access Policies Across Your Whole Organization`;
  await page.fill("#title", title);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const course = new URL(page.url()).pathname;

  await page.goto("/brand");
  const kits = page.locator('a[href^="/brand/c"]');
  const kit = (await kits.count()) ? await kits.first().getAttribute("href") : null;
  // A question bank of its own (deleted at the end), so its editor is checked whatever the database holds.
  await page.goto("/banks");
  await page.getByRole("button", { name: "New bank" }).click();
  await page.waitForURL(/\/banks\/c/);
  const bank = new URL(page.url()).pathname;

  const pages = [
    "/", "/?view=list", "/?tab=mine", "/?tab=team", "/review", "/analytics", "/notifications", "/images", "/banks", "/brand", "/brand/fonts", "/brand/presets", "/help", "/help/admin-settings",
    "/settings/account", "/settings/connections", "/settings/members",
    "/admin", "/admin/ai", "/admin/audit", "/admin/courses", "/admin/lti", "/admin/members", "/admin/settings", "/admin/sso",
    course, `${course}/questions`, `${course}/surveys`,
    ...(kit ? [kit] : []), bank,
  ];
  for (const p of pages) await check(page, p, problems);
  await page.goto(bank);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete from library" }).click();
  await page.waitForURL("/banks");
  expect(problems).toEqual([]);
});

test("the brand kit editor switches between the form and the preview", async ({ page }) => {
  await signIn(page);
  await page.goto("/brand");
  const kit = await page.locator('a[href^="/brand/c"]').first().getAttribute("href");
  test.skip(!kit, "No brand kit in this database");
  await page.goto(kit!);
  const tabs = page.getByRole("tablist", { name: "Brand kit view" });
  await expect(tabs.getByRole("tab", { name: "Edit" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Brand name")).toBeVisible();
  await expect(page.getByTitle("Brand preview")).toBeHidden();
  await tabs.getByRole("tab", { name: "Preview" }).tap();
  await expect(page.getByTitle("Brand preview")).toBeVisible();
  await expect(page.getByLabel("Brand name")).toBeHidden();
  expect(await width(page)).toBeLessThanOrEqual(PHONE);
});

test("a reviewer comments from a phone", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await signIn(page);
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Phone review ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  const courseId = new URL(page.url()).pathname.split("/")[2];

  await page.goto("/settings/connections");
  await page.fill("#t-name", "Phone review spec");
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  const base = new URL(page.url()).origin;
  const mcp = new Client({ name: "phone-spec", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const r = await mcp.callTool({ name: "create_review_link", arguments: { course_id: courseId, title: "Phone review" } });
  await mcp.close();
  const text = (r.content as { text: string }[])[0].text;
  const url = JSON.parse(text.slice(text.indexOf("{"))).url as string;

  const phone = await (await browser.newContext(process.env.BROWSER === "firefox" ? iPhone : { ...iPhone, isMobile })).newPage();
  phone.setDefaultTimeout(20_000);
  await phone.goto(url);
  await phone.getByLabel("Your name").fill("Pat Phone");
  await phone.getByRole("button", { name: "Start reviewing" }).tap();

  // The course gets the whole screen; the comments wait behind a button.
  const fab = phone.getByRole("button", { name: /^Comments/ });
  await expect(fab).toBeVisible();
  await expect(phone.getByRole("complementary", { name: "Comments" })).toBeHidden();
  expect(await width(phone)).toBeLessThanOrEqual(PHONE);
  // …in a bar of its own: nothing sits on top of the course.
  const [view, button] = [await phone.locator('iframe[title="Course"]').boundingBox(), await fab.boundingBox()];
  expect(view!.y + view!.height).toBeLessThanOrEqual(button!.y);
  expect(view!.height).toBeGreaterThan(450);

  // A block's pin opens the sheet with the comment box ready.
  const course = phone.frameLocator('iframe[title="Course"]');
  await course.getByRole("button", { name: /Start course/ }).or(course.getByRole("link", { name: /Start course/ })).first().tap();
  await course.locator(".cf-commentpin").first().tap();
  await expect(phone.getByRole("complementary", { name: "Comments" })).toBeVisible();
  // The keyboard comes with it: no second tap needed.
  await expect(phone.getByLabel("Your comment")).toBeFocused();
  await phone.getByLabel("Your comment").fill("Tighten this intro.");
  await phone.getByRole("button", { name: "Post comment" }).tap();
  await expect(phone.getByText("Tighten this intro.")).toBeVisible();
  const axe = await settled(() => new AxeBuilder({ page: phone }).withTags(TAGS).exclude("iframe").analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await phone.getByRole("button", { name: "Close comments" }).tap();
  await expect(fab).toHaveText(/Comments \(1\)/);

  // Any reviewer (not just emailed invites) can say they're done; the course owner hears about it.
  await phone.getByRole("button", { name: "Review complete" }).tap();
  await expect(phone.getByRole("button", { name: "Reopen" })).toBeVisible();
  expect(await width(phone)).toBeLessThanOrEqual(PHONE);
  await phone.reload();
  await expect(phone.getByRole("button", { name: "Reopen" })).toBeVisible();
  await page.goto("/notifications");
  await expect(page.getByText(/Pat Phone finished reviewing “Phone review/).first()).toBeVisible();
  await expect(page.getByText("On Phone review. 1 comment.").first()).toBeVisible();
});
