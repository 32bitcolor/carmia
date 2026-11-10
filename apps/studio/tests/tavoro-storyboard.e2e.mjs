// Tavoro storyboard → CourseForge course (Tavoro docs/SUITE.md, step 3): Tavoro on :3100,
// CourseForge studio on :3300 (+ collab on :3200). Run from apps/studio with CDB=<CourseForge
// DATABASE_URL>. Builds a project, objectives, assessment item, card, deliverable and a
// four-screen storyboard in Tavoro's database, connects the apps, then creates the course
// from the storyboard page and checks what landed where. Cleans up after itself.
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

// TipTap documents, as Tavoro stores them.
const t = (text, marks) => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...c) => ({ type: "paragraph", content: c.map((x) => (typeof x === "string" ? t(x) : x)) });
const h = (level, text) => ({ type: "heading", attrs: { level }, content: [t(text)] });
const ul = (...items) => ({ type: "bulletList", content: items.map((i) => ({ type: "listItem", content: [p(i)] })) });
const doc = (...content) => JSON.stringify({ type: "doc", content });

const tag = `sb${Date.now().toString(36)}`;
const tvUser = (await tq(`select id from "User" where email=$1`, [TV_EMAIL]))[0].id;
const WS = (await tq(`select "workspaceId" from "Membership" where "userId"=$1 and role='ADMIN' order by "createdAt" limit 1`, [tvUser]))[0].workspaceId;
if ((await cq(`select "tavoroUrl" from "OrgSettings" where id='org'`))[0]?.tavoroUrl) throw new Error("CourseForge already has Tavoro configured.");
if ((await cq(`select 1 from "User" where email=$1`, [TV_EMAIL])).length) throw new Error(`CourseForge already has ${TV_EMAIL}.`);

// Project, objectives, an assessment item, a board + card, a deliverable on that card, a storyboard.
const P = `${tag}p`, SB = `${tag}s`, BOARD = `${tag}b`, CARD = `${tag}k`, DEL = `${tag}d`;
await tq(`insert into "Project"(id,"workspaceId",name,methodology,"updatedAt") values($1,$2,$3,'SAM',now())`, [P, WS, `${tag} Project`]);
await tq(`insert into "LearningObjective"(id,"projectId",text,position,"updatedAt") values($1,$2,'Identify five red flags in an email','a0',now()),($3,$2,'Report a suspicious message within five minutes','a1',now())`, [`${tag}o1`, P, `${tag}o2`]);
await tq(`insert into "AssessmentItem"(id,"projectId",prompt,"itemType",position,"updatedAt") values($1,$2,'What should you do first when a message looks suspicious?','multiple_choice','a0',now())`, [`${tag}a1`, P]);
await tq(`insert into "AssessmentItemObjective"("itemId","objectiveId") values($1,$2)`, [`${tag}a1`, `${tag}o2`]);
const todo = (await tq(`select id from "WorkspaceStatus" where "workspaceId"=$1 and category='todo' order by position limit 1`, [WS]))[0];
const prefix = `S${Math.random().toString(36).slice(2, 5).toUpperCase().replace(/[^A-Z]/g, "Q")}`;
await tq(`insert into "Board"(id,"workspaceId",name,"cardKeyPrefix","projectId","updatedAt") values($1,$2,$3,$4,$5,now())`, [BOARD, WS, `${tag} Board`, prefix, P]);
await tq(`insert into "Column"(id,"boardId",name,position,"statusId") values($1,$2,'To do','a0',$3)`, [`${tag}c`, BOARD, todo.id]);
await tq(`insert into "Card"(id,"columnId",title,position,"keySeq","statusId","updatedAt") values($1,$2,'Build: Spot the Phish','a1',1,$3,now())`, [CARD, `${tag}c`, todo.id]);
await tq(`insert into "Deliverable"(id,"projectId",name,type,position,"cardId") values($1,$2,'Storyboard: Spot the Phish','storyboard','a0',$3)`, [DEL, P, CARD]);
await tq(`insert into "Storyboard"(id,"workspaceId","deliverableId",title,description,status,"updatedAt") values($1,$2,$3,$4,'Recognise phishing before you click.','approved',now())`, [SB, WS, DEL, `${tag} Spot the Phish`]);
const screens = [
  ["intro", "Why phishing works", doc(h(2, "It's not about being careless"), p("Phishing borrows ", t("trust", [{ type: "bold" }]), " and adds urgency."), ul("Trust", "Urgency", "One small ask")), doc(p("Welcome. In ten minutes you'll spot a phish.")), null, null, null, [`${tag}o1`]],
  ["knowledge_check", "Check yourself", doc(p("Which of these is a red flag?"), ul("[x] The sender's address doesn't match the name", "[ ] A meeting invite you were expecting")), null, null, null, null, []],
  ["video", "Watch: a real phish", null, null, doc(p("Screen recording of an inbox, 60 seconds.")), null, doc(p("Captions required.")), []],
  ["summary", "Report it fast", doc(p("Pause, then check another way. Report anything odd.")), null, null, doc(p("Button that opens the report form.")), null, [`${tag}o2`]],
];
for (const [i, [type, title, ost, narr, vis, inter, dev, objs]] of screens.entries()) {
  const id = `${tag}x${i}`;
  await tq(`insert into "Screen"(id,"storyboardId",title,"screenType",position,"onScreenText",narration,"visualNotes","interactionNotes","developerNotes","updatedAt") values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())`, [id, SB, title, type, `a${i}`, ost, narr, vis, inter, dev]);
  for (const o of objs) await tq(`insert into "ScreenObjective"("screenId","objectiveId") values($1,$2)`, [id, o]);
}

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 } })).newPage();
let courseId = null;
try {
  await page.goto(`${TV}/login`);
  await page.fill('input[name="email"]', TV_EMAIL);
  await page.fill('input[name="password"]', TV_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));

  await page.goto(`${TV}/storyboards/${SB}`);
  await page.getByRole("heading").first().waitFor();
  await page.waitForTimeout(1500);
  ok("no Create course button until CourseForge is connected", (await page.getByRole("button", { name: "Create course" }).count()) === 0);

  // Connect.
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

  // Before signing in to CourseForge once: a clear message.
  await page.goto(`${TV}/storyboards/${SB}`);
  await page.getByRole("button", { name: "Create course" }).click();
  const dlg = page.getByRole("dialog");
  ok("dialog explains what goes where", await seen(dlg.getByText("become build notes")));
  ok("approved storyboard: no approval warning", (await dlg.getByText("isn’t approved yet").count()) === 0);
  await dlg.getByRole("button", { name: "Create course" }).click();
  ok("no CourseForge account yet: says so", await seen(dlg.getByRole("alert").filter({ hasText: "Sign in to CourseForge with Tavoro once" })));
  await dlg.getByRole("button", { name: "Cancel" }).click();

  await page.goto(`${CF}/auth/tavoro/start`);
  await page.waitForURL((u) => u.origin === CF && !u.pathname.startsWith("/auth"), { timeout: 20000 });

  // Create.
  await page.goto(`${TV}/storyboards/${SB}`);
  await page.getByRole("button", { name: "Create course" }).click();
  await dlg.getByRole("button", { name: "Create course" }).click();
  ok("course created", await seen(dlg.getByRole("heading", { name: "Course created" }), 20000));
  ok("…reports build notes and the linked card", await seen(dlg.getByText(/build notes are waiting/)) && (await seen(dlg.getByText("The deliverable’s card is linked to it."))));
  const row = (await cq(`select c.id, c.title, u.email from "Course" c join "User" u on u.id=c."ownerId" where c.title=$1`, [`${tag} Spot the Phish`]))[0];
  courseId = row?.id;
  ok("…owned by the person, named after the storyboard", row?.email === TV_EMAIL);
  ok("dialog links to it", (await dlg.getByRole("link", { name: /Open in CourseForge/ }).getAttribute("href")) === `${CF}/courses/${courseId}`);
  await dlg.getByRole("button", { name: "Close", exact: true }).first().click();
  ok("storyboard now shows Open course", await seen(page.getByRole("link", { name: /Open course/ })));

  // What landed in the course (read through the suite API summary + the comments table + the editor).
  const sbRow = (await tq(`select "courseId" from "Storyboard" where id=$1`, [SB]))[0];
  ok("storyboard remembers its course", sbRow.courseId === courseId);
  ok("deliverable's card linked", (await tq(`select "courseId" from "CardCourse" where "cardId"=$1`, [CARD]))[0]?.courseId === courseId);
  ok("card History records it", (await tq(`select count(*)::int n from "CardActivity" where "cardId"=$1 and kind='course'`, [CARD]))[0].n === 1);
  const notes = await cq(`select context, body, "lessonId", "blockId", "authorName", status from "Comment" where "courseId"=$1 order by "createdAt"`, [courseId]);
  ok("build notes are open comments from Storyboard", notes.length >= 6 && notes.every((n) => n.authorName === "Storyboard" && n.status === "OPEN"), String(notes.length));
  ok("narration became a note", notes.some((n) => n.context === "Narration / VO" && n.body.includes("Welcome")));
  ok("video screen got a build hint", notes.some((n) => n.context === "Screen type" && n.body.includes("video")));
  ok("visual + developer notes kept", notes.some((n) => n.context === "Visual & media notes" && n.body.includes("Screen recording")) && notes.some((n) => n.context === "Developer notes" && n.body.includes("Captions")));
  ok("interaction notes kept", notes.some((n) => n.context === "Interaction & branching" && n.body.includes("report form")));
  ok("assessment items handed over", notes.some((n) => n.context === "Assessment items" && n.body.includes("What should you do first") && n.body.includes("within five minutes")));
  ok("screen objectives noted", notes.some((n) => n.context === "Objectives" && n.body.includes("Identify five red flags")));
  ok("every note is anchored to a lesson", notes.every((n) => n.lessonId));

  // Editor: lessons, content, and the build notes in the comments panel.
  await page.goto(`${CF}/courses/${courseId}`);
  for (const l of ["Why phishing works", "Watch: a real phish", "Report it fast"]) ok(`lesson “${l}”`, await seen(page.getByText(l, { exact: true }), 15000));
  ok("knowledge check merged into the lesson before (no own lesson)", (await page.getByText("Check yourself", { exact: true }).count()) === 0);
  ok("on-screen heading kept as content", await seen(page.getByText("It's not about being careless")));
  ok("narration never reaches learners' content", (await page.locator("main").getByText("Welcome. In ten minutes").count()) === 0);
  const summary = await (await fetch(`${CF}/api/suite/courses?ids=${courseId}`, { headers: { authorization: `Basic ${Buffer.from((() => { const k = JSON.parse(Buffer.from(key.slice(15), "base64url").toString()); return `${k.client_id}:${k.client_secret}`; })()).toString("base64")}` } })).json();
  const s = summary.courses?.[0];
  ok("course summary: 3 lessons, notes counted as open comments", s?.lessons === 3 && s?.openComments === notes.length, JSON.stringify(s));

  // The knowledge check converted into a real question.
  const doc1 = (await cq(`select "yjsState" from "Course" where id=$1`, [courseId]))[0];
  ok("course document saved", doc1.yjsState.length > 100);
  await page.goto(`${CF}/courses/${courseId}`);
  ok("knowledge check became a question block", await seen(page.getByText("Which of these is a red flag?"), 15000));

  // Not approved → warning in the dialog; "Create again" makes another course.
  await tq(`update "Storyboard" set status='draft' where id=$1`, [SB]);
  await page.goto(`${TV}/storyboards/${SB}`);
  await page.getByRole("button", { name: "Create again…" }).click();
  ok("draft storyboard: approval warning", await seen(dlg.getByText("isn’t approved yet")));
  ok("…and says it makes a new course", await seen(dlg.getByText("the one already made from this storyboard stays")));
  await dlg.getByRole("button", { name: "Cancel" }).click();
} finally {
  await tq(`delete from "ConnectedApp" where url=$1`, [CF]);
  await tq(`delete from "Storyboard" where id=$1`, [SB]);
  await tq(`delete from "Board" where id=$1`, [BOARD]);
  await tq(`delete from "Project" where id=$1`, [P]);
  await cq(`update "OrgSettings" set "tavoroUrl"=null,"tavoroClientId"=null,"tavoroSecret"=null,"tavoroWorkspace"=null,"tavoroOnly"=false,"tavoroSyncedAt"=null,"tavoroSyncError"=null,"tavoroRoles"=true where id='org'`);
  await cq(`delete from "Course" where title=$1`, [`${tag} Spot the Phish`]);
  await cq(`delete from "Session" where "userId" in (select id from "User" where email=$1)`, [TV_EMAIL]);
  await cq(`delete from "AuditEvent" where "actorId" in (select id from "User" where email=$1)`, [TV_EMAIL]);
  await cq(`delete from "User" where email=$1`, [TV_EMAIL]);
  await browser.close();
  await tdb.end();
  await cdb.end();
  console.log(`\n${pass} passed, ${fail} failed`);
}
