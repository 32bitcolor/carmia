import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import pg from "pg";

/** One course whose stored data can't be read leaves everyone else's work reachable. */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const id = `c${randomBytes(10).toString("hex")}`;
const title = `Damaged ${id.slice(-6)}`;

test.beforeAll(async () => {
  await db.connect();
  const owner = (await db.query(`SELECT id FROM "User" WHERE email = 'owner@courseforge.local'`)).rows[0].id as string;
  const org = (await db.query(`SELECT "orgId" FROM "Membership" WHERE "userId" = $1 ORDER BY "createdAt" LIMIT 1`, [owner])).rows[0].orgId as string;
  await db.query(`INSERT INTO "Course" (id, "orgId", title, "yjsState", "ownerId", "updatedAt") VALUES ($1, $2, $3, $4, $5, now())`, [id, org, title, Buffer.from([1, 200, 7, 3]), owner]);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "Course" WHERE id = $1`, [id]);
  await db.end();
});

test("the Courses page, the image library and Admin still open, and the damaged course is listed", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await expect(page.getByRole("button", { name: "New course" })).toBeVisible();
  await expect(page.getByText(title).first()).toBeVisible();
  for (const [path, heading] of [["/?view=list", "Courses"], ["/images", "Images"], ["/admin/courses", "Courses"], ["/analytics", "Analytics"], ["/review", "Review"]] as const) {
    const r = await page.goto(path);
    expect(r!.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }).first(), `${path} (${heading})`).toBeVisible();
  }
});
