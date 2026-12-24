import { expect, test } from "@playwright/test";
import pg from "pg";

/**
 * A temporary password opens nothing but choosing your own; the forgotten-password page takes as long for an address
 * with an account as for one without; and one network can't register connected apps without end. Local (needs the database).
 */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const s = Date.now().toString(36);
const id = `temp-${s}`;
const email = `${id}@example.com`;
let org = "", course = "";

test.beforeAll(async () => {
  await db.connect();
  const o = (await db.query(`SELECT u.id, u."passwordHash" h, m."orgId" org FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email='owner@courseforge.local'`)).rows[0];
  org = o.org;
  await db.query(`INSERT INTO "User"(id,email,name,"passwordHash","mustChangePassword") VALUES($1,$2,'Temporary',$3,true)`, [id, email, o.h]);
  await db.query(`INSERT INTO "Membership"("orgId","userId",role) VALUES($1,$2,'EDITOR')`, [org, id]);
  course = `temp-course-${s}`;
  await db.query(`INSERT INTO "Course"(id,title,"ownerId","orgId","yjsState",visibility,"updatedAt") VALUES($1,'Shared',$2,$3,'\\x0000',$4,now())`, [course, o.id, org, "ORG"]);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "Course" WHERE id=$1`, [course]);
  await db.query(`DELETE FROM "OAuthClient" WHERE name=$1`, [`limit ${s}`]);
  await db.query(`DELETE FROM "User" WHERE id=$1`, [id]);
  await db.end();
});

test("with a temporary password, nothing opens until they choose their own", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL(/\/settings\/account\?tab=security&required=1/);
  for (const path of [`/api/courses/${course}/token`, "/api/account/export", "/api/captures/session", "/api/fonts", "/api/import/batches", "/api/templates"]) {
    const r = await page.request.get(path, { maxRedirects: 0 });
    expect(r.status(), path).toBe(401);
  }
  // Pages lead back here, and choosing a password lets them in.
  await page.goto("/");
  await expect(page).toHaveURL(/\/settings\/account/);
  await page.fill("#current", "dev-password-123");
  await page.fill("#next", "my-own-password-456");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect.poll(async () => (await db.query(`SELECT "mustChangePassword" m FROM "User" WHERE id=$1`, [id])).rows[0].m).toBe(false);
  expect((await page.request.get("/api/templates")).status()).toBe(200);
  await page.goto("/");
  await expect(page).toHaveURL("/");
});

test("Forgot password takes no longer for an address with an account", async ({ page }) => {
  const ask = async (address: string) => {
    await page.goto("/forgot");
    await page.fill("#email", address);
    const [r] = await Promise.all([page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/forgot")), page.click("form button")]);
    // What the person waits for. The browser may report the reply as finished later than that, or not at all: say so.
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible({ timeout: 15_000 });
    const ended = await Promise.race([r.finished().then((e) => e?.message ?? ""), new Promise<string>((done) => setTimeout(done, 5_000, "still open after 5 s"))]);
    if (ended) console.log(`the reply for ${address} (${r.status()} ${r.request().resourceType()}): ${ended}`);
    return r.request().timing().responseStart;
  };
  await ask(`warm-up-${s}@example.com`);
  const known: number[] = [], unknown: number[] = [];
  for (let i = 0; i < 3; i++) {
    unknown.push(await ask(`nobody-${s}-${i}@example.com`));
    known.push(await ask(email)); // the first three send mail
  }
  const mid = (a: number[]) => [...a].sort((x, y) => x - y)[1]!;
  console.log(`known ${known.map(Math.round)} ms, unknown ${unknown.map(Math.round)} ms`);
  expect(mid(known) - mid(unknown)).toBeLessThan(6);
  // They did get their links.
  await expect.poll(async () => Number((await db.query(`SELECT count(*) n FROM "PasswordReset" WHERE "userId"=$1`, [id])).rows[0].n)).toBe(3);
});

test("one network can't register connected apps without end", async ({ request }) => {
  // Networks of its own each time: the count lasts an hour, so a second run (or a retry) would start used up.
  const net = `198.18.${Math.floor(Math.random() * 256)}`, busy = `${net}.77`, other = `${net}.78`;
  const register = () => request.post("/oauth/register", { headers: { "x-forwarded-for": busy }, data: { client_name: `limit ${s}`, redirect_uris: ["https://example.com/cb"] } });
  const statuses: number[] = [];
  for (let i = 0; i < 40; i++) statuses.push((await register()).status());
  expect(statuses.slice(0, 20).every((x) => x === 201)).toBe(true);
  expect(statuses.at(-1)).toBe(429);
  // Others aren't held up by it.
  expect((await request.post("/oauth/register", { headers: { "x-forwarded-for": other }, data: { client_name: `limit ${s}`, redirect_uris: ["https://example.com/cb"] } })).status()).toBe(201);
  expect((await request.post("/oauth/register", { headers: { "x-forwarded-for": other }, data: { client_name: "x", redirect_uris: [`https://example.com/${"a".repeat(5000)}`] } })).status()).toBe(400);
});
