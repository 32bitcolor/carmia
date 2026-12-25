import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createDocState } from "@carmia/collab";
import pg from "pg";

/** Admin → Courses shows 50 at a time: with thousands on one page, it took over a minute to check and could crash a browser tab. */
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
const stamp = `Paged ${randomBytes(4).toString("hex")}`;

test.beforeAll(async () => {
  await db.connect();
  const owner = (await db.query(`SELECT id FROM "User" WHERE email = 'owner@courseforge.local'`)).rows[0].id as string;
  const org = (await db.query(`SELECT "orgId" FROM "Membership" WHERE "userId" = $1 ORDER BY "createdAt" LIMIT 1`, [owner])).rows[0].orgId as string;
  await db.query(
    `INSERT INTO "Course" (id, "orgId", title, "yjsState", "ownerId", "createdAt", "updatedAt")
     SELECT $1 || n, $2, $3 || ' ' || lpad(n::text, 3, '0'), $5, $4, now(), now() - n * interval '1 minute' FROM generate_series(1, 101) n`,
    [`c${randomBytes(8).toString("hex")}`, org, stamp, owner, Buffer.from(createDocState({ id: "paged", title: stamp, lessons: [{ id: "l", title: "One", blocks: [] }] }))],
  );
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "Course" WHERE title LIKE $1`, [`${stamp} %`]);
  await db.end();
});

test("50 at a time, keeping the filter; a page past the end shows the last one", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.goto("/admin/courses");
  await page.getByLabel("Title contains").fill(stamp);
  await page.getByRole("button", { name: "Filter" }).click();
  const rows = page.locator("tbody tr");
  const pages = page.getByRole("navigation", { name: "Pages" });
  await expect(pages).toContainText("1–50 of 101 courses");
  await expect(rows).toHaveCount(50);
  await expect(rows.first()).toContainText(`${stamp} 001`);
  await expect(pages.getByRole("link", { name: "Newer" })).toHaveCount(0);
  await pages.getByRole("link", { name: "Older" }).click();
  await expect(pages).toContainText("51–100 of 101 courses");
  await expect(rows.first()).toContainText(`${stamp} 051`);
  await pages.getByRole("link", { name: "Older" }).click();
  await expect(pages).toContainText("101–101 of 101 courses");
  await expect(rows).toHaveCount(1);
  await expect(pages.getByRole("link", { name: "Older" })).toHaveCount(0);
  await page.goto(`/admin/courses?q=${encodeURIComponent(stamp)}&page=99`);
  await expect(rows.first()).toContainText(`${stamp} 101`);
  await pages.getByRole("link", { name: "Newer" }).click();
  await expect(rows.first()).toContainText(`${stamp} 051`);
});
