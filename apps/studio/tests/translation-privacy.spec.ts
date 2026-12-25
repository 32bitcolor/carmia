import { expect, test, type Page } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import pg from "pg";

/** A course's translations: every language is listed, but only the courses you can open are named. Local (needs the database). */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const s = Date.now().toString(36);
const colleague = `translator-${s}`;
const TITLE = `Handbook ${s}`;
const [SECRET, SHARED] = [`Plan secret ${s}`, `Handbuch ${s}`];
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

type Listed = { isTranslation: boolean; source: { id: string | null; title: string | null; hidden: boolean }; translations: { id: string | null; title: string | null; locale: string; hidden: boolean }[] };

test("a translation you can't open is listed by language only", async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const connect = async (p: Page) => {
    await p.goto("/settings/connections");
    await p.fill("#t-name", `translations ${s}`);
    await p.click("button:has-text('Create token')");
    const token = await p.locator('[role="status"] code').first().textContent();
    const mcp = new Client({ name: "privacy", version: "1.0.0" });
    await mcp.connect(new StreamableHTTPClientTransport(new URL("/mcp", baseURL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
    return async (name: string, args: object) => {
      const r = (await mcp.callTool({ name, arguments: args as Record<string, unknown> })) as { isError?: boolean; content: { text?: string }[] };
      const text = r.content[0]!.text!;
      return { text, error: !!r.isError, json: <T,>() => JSON.parse(text.slice(text.indexOf("{"))) as T };
    };
  };
  await signIn(page, "owner@courseforge.local");
  const mine = await connect(page);
  const course = (await mine("create_course", { title: TITLE, lessons: [{ title: "One", blocks: [{ type: "text", content: { body: "<p>Hello</p>" } }] }] })).json<{ id: string }>().id;
  const units = (await mine("get_translation_units", { course_id: course, target_language: "fr" })).json<{ units: { id: string; text: string }[] }>().units;
  const title = units.find((u) => u.text === TITLE)!.id;
  const copies: string[] = [];
  for (const [lang, name] of [["fr", SECRET], ["de", SHARED]] as const) copies.push((await mine("apply_translation", { course_id: course, target_language: lang, texts: { [title]: name } })).json<{ courseId: string }>().courseId);
  made.push(...copies, course);
  await db.query(`UPDATE "Course" SET visibility='ORG' WHERE id = ANY($1)`, [[course, copies[1]]]);
  await db.query(`UPDATE "Course" SET visibility='PRIVATE' WHERE id=$1`, [copies[0]]);

  const theirs = await (await browser.newContext({ baseURL, viewport: { width: 1400, height: 950 } })).newPage();
  await signIn(theirs, `${colleague}@example.com`);
  const answers: string[] = [];
  theirs.on("response", (r) => void (r.request().method() === "POST" && r.text().then((t) => answers.push(t), () => {})));
  await theirs.goto(`/courses/${course}`);
  await theirs.getByRole("button", { name: "Export" }).click();
  await theirs.getByRole("menuitem", { name: /Language and translations/ }).click();
  const dialog = theirs.getByRole("dialog", { name: "Language and translations" });
  const row = (language: string) => dialog.getByRole("listitem").filter({ hasText: language });
  await expect(row("German (de)")).toContainText(SHARED);
  await expect(row("German (de)").getByRole("link", { name: "Open" })).toBeVisible();
  await expect(row("French (fr)")).toContainText("You can't open this one");
  await expect(row("French (fr)").getByRole("link")).toHaveCount(0);
  // Publishing together starts with what they can publish.
  await expect(dialog.getByRole("checkbox", { name: /^German/ })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: /^French/ })).toBeDisabled();
  await expect(dialog.getByRole("link", { name: /Download website/ })).toHaveAttribute("href", /languages=de$/);
  if (process.env.SHOT) await theirs.screenshot({ path: `${process.env.SHOT}/translations-hidden.png` });
  expect(answers.join("\n")).not.toContain(SECRET); // nor in the page's own data
  expect(answers.join("\n")).not.toContain(copies[0]!);

  // The same for an assistant.
  const assistant = await connect(theirs);
  const listed = await assistant("list_translations", { course_id: course });
  expect(listed.text).not.toContain(SECRET);
  expect(listed.json<Listed>().translations.map((t) => [t.locale, t.title, t.hidden])).toEqual([["de", SHARED, false], ["fr", null, true]]);

  // The other way around: a translation they can open, of a course they can't.
  await db.query(`UPDATE "Course" SET visibility='PRIVATE' WHERE id=$1`, [course]);
  const back = await assistant("list_translations", { course_id: copies[1] });
  expect(back.text).not.toContain(TITLE);
  expect(back.json<Listed>()).toMatchObject({ isTranslation: true, source: { id: null, title: null, hidden: true } });
  await theirs.goto(`/courses/${copies[1]}`);
  await theirs.getByRole("button", { name: "Export" }).click();
  await theirs.getByRole("menuitem", { name: /Language and translations/ }).click();
  await expect(dialog.getByText("translation of a course you can't open")).toBeVisible();
  await theirs.context().close();

  // Their owner still reads every name.
  expect((await mine("list_translations", { course_id: course })).json<Listed>().translations.map((t) => t.title)).toEqual([SHARED, SECRET]);
});
