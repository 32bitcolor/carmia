// Tavoro suite step 4 (docs/SUITE.md): a CourseForge review link becomes ONE Tavoro card (on the board of
// the card its course is linked to); each reviewer's comment becomes a subtask, done when it is resolved.
// Tavoro on :3100, CourseForge studio on :3300 (+ collab :3200, scheduler tick ~3s). Run from apps/studio with
// CDB=<CourseForge DATABASE_URL>. Cleans up after itself.
import { createRequire } from "node:module";
const require = createRequire("/var/home/ajfunk/tavoro/package.json");
const { chromium } = require("playwright");
const { Client } = require("pg");

const TV = process.env.TV ?? "http://localhost:3100";
const CF = process.env.CF ?? "http://localhost:3300";
const TV_EMAIL = "e2e.admin@tavoro.local", TV_PASS = "e2e-local-only-7f3k";
const CF_EMAIL = "owner@courseforge.local", CF_PASS = "dev-password-123";
const tdb = new Client({ connectionString: process.env.TDB ?? "postgresql://idstudio:idstudio_dev_pw@localhost:5432/idstudio" });
const cdb = new Client({ connectionString: process.env.CDB });
await tdb.connect();
await cdb.connect();
const tq = async (s, a = []) => (await tdb.query(s, a)).rows;
const cq = async (s, a = []) => (await cdb.query(s, a)).rows;
let pass = 0, fail = 0;
const ok = (n, c, x = "") => (c ? (pass++, console.log("PASS", n)) : (fail++, console.log("FAIL", n, x)));
const seen = (loc, ms = 10000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true).catch(() => false);
const until = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await new Promise((r) => setTimeout(r, 400));
  }
};

const tag = `rv${Date.now().toString(36)}`;
const tvUser = (await tq(`select id from "User" where email=$1`, [TV_EMAIL]))[0].id;
const WS = (await tq(`select "workspaceId" from "Membership" where "userId"=$1 and role='ADMIN' order by "createdAt" limit 1`, [tvUser]))[0].workspaceId;
if ((await cq(`select "tavoroUrl" from "OrgSettings" where id='org'`))[0]?.tavoroUrl) throw new Error("CourseForge already has Tavoro configured.");
if ((await cq(`select 1 from "User" where email=$1`, [TV_EMAIL])).length) throw new Error(`CourseForge already has ${TV_EMAIL}.`);

// A board with two columns; the course's card sits in the second, so "first column" is visible.
const P = `${tag}p`, BOARD = `${tag}b`, CARD = `${tag}k`, CARD2 = `${tag}k2`;
const todo = (await tq(`select id from "WorkspaceStatus" where "workspaceId"=$1 and category='todo' order by position limit 1`, [WS]))[0];
const prefix = `R${Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z]/g, "Q")}`;
await tq(`insert into "Project"(id,"workspaceId",name,methodology,"updatedAt") values($1,$2,$3,'SAM',now())`, [P, WS, `${tag} Project`]);
await tq(`insert into "Board"(id,"workspaceId",name,"cardKeyPrefix","projectId","updatedAt") values($1,$2,$3,$4,$5,now())`, [BOARD, WS, `${tag} Board`, prefix, P]);
await tq(`insert into "Column"(id,"boardId",name,position,"statusId") values($1,$2,'To do','a0',$3),($4,$2,'Building','a1',$3)`, [`${tag}c1`, BOARD, todo.id, `${tag}c2`]);
await tq(`insert into "Card"(id,"columnId",title,position,"keySeq","statusId","updatedAt") values($1,$2,'Build: Spot the Phish','a0',1,$3,now()),($4,$2,'Build: Passwords','a1',2,$3,now())`, [CARD, `${tag}c2`, todo.id, CARD2]);
await tq(`update "Board" set "cardKeySeq"=2 where id=$1`, [BOARD]);

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
const subtasks = (cardId) => tq(`select id,title,done,description from "Card" where "parentCardId"=$1 order by position`, [cardId]);
const reviewCards = (title) => tq(`select id,title,"columnId","dueDate",description from "Card" where title=$1 and "columnId" is not null`, [`Review: ${title}`]);
try {
  await page.goto(`${TV}/login`);
  await page.fill('input[name="email"]', TV_EMAIL);
  await page.fill('input[name="password"]', TV_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));

  // Connect the apps and sign in to CourseForge once.
  await page.goto(`${TV}/settings/apps`);
  await page.fill("#app-url", CF);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const key = await page.getByLabel("Connection key").inputValue({ timeout: 10000 });
  const kj = JSON.parse(Buffer.from(key.slice(15), "base64url").toString());
  const auth = `Basic ${Buffer.from(`${kj.client_id}:${kj.client_secret}`).toString("base64")}`;
  const owner = await (await browser.newContext()).newPage();
  await owner.goto(`${CF}/login`);
  await owner.fill("#email", CF_EMAIL);
  await owner.fill("#password", CF_PASS);
  await owner.getByRole("button", { name: "Sign in" }).click();
  await owner.waitForURL((u) => !u.pathname.startsWith("/login"));
  await owner.goto(`${CF}/admin/settings`);
  const sec = owner.locator("form", { has: owner.getByRole("heading", { name: "Sign in with Tavoro" }) });
  await sec.locator("#t-key").fill(key);
  await sec.getByRole("button", { name: "Save" }).click();
  await sec.getByRole("status").waitFor({ timeout: 10000 });
  await page.goto(`${CF}/auth/tavoro/start`);
  await page.waitForURL((u) => u.origin === CF && !u.pathname.startsWith("/auth"), { timeout: 20000 });
  const appId = (await tq(`select id from "ConnectedApp" where url=$1`, [CF]))[0].id;

  // Two courses (made the way Tavoro makes them); the first is linked to a card.
  const mk = async (title) => (await (await fetch(`${CF}/api/suite/courses`, { method: "POST", headers: { authorization: auth, "content-type": "application/json" }, body: JSON.stringify({ sub: tvUser, title }) })).json()).course.id;
  const course1 = await mk(`${tag} Spot the Phish`);
  const course2 = await mk(`${tag} Passwords`);
  const link = (card, course, title) => tq(`insert into "CardCourse"(id,"cardId","appId","courseId",title,summary,"syncedAt") values($1,$2,$3,$4,$5,'{}',now())`, [`${tag}l${card}`, card, appId, course, title]);
  await link(CARD, course1, `${tag} Spot the Phish`);

  // Create a review link from the editor.
  const makeLink = async (courseId, title) => {
    await page.goto(`${CF}/courses/${courseId}`);
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await page.fill("#rv-name", title);
    await page.getByRole("button", { name: "Create review link" }).click();
    const a = page.locator(`a[aria-label="Open ${title}"]`);
    await a.waitFor({ timeout: 15000 });
    return (await a.getAttribute("href")).split("/review/")[1];
  };
  const T1 = `${tag} SME review`;
  const token1 = await makeLink(course1, T1);
  const card = await until(async () => (await reviewCards(T1))[0]);
  ok("making a review link creates a Tavoro card", !!card);
  ok("…one card, in the board's first column (not the linked card's)", card?.columnId === `${tag}c1`);
  ok("…assigned to the person who made the link", (await tq(`select 1 from "CardAssignee" where "cardId"=$1 and "userId"=$2`, [card.id, tvUser])).length === 1);
  ok("…linked to the course", (await tq(`select 1 from "CardCourse" where "cardId"=$1 and "courseId"=$2`, [card.id, course1])).length === 1);
  ok("…related to the course's card", (await tq(`select 1 from "CardLink" where "fromId"=$1 and "toId"=$2 and type='relates'`, [card.id, CARD])).length === 1);
  ok("…with no subtasks yet", (await subtasks(card.id)).length === 0);
  ok("…its description never contains the review link's secret token", !String(card.description).includes(token1));
  await page.reload();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  ok("CourseForge shows the card's key", await seen(page.getByRole("link", { name: new RegExp(`^${prefix}-3$`) }), 8000));

  // A reviewer (no account) comments; each comment is a subtask.
  const rev = await browser.newContext();
  const snap = (await cq(`select snapshot from "ReviewLink" where "tokenHash" is not null and "courseId"=$1`, [course1]))[0].snapshot;
  const lesson = snap.lessons[0], block = lesson.blocks[0];
  await rev.request.post(`${CF}/api/review/${token1}/session`, { data: { name: "Maria Lopez" } });
  const say = async (body, extra = {}) => (await rev.request.post(`${CF}/api/review/${token1}/comments`, { data: { body, lessonId: lesson.id, blockId: block?.id, ...extra } })).json();
  const c1 = await say("Please change “click” to “select” in the first step.");
  const c2 = await say("The second paragraph is too long.\nSplit it in two.");
  const two = await until(async () => ((await subtasks(card.id)).length === 2 ? await subtasks(card.id) : null));
  ok("each comment becomes a subtask", !!two);
  ok("…titled with the reviewer's name and the comment", two?.[0].title.startsWith("Maria Lopez: Please change") && two?.[1].title.startsWith("Maria Lopez: The second paragraph"));
  ok("…open to begin with", two?.every((s) => !s.done));
  ok("…full text and place kept in the description", String(two?.[1].description).includes("Split it in two") && String(two?.[1].description).includes("Lesson 1"));
  ok("…each subtask has a key number", (await tq(`select count(*)::int n from "Card" where "parentCardId"=$1 and "keySeq" is not null`, [card.id]))[0].n === 2);
  ok("the card's History records the subtasks", (await tq(`select count(*)::int n from "CardActivity" where "cardId"=$1 and kind='subtask'`, [card.id]))[0].n === 2);

  // Resolving in CourseForge ticks the subtask.
  await page.goto(`${CF}/courses/${course1}?comments=1`);
  await page.getByRole("button", { name: "Resolve" }).first().click();
  const done1 = await until(async () => (await subtasks(card.id)).filter((s) => s.done).length === 1);
  ok("resolving a comment completes its subtask", !!done1);
  ok("…the right one (the first comment)", (await subtasks(card.id))[0].done === true);

  // A person's own tick in Tavoro isn't undone by later syncs, and nothing is duplicated.
  await tq(`update "Card" set done=false where id=$1`, [(await subtasks(card.id))[0].id]);
  await say("One more thing: the logo is blurry.");
  const three = await until(async () => ((await subtasks(card.id)).length === 3 ? await subtasks(card.id) : null));
  ok("a new comment adds exactly one subtask", !!three);
  ok("…an un-ticked subtask in Tavoro stays as the person left it", three?.[0].done === false);
  ok("…still one review card", (await reviewCards(T1)).length === 1);

  // Resolve the second comment too; a reviewer's reply re-opens a resolved thread, and the subtask follows.
  await page.goto(`${CF}/courses/${course1}?comments=1`);
  await page.getByRole("button", { name: "Resolve" }).first().click();
  ok("resolving the second comment completes its subtask", !!(await until(async () => (await subtasks(card.id))[1].done)));
  await say("Sorry, I meant the third paragraph.", { parentId: c2.id });
  ok("a reply re-opens the thread and its subtask", !!(await until(async () => (await subtasks(card.id))[1].done === false)));
  ok("…replies don't add subtasks", (await subtasks(card.id)).length === 3);

  // A course with no card in Tavoro: nothing is made yet, then it is when a card gets linked.
  const T2 = `${tag} Passwords review`;
  const token2 = await makeLink(course2, T2);
  await page.waitForTimeout(2500);
  ok("a course with no linked card: no card is made", (await reviewCards(T2)).length === 0);
  ok("…the dialog says why", await seen(page.getByText("No Tavoro card yet")));
  await link(CARD2, course2, `${tag} Passwords`);
  const late = await until(async () => (await reviewCards(T2))[0], 20000);
  ok("…linking a card later still creates it (retry)", !!late);
  ok("…in that card's board", !!late && late.columnId === `${tag}c1`);
  await rev.request.post(`${CF}/api/review/${token2}/session`, { data: { name: "Sam Park" } });

  // Deleting the card in Tavoro on purpose isn't undone.
  await tq(`delete from "Card" where id=$1`, [card.id]);
  await say("A comment after the card was deleted.");
  await page.waitForTimeout(5000);
  ok("a deleted review card is not made again", (await reviewCards(T1)).length === 0);
  const linkId1 = (await cq(`select id from "ReviewLink" where title=$1`, [T1]))[0].id;
  const item = (await tq(`select "cardId" from "SuiteItem" where kind='review' and "externalId"=$1`, [linkId1]))[0];
  ok("…the item stays as a tombstone", item && item.cardId === null);
  ok("CourseForge stops waiting on it", (await cq(`select "tavoroSyncPending" p from "ReviewLink" where id=$1`, [linkId1]))[0].p === false);
} finally {
  await tq(`delete from "ConnectedApp" where url=$1`, [CF]);
  await tq(`delete from "Board" where id=$1`, [BOARD]);
  await tq(`delete from "Project" where id=$1`, [P]);
  await cq(`update "OrgSettings" set "tavoroUrl"=null,"tavoroClientId"=null,"tavoroSecret"=null,"tavoroWorkspace"=null,"tavoroOnly"=false,"tavoroSyncedAt"=null,"tavoroSyncError"=null,"tavoroRoles"=true where id='org'`);
  await cq(`delete from "Course" where title like $1`, [`${tag} %`]);
  await cq(`delete from "Session" where "userId" in (select id from "User" where email=$1)`, [TV_EMAIL]);
  await cq(`delete from "AuditEvent" where "actorId" in (select id from "User" where email=$1)`, [TV_EMAIL]);
  await cq(`delete from "User" where email=$1`, [TV_EMAIL]);
  await browser.close();
  await tdb.end();
  await cdb.end();
  console.log(`\n${pass} passed, ${fail} failed`);
}
