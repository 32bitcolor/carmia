import { expect, test, type Page } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import pg from "pg";

/** A captured screen's pages name only the courses you can open; the others are counted. Local (needs the database). */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const s = Date.now().toString(36);
const colleague = `colleague-${s}`;
const [SECRET, SHARED] = [`Restructuring plan ${s}`, `Onboarding ${s}`];
let org = "";
const made: string[] = [];

test.beforeAll(async () => {
  await db.connect();
  const o = (await db.query(`SELECT u."passwordHash" h, m."orgId" org FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email='owner@courseforge.local'`)).rows[0];
  org = o.org;
  await db.query(`INSERT INTO "User"(id,email,name,"passwordHash") VALUES($1,$2,'Cole League',$3)`, [colleague, `${colleague}@example.com`, o.h]);
  await db.query(`INSERT INTO "Membership"("orgId","userId",role) VALUES($1,$2,'EDITOR')`, [org, colleague]);
});
test.afterAll(async () => {
  for (const id of made) await db.query(`DELETE FROM "Course" WHERE id=$1`, [id]);
  await db.query(`DELETE FROM "User" WHERE id=$1`, [colleague]);
  await db.end();
});

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("private courses that use a screen are counted, never named", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  await signIn(page, "owner@courseforge.local");
  const col = await (await page.request.post("/api/captures/collections", { data: { name: `Privacy ${s}`, appUrl: "https://admin.acme.example/", viewport: { width: 1280, height: 800 } } })).json();
  const html = `<!doctype html><html data-cf="1"><head data-cf="2"><title data-cf="3">Users</title></head><body data-cf="4"><h1 data-cf="5">Users</h1></body></html>`;
  const cap = await (await page.request.post(`/api/captures/collections/${col.id}/captures`, { data: { format: "cf-capture/1", url: "https://admin.acme.example/users", title: "Users", viewport: { width: 1280, height: 800, dpr: 1 }, html, scroll: [], click: null, assets: [], capturedAt: new Date().toISOString(), extension: "e2e" } })).json();
  const img = await (await page.request.post(`/api/captures/${cap.id}/image`, { data: { name: "Users screen", alt: "The Users page", showClick: false } })).json();
  const blocks = [{ type: "image", variant: "centered", content: { image: { src: img.src, alt: img.alt, width: img.width, height: img.height } } }];
  await page.goto("/settings/connections");
  await page.fill("#t-name", `privacy ${s}`);
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  const mcp = new Client({ name: "privacy", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  for (const title of [SECRET, SHARED]) {
    const r = (await mcp.callTool({ name: "create_course", arguments: { title, lessons: [{ title: "One", blocks }] } })) as { content: { text?: string }[] };
    const text = r.content[0]!.text!;
    made.push(JSON.parse(text.slice(text.indexOf("{"))).id);
  }
  await db.query(`UPDATE "Course" SET visibility='PRIVATE' WHERE id=$1`, [made[0]]);
  await db.query(`UPDATE "Course" SET visibility='ORG' WHERE id=$1`, [made[1]]);
  // A newer version of the screen, so its page offers to update the courses.
  await db.query(`UPDATE "WebCapture" SET version=2, "createdById"=$2 WHERE id=$1`, [cap.id, colleague]);
  await db.query(`UPDATE "WebCaptureCollection" SET "createdById"=$2 WHERE id=$1`, [col.id, colleague]);

  const theirs = await (await browser.newContext({ baseURL })).newPage();
  await signIn(theirs, `${colleague}@example.com`);
  const screen = `/captures/${col.id}/${cap.id}`;
  for (const url of [screen, `/captures/${col.id}`, "/captures/report", `/api/captures/${cap.id}/courses`]) {
    const body = await (await theirs.request.get(url)).text();
    expect(body, url).not.toContain(SECRET); // nor anywhere in the page's own data
  }
  await theirs.goto(screen);
  await expect(theirs.getByText(`“${SHARED}” and 1 you can't open use an image saved from version 1`)).toBeVisible();
  await expect(theirs.getByRole("button", { name: "Update course" })).toBeVisible();
  await theirs.getByRole("button", { name: "Delete", exact: true }).click();
  const dialog = theirs.getByRole("dialog", { name: /^Delete “/ });
  await expect(dialog).toContainText("2 courses show pictures taken from this screen");
  await expect(dialog.getByRole("listitem")).toHaveText([SHARED, "1 more you can't open"]);
  await theirs.context().close();

  // The owner can open both, and reads both names.
  await page.goto(screen);
  await expect(page.getByText(SECRET).first()).toBeVisible();
  await db.query(`DELETE FROM "WebCaptureCollection" WHERE id=$1`, [col.id]);
});
