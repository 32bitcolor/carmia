import { createHash, scryptSync } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import pg from "pg";

/**
 * Links anyone can open: wrong passwords and comments are limited, however many are sent at once and whatever name is
 * typed, for course reviews and file reviews; and huge requests are refused. Local (needs the database).
 */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const s = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const PASS = "right-password";
const course = `lim-course-${s}`;
// Networks of its own each time: the counts outlast a run.
const net = () => `198.19.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const links = [
  { what: "a course review", token: `review-token-${s}`, api: "review" },
  { what: "a file review", token: `fileee-token-${s}`, api: "file-review" },
];

test.beforeAll(async () => {
  await db.connect();
  const o = (await db.query(`SELECT u.id, m."orgId" org FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email='owner@courseforge.local'`)).rows[0];
  const salt = Buffer.from("0123456789abcdef");
  const hash = `scrypt$${salt.toString("base64")}$${scryptSync(PASS, salt, 64).toString("base64")}`;
  await db.query(`INSERT INTO "Course"(id,title,"ownerId","orgId","yjsState",visibility,"updatedAt") VALUES($1,'Limits',$2,$3,'\\x0000','ORG',now())`, [course, o.id, o.org]);
  await db.query(`INSERT INTO "ReviewLink"(id,"courseId",title,"tokenHash","tokenEnc",snapshot,"passwordHash","createdById","orgId","updatedAt") VALUES($1,$2,'Limits',$3,'x',$4,$5,$6,$7,now())`, [`lim-r-${s}`, course, sha(links[0]!.token), JSON.stringify({ id: course, title: "Limits", lessons: [] }), hash, o.id, o.org]);
  await db.query(`INSERT INTO "FileReview"(id,title,kind,"tokenHash","tokenEnc","passwordHash","ownerId","orgId","updatedAt") VALUES($1,'Limits','image',$2,'x',$3,$4,$5,now())`, [`lim-f-${s}`, sha(links[1]!.token), hash, o.id, o.org]);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "FileReview" WHERE id=$1`, [`lim-f-${s}`]);
  await db.query(`DELETE FROM "Course" WHERE id=$1`, [course]);
  await db.end();
});

for (const { what, token, api } of links) {
  const start = (request: APIRequestContext, ip: string, password: string, name = "Guest") => request.post(`/api/${api}/${token}/session`, { headers: { "x-forwarded-for": ip }, data: { name, password } });

  test(`${what}: a burst of wrong passwords can't get past the limit, and others can still get in`, async ({ request }) => {
    const ip = net();
    const answers = await Promise.all(Array.from({ length: 120 }, async (_, i) => ((await (await start(request, ip, `guess-${i}`)).json()) as { error: string }).error));
    expect(answers.filter((a) => a === "That password isn't right.").length).toBe(30);
    expect(answers.filter((a) => a.startsWith("Too many wrong passwords")).length).toBe(90);
    // The right one doesn't help that network now, but works from another.
    expect((await start(request, ip, PASS)).status()).toBe(400);
    expect((await start(request, net(), PASS)).status()).toBe(200);
  });

  test(`${what}: typing a new name doesn't get around the comment limit`, async ({ playwright, baseURL }) => {
    const ip = net();
    const ctx = await playwright.request.newContext({ baseURL });
    let kept = 0, refused = "";
    for (let n = 0; n < 8 && !refused; n++) {
      expect((await start(ctx, ip, PASS, `Someone ${n}`)).status()).toBe(200);
      for (let i = 0; i < 25 && !refused; i++) {
        const r = await ctx.post(`/api/${api}/${token}/comments`, { headers: { "x-forwarded-for": ip }, data: { body: `c${n}.${i}` } });
        if (r.ok()) kept++;
        else refused = ((await r.json()) as { error: string }).error;
      }
    }
    expect(refused).toContain("commenting very quickly");
    expect(kept).toBe(150);
    await ctx.dispose();
  });

  test(`${what}: a huge request is refused`, async ({ request }) => {
    const r = await request.post(`/api/${api}/${token}/session`, { headers: { "x-forwarded-for": net() }, data: { name: "Guest", password: PASS, pad: "x".repeat(2_000_000) } });
    expect(r.status()).toBe(400);
  });
}
