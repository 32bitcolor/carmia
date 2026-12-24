import { createDocState, Y } from "@carmia/collab";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

/**
 * Someone whose access ends while a course is open: the live connection ends too, honest browser or not. And someone
 * whose access doesn't end notices nothing. Needs the local stack's collab server with COLLAB_RECHECK_MS=2000 or so
 * (tests/ci/stack.sh sets it), and the database.
 */
const WS = process.env.COLLAB_WS ?? "ws://localhost:3200";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const s = Date.now().toString(36);
const cid = `live${s}`;
let org = "", owner = "", hash = "";
const people: string[] = [];

test.beforeAll(async () => {
  await db.connect();
  const o = (await db.query(`SELECT u.id, u."passwordHash" h, m."orgId" org FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email='owner@courseforge.local'`)).rows[0];
  [org, owner, hash] = [o.org, o.id, o.h];
  const state = createDocState({ id: cid, title: "Confidential", lessons: [{ id: "l", title: "L", blocks: [{ id: "b", type: "text", content: { body: "<p>Words</p>" } }] }] } as never);
  await db.query(`INSERT INTO "Course"(id,title,"ownerId","orgId","yjsState",visibility,"updatedAt") VALUES($1,'Confidential',$2,$3,$4,'ORG',now())`, [cid, owner, org, Buffer.from(state)]);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "Course" WHERE id=$1`, [cid]);
  for (const id of people) await db.query(`DELETE FROM "User" WHERE id=$1`, [id]);
  await db.end();
});

async function member(page: Page, name: string) {
  const id = `live-${name}-${s}`;
  people.push(id);
  await db.query(`INSERT INTO "User"(id,email,name,"passwordHash") VALUES($1,$2,$3,$4)`, [id, `${id}@example.com`, name, hash]);
  await db.query(`INSERT INTO "Membership"("orgId","userId",role) VALUES($1,$2,'EDITOR')`, [org, id]);
  await page.goto("/login");
  await page.fill("#email", `${id}@example.com`);
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  return id;
}
const title = async () => (await db.query(`SELECT title FROM "Course" WHERE id=$1`, [cid])).rows[0].title as string;

test("a suspended member who keeps the connection open and replays their old token can't go on editing", async ({ page }) => {
  const id = await member(page, "leaver");
  const { token } = await (await page.request.get(`/api/courses/${cid}/token`)).json();
  const doc = new Y.Doc();
  let closed = false;
  const p = new HocuspocusProvider({ url: WS, name: cid, document: doc, token, onClose: () => (closed = true) });
  await new Promise<void>((r) => p.on("synced", () => r()));
  await db.query(`UPDATE "Membership" SET "disabledAt"=now() WHERE "userId"=$1`, [id]);
  expect((await page.request.get(`/api/courses/${cid}/token`, { maxRedirects: 0 })).status()).toBe(401);
  await expect.poll(() => closed, { timeout: 20_000 }).toBe(true);
  const before = await title();
  doc.getMap("course").set("title", "CHANGED AFTER SUSPENSION");
  await page.waitForTimeout(4000);
  expect(await title()).toBe(before);
  p.destroy();
});

test("in the editor: view-only from the moment it's changed, back when it's given back, and others notice nothing", async ({ page }) => {
  const id = await member(page, "editor");
  await page.goto(`/courses/${cid}`);
  const field = page.getByRole("textbox", { name: "Course title" });
  await expect(field).toHaveValue(/./);
  // Well past several checks, an ordinary member is still connected and saving.
  await page.waitForTimeout(9000);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await field.fill("Still editing");
  await expect.poll(title, { timeout: 15_000 }).toBe("Still editing");

  // Signed out elsewhere: the editor says it's offline instead of "Saved", and nothing more is stored.
  await db.query(`UPDATE "Membership" SET "disabledAt"=now() WHERE "userId"=$1`, [id]);
  await expect(page.getByText("Offline", { exact: true })).toBeVisible({ timeout: 20_000 });
  await field.fill("Written while suspended");
  await page.waitForTimeout(4000);
  expect(await title()).toBe("Still editing");
  // Given back (or it was only the studio restarting): the open tab recovers by itself, with what they wrote.
  await db.query(`UPDATE "Membership" SET "disabledAt"=NULL WHERE "userId"=$1`, [id]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 25_000 });
  await expect.poll(title, { timeout: 15_000 }).toBe("Written while suspended");
});
