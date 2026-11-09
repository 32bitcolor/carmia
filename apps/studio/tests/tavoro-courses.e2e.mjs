// Tavoro cards ↔ CourseForge courses (Tavoro docs/SUITE.md, step 2): Tavoro on :3100,
// CourseForge studio on :3300. Run from apps/studio with CDB=<CourseForge DATABASE_URL>.
// Connects the two (via the UI), signs in with Tavoro, makes a board and card, then:
// new course from the card, live status, picker access rules, board badge, CourseForge's
// "Tavoro" link, change and unlink, History, and refusals. Cleans up after itself.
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
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 400));
  }
};

const tag = `cc${Date.now().toString(36)}`;
const tvUser = (await tq(`select id from "User" where email=$1`, [TV_EMAIL]))[0].id;
const WS = (await tq(`select "workspaceId" from "Membership" where "userId"=$1 and role='ADMIN' order by "createdAt" limit 1`, [tvUser]))[0].workspaceId;
if ((await cq(`select "tavoroUrl" from "OrgSettings" where id='org'`))[0]?.tavoroUrl) throw new Error("CourseForge already has Tavoro configured.");
if ((await cq(`select 1 from "User" where email=$1`, [TV_EMAIL])).length) throw new Error(`CourseForge already has ${TV_EMAIL}.`);
// Someone else's private course: must not be linkable by the e2e admin.
const foreign = (await cq(`select c.id, c.title from "Course" c join "User" u on u.id=c."ownerId" where u.email=$1 and c.visibility='PRIVATE' and c."deletedAt" is null and c."folderId" is null and not exists (select 1 from "CourseShare" s where s."courseId"=c.id) limit 1`, [CF_EMAIL]))[0];
if (!foreign) throw new Error("Need one private, unshared course owned by the CourseForge owner.");

// A board and card to work on.
const todo = (await tq(`select id from "WorkspaceStatus" where "workspaceId"=$1 and category='todo' order by position limit 1`, [WS]))[0];
const BOARD = `${tag}b`, CARD = `${tag}k`;
const prefix = `C${Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z]/g, "Q")}`;
await tq(`insert into "Board"(id,"workspaceId",name,"cardKeyPrefix","updatedAt") values($1,$2,$3,$4,now())`, [BOARD, WS, `${tag} Board`, prefix]);
await tq(`insert into "Column"(id,"boardId",name,position,"statusId") values($1,$2,'To do','a0',$3)`, [`${tag}c`, BOARD, todo.id]);
await tq(`insert into "Card"(id,"columnId",title,position,"keySeq","statusId","updatedAt") values($1,$2,$3,'a1',1,$4,now())`, [CARD, `${tag}c`, `Course: ${tag} Onboarding`, todo.id]);
const KEY = `${prefix}-1`;

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
let createdCourse = null;
try {
  // Connect, as before (the sign-in suite covers this in depth).
  await page.goto(`${TV}/login`);
  await page.fill('input[name="email"]', TV_EMAIL);
  await page.fill('input[name="password"]', TV_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(`${TV}/settings/apps`);
  await page.fill("#app-url", CF);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const key = await page.getByLabel("Connection key").inputValue({ timeout: 10000 });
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
  // Sign in as an editor (a Tavoro admin would be an owner, who can open every course).
  await cq(`update "OrgSettings" set "tavoroRoles"=false where id='org'`);

  // Before signing in to CourseForge: the picker explains what to do.
  await page.goto(`${TV}/boards/${BOARD}?card=${CARD}`);
  const drawer = page.getByRole("dialog");
  const course = drawer.locator("section", { has: page.getByRole("heading", { name: "Course", exact: true }) });
  ok("Course section appears once CourseForge is connected", await seen(course));
  await course.getByRole("button", { name: "Link a course" }).click();
  ok("no CourseForge account yet: says to open it once", await seen(course.getByRole("alert").filter({ hasText: "Sign in to CourseForge with Tavoro once" })));
  ok("…with a link that signs in", (await course.getByRole("link", { name: "Open CourseForge" }).getAttribute("href")) === `${CF}/auth/tavoro/start`);
  await course.getByRole("button", { name: "Cancel" }).click();

  // Sign in to CourseForge with Tavoro (creates the linked account).
  await page.goto(`${CF}/auth/tavoro/start`);
  await page.waitForURL((u) => u.origin === CF && !u.pathname.startsWith("/auth"), { timeout: 20000 });

  // New course from the card.
  await page.goto(`${TV}/boards/${BOARD}?card=${CARD}`);
  await course.getByRole("button", { name: "New course in CourseForge" }).click();
  const link = course.getByRole("link", { name: /Onboarding/ });
  ok("new course created and linked", await seen(link, 15000));
  ok("…named after the card, without “Course:”", (await link.innerText()).trim().startsWith(`${tag} Onboarding`), await link.innerText());
  createdCourse = (await cq(`select c.id, c.title, u.email from "Course" c join "User" u on u.id=c."ownerId" where c.title=$1`, [`${tag} Onboarding`]))[0];
  ok("…owned by that person in CourseForge", createdCourse?.email === TV_EMAIL);
  ok("…link opens the course", (await link.getAttribute("href")) === `${CF}/courses/${createdCourse.id}`);
  ok("shows Draft and lesson count", (await seen(course.getByText("Draft", { exact: true }))) && (await seen(course.getByText(/^1 lesson$/))));
  ok("History records it", (await tq(`select count(*)::int n from "CardActivity" where "cardId"=$1 and kind='course'`, [CARD]))[0].n === 1);

  // Live status: a review comment in CourseForge shows after a refresh.
  await cq(`insert into "Comment"(id,"courseId","authorName",body) values($1,$2,'Reviewer','Please fix the intro.')`, [`${tag}cm`, createdCourse.id]);
  await course.getByRole("button", { name: /Synced/ }).click();
  ok("refresh picks up an open review comment", await seen(course.getByText("1 open comment")));

  // Board badge.
  await page.goto(`${TV}/boards/${BOARD}`);
  const face = page.locator('[aria-roledescription="draggable card"]', { hasText: `${tag} Onboarding` });
  ok("board card shows the course badge", await seen(face.locator(`[title="CourseForge course: ${tag} Onboarding"]`)));

  // CourseForge knows the card.
  const links = await page.request.get(`${CF}/api/courses/${createdCourse.id}/tavoro`);
  const lj = await links.json();
  ok("CourseForge lists the Tavoro card", lj.cards?.[0]?.key === KEY && lj.cards[0].url === `${TV}/boards/${BOARD}?card=${CARD}`, JSON.stringify(lj));
  await page.goto(`${CF}/courses/${createdCourse.id}`);
  const tv = page.getByRole("link", { name: new RegExp(KEY) });
  ok("editor header links to the card in Tavoro", await seen(tv, 15000));
  await tv.click();
  await page.waitForURL((u) => u.origin === TV && u.searchParams.get("card") === CARD, { timeout: 15000 }).catch(() => {});
  ok("…and opens it there", await seen(page.getByRole("dialog").getByText(`Course: ${tag} Onboarding`)));

  // The picker: only courses this person can edit; someone else's private course isn't there.
  await course.getByRole("button", { name: "Change" }).click();
  const list = course.getByRole("list", { name: "Courses in CourseForge" });
  await seen(list.getByRole("button").first());
  ok("picker lists own courses", await seen(list.getByRole("button", { name: new RegExp(`${tag} Onboarding`) })));
  await course.getByRole("button", { name: "Cancel" }).click();

  // Access, checked by id at the suite API: someone else's private course is never offered or linkable.
  const k = JSON.parse(Buffer.from(key.slice(15), "base64url").toString());
  const basic = (secret) => ({ authorization: `Basic ${Buffer.from(`${k.client_id}:${secret}`).toString("base64")}` });
  const search = await (await fetch(`${CF}/api/suite/courses?sub=${tvUser}&q=${encodeURIComponent(foreign.title)}`, { headers: basic(k.client_secret) })).json();
  ok("search never offers someone else's private course", Array.isArray(search.courses) && !search.courses.some((c) => c.id === foreign.id), JSON.stringify(search).slice(0, 200));
  const byId = await (await fetch(`${CF}/api/suite/courses?ids=${foreign.id}&sub=${tvUser}`, { headers: basic(k.client_secret) })).json();
  ok("…nor returns it for linking by id", byId.courses?.length === 0);
  const refuse = await fetch(`${CF}/api/suite/courses?ids=${foreign.id}`, { headers: basic("wrong") });
  ok("suite API refuses a wrong secret", refuse.status === 401);

  // Unlink: badge goes, History records it, CourseForge forgets the card.
  await course.getByRole("button", { name: "Unlink" }).click();
  ok("unlinked", await seen(course.getByRole("button", { name: "Link a course" })));
  ok("History records the unlink", (await tq(`select count(*)::int n from "CardActivity" where "cardId"=$1 and kind='course'`, [CARD]))[0].n === 2);
  ok("CourseForge no longer lists the card", (await (await page.request.get(`${CF}/api/courses/${createdCourse.id}/tavoro`)).json()).cards.length === 0);

  // Link it again via the picker.
  await course.getByRole("button", { name: "Link a course" }).click();
  await list.getByRole("button", { name: new RegExp(`${tag} Onboarding`) }).click();
  ok("linked again from the picker", await seen(course.getByRole("link", { name: /Onboarding/ })));

  // Deleted in CourseForge → the card says so after a refresh.
  await cq(`update "Course" set "deletedAt"=now() where id=$1`, [createdCourse.id]);
  await course.getByRole("button", { name: /Synced/ }).click();
  ok("a course deleted in CourseForge is flagged", await seen(course.getByText("This course was deleted in CourseForge.")));

  // New key keeps links.
  await page.goto(`${TV}/settings/apps`);
  await page.getByRole("button", { name: "New key" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "New key" }).click();
  const key2 = await page.getByLabel("Connection key").inputValue({ timeout: 10000 });
  ok("new key issued", key2.startsWith("tavoro-connect:") && key2 !== key);
  ok("…links kept", (await tq(`select count(*)::int n from "CardCourse" where "cardId"=$1`, [CARD]))[0].n === 1);
} finally {
  await tq(`delete from "ConnectedApp" where url=$1`, [CF]);
  await tq(`delete from "Board" where id=$1`, [BOARD]);
  await cq(`update "OrgSettings" set "tavoroUrl"=null,"tavoroClientId"=null,"tavoroSecret"=null,"tavoroWorkspace"=null,"tavoroOnly"=false,"tavoroSyncedAt"=null,"tavoroSyncError"=null,"tavoroRoles"=true where id='org'`);
  if (createdCourse) await cq(`delete from "Course" where id=$1`, [createdCourse.id]);
  await cq(`delete from "Session" where "userId" in (select id from "User" where email=$1)`, [TV_EMAIL]);
  await cq(`delete from "AuditEvent" where "actorId" in (select id from "User" where email=$1)`, [TV_EMAIL]);
  await cq(`delete from "User" where email=$1`, [TV_EMAIL]);
  await browser.close();
  await tdb.end();
  await cdb.end();
  console.log(`\n${pass} passed, ${fail} failed`);
}
