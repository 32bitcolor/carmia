import { expect, test, type Browser } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import pg from "pg";

/** Over MCP, people get what they'd get in the studio, and a lesson that's gone stays the only one that is. Local (needs the database). */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const s = Date.now().toString(36);
const viewer = `mcp-viewer-${s}`;

test.beforeAll(async () => {
  await db.connect();
  const o = (await db.query(`SELECT u."passwordHash" h, m."orgId" org FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email='owner@courseforge.local'`)).rows[0];
  await db.query(`INSERT INTO "User"(id,email,name,"passwordHash") VALUES($1,$2,'Vi Viewer',$3)`, [viewer, `${viewer}@example.com`, o.h]);
  await db.query(`INSERT INTO "Membership"("orgId","userId",role) VALUES($1,$2,'VIEWER')`, [o.org, viewer]);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "User" WHERE id=$1`, [viewer]);
  await db.end();
});

async function connect(browser: Browser, baseURL: string, email: string) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.goto("/settings/connections");
  await page.fill("#t-name", `access ${s}`);
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  await context.close();
  const client = new Client({ name: "access", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(text);
    return JSON.parse(text.slice(text.search(/[[{]/)));
  };
}

test("review link addresses are for people who can edit; a lesson that's gone is refused", async ({ browser, baseURL }) => {
  const owner = await connect(browser, baseURL!, "owner@courseforge.local");
  const course = await owner("create_course", { title: `Access ${s}`, lessons: ["One", "Two", "Three"].map((title) => ({ title, blocks: [{ type: "text", content: { body: `<p>${title}</p>` } }] })) });
  try {
    await db.query(`UPDATE "Course" SET visibility='ORG' WHERE id=$1`, [course.id]);
    await owner("create_review_link", { course_id: course.id });
    const mine = await owner("list_review_links", { course_id: course.id });
    expect(mine[0].url).toContain("/review/");

    const asViewer = await connect(browser, baseURL!, `${viewer}@example.com`);
    const theirs = await asViewer("list_review_links", { course_id: course.id });
    expect(theirs).toHaveLength(1);
    expect(theirs[0].url).toBeNull();
    expect(JSON.stringify(theirs)).not.toContain(mine[0].url.split("/review/")[1]);

    const titles = async () => (await owner("get_course", { course_id: course.id, detail: "outline" })).lessons.map((l: { title: string }) => l.title);
    const two = (await owner("get_course", { course_id: course.id, detail: "outline" })).lessons[1].id;
    await owner("delete_lesson", { course_id: course.id, lesson_id: two });
    await expect(owner("delete_lesson", { course_id: course.id, lesson_id: two })).rejects.toThrow(/No lesson/);
    await expect(owner("move_lesson", { course_id: course.id, lesson_id: two, position: 0 })).rejects.toThrow(/No lesson/);
    expect(await titles()).toEqual(["One", "Three"]);
  } finally {
    await db.query(`DELETE FROM "Course" WHERE id=$1`, [course.id]);
  }
});
