import AxeBuilder from "@axe-core/playwright";
import { createDocState } from "@carmia/collab";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { settled } from "./steady.ts";

/** Check → Add alt text: every picture in the course beside its alt text, wherever it is. */
const DB = process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge";
const EMAIL = process.env.STUDIO_EMAIL ?? "owner@courseforge.local";
const id = `alt${Date.now().toString(36)}`;
const db = new pg.Client({ connectionString: DB });
const pic = (color: string) => ({ src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="${color}"/></svg>`)}` });

test.beforeAll(async () => {
  await db.connect();
  const me = (await db.query(`SELECT u.id, m."orgId" FROM "User" u JOIN "Membership" m ON m."userId"=u.id WHERE u.email=$1`, [EMAIL])).rows[0];
  const state = createDocState({
    id,
    title: "Alt text course",
    cover: { image: pic("teal") },
    lessons: [
      {
        id: "l1",
        title: "Basics",
        blocks: [
          { id: "g", type: "gallery", content: { items: [{ id: "1", image: pic("red"), caption: "Helmet" }, { id: "2", image: pic("blue"), caption: "Gloves" }] } },
          { id: "i", type: "image", content: { image: pic("red") } },
          { id: "z", type: "image", content: { image: { ...pic("gold"), alt: "A gold sign" } } },
        ],
      },
      { id: "l2", title: "Quiz", type: "quiz", quiz: { questions: [{ id: "q", kind: "single", question: "<p>Which sign?</p>", image: pic("green"), choices: [{ id: "1", text: "<p>a</p>", correct: true }, { id: "2", text: "<p>b</p>" }] }] } },
    ],
    banks: [{ id: "b1", title: "Extra", questions: [{ id: "q2", kind: "single", question: "<p>And this?</p>", image: pic("pink"), choices: [{ id: "1", text: "<p>a</p>", correct: true }, { id: "2", text: "<p>b</p>" }] }] }],
  } as never);
  await db.query(`INSERT INTO "Course" (id, title, "ownerId", "orgId", "yjsState", "updatedAt") VALUES ($1,$2,$3,$4,$5,now())`, [id, "Alt text course", me.id, me.orgId, Buffer.from(state)]);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM "Course" WHERE id=$1`, [id]);
  await db.end();
});

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", EMAIL);
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.goto(`/courses/${id}`);
  await page.waitForSelector("[data-cf-block]");
}

test("every picture is described from one list", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Check", exact: true }).click();
  const check = page.getByRole("complementary", { name: "Course check" });
  await expect(check.getByText("6 pictures have no alt text.")).toBeVisible();
  await expect(check.getByText(/a picture has no alt text/)).toHaveCount(0); // not one line each
  await check.getByRole("button", { name: "Add alt text" }).click();

  const dialog = page.getByRole("dialog", { name: "Alt text" });
  const status = dialog.getByRole("status");
  await expect(status).toHaveText("6 of 7 pictures still need alt text");
  await expect(dialog.getByRole("textbox")).toHaveCount(6);
  const axe = await settled(() => new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // By keyboard, down the list. A finished picture stays where it was.
  await dialog.getByRole("textbox", { name: "Alt text: Cover image" }).click();
  await page.keyboard.type("Teal water ");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("textbox", { name: "Alt text: Gallery, 1, Basics" })).toBeFocused();
  await page.keyboard.type("A red helmet");
  await expect(dialog.getByRole("textbox")).toHaveCount(6);
  await expect(status).toHaveText("4 of 7 pictures still need alt text");
  // The same picture is in another block too.
  await dialog.getByRole("button", { name: "Use for the other place with this picture" }).click();
  await expect(dialog.getByRole("textbox", { name: "Alt text: Image, Basics" })).toHaveValue("A red helmet");
  await dialog.getByRole("checkbox", { name: "Decorative: Gallery, 2, Basics" }).check();
  await expect(dialog.getByRole("textbox", { name: "Alt text: Gallery, 2, Basics" })).toBeDisabled();
  await dialog.getByRole("textbox", { name: "Alt text: Question 1, Quiz" }).fill("A green sign");
  await dialog.getByRole("textbox", { name: "Alt text: Question bank, question 1, Extra" }).fill("A pink sign");
  await expect(status).toHaveText("Every picture is described or decorative");

  await dialog.getByRole("button", { name: "All pictures (7)" }).click();
  await expect(dialog.getByRole("textbox")).toHaveCount(7);
  await dialog.getByRole("button", { name: "Larger picture: Image, Basics" }).first().click();
  await dialog.getByRole("button", { name: "Show in course: Question 1, Quiz" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('nav[aria-label="Lessons"] [aria-current]').first()).toContainText("Quiz");
  await expect(check.getByRole("button", { name: "Add alt text" })).toHaveCount(0);

  // Saved in the course, each in its own place.
  const saved = async () => {
    const c = await (await page.request.get(`/api/courses/${id}/export?format=json`)).json();
    const [g, i] = c.lessons[0].blocks;
    return [c.cover.image.alt.trim(), g.content.items[0].image.alt, g.content.items[1].image.decorative, i.content.image.alt, c.lessons[1].quiz.questions[0].image.alt, c.banks[0].questions[0].image.alt];
  };
  await expect.poll(saved).toEqual(["Teal water", "A red helmet", true, "A red helmet", "A green sign", "A pink sign"]);
});

test("on a phone, from the menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await open(page);
  await page.getByRole("button", { name: /^More/ }).last().click();
  await page.getByRole("menuitem", { name: "Alt text" }).click();
  const dialog = page.getByRole("dialog", { name: "Alt text" });
  await expect(dialog.getByRole("textbox").first()).toBeVisible();
  expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("phone.png") });
});
