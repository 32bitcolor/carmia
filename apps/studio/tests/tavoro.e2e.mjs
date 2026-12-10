// Sign in with Tavoro (docs/TAVORO.md): Tavoro on :3100, CourseForge studio on :3300.
// Run from apps/studio with CDB=<CourseForge DATABASE_URL>; needs a Tavoro checkout at ~/tavoro.
// Connect in Tavoro → paste key in CourseForge → sign in → Tavoro-only → member sync
// → negative cases → disconnect. Cleans up after itself.
import { createRequire } from "node:module";
import { createHash, randomBytes } from "node:crypto";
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
const seen = (loc, ms = 8000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true).catch(() => false);
const ok = (n, c, x = "") => (c ? (pass++, console.log("PASS", n)) : (fail++, console.log("FAIL", n, x)));
const until = async (fn, ms = 20000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 500));
  }
};
const tag = `st${Date.now().toString(36)}`;
const tvUser = (await tq(`select id from "User" where email=$1`, [TV_EMAIL]))[0].id;
const WS = (await tq(`select "workspaceId" from "Membership" where "userId"=$1 and role='ADMIN' order by "createdAt" limit 1`, [tvUser]))[0].workspaceId;
const orgBefore = (await cq(`select "tavoroUrl" from "OrgSettings" where id='org'`))[0];
if (orgBefore?.tavoroUrl) throw new Error("CourseForge already has Tavoro configured; refusing to overwrite.");
const existing = (await cq(`select id, "tavoroSub" from "User" where email=$1`, [TV_EMAIL]))[0];
if (existing) throw new Error(`CourseForge already has ${TV_EMAIL}; remove it first.`);

// A Tavoro member for the sync check: suspended later, then restored.
const syncTv = `${tag}u`;
await tq(`insert into "User"(id,email,name,"passwordHash","updatedAt") values($1,$2,'Sync Person','x',now())`, [syncTv, `${tag}@tavoro.local`]);
await tq(`insert into "Membership"(id,"userId","workspaceId",role) values($1,$2,$3,'MEMBER')`, [`${tag}m`, syncTv, WS]);
// CourseForge accounts linked to it, and to someone Tavoro has never heard of.
await cq(`insert into "User"(id,email,name,"passwordHash","tavoroSub",role) values($1,$2,'Sync Person','x',$3,'VIEWER')`, [`${tag}c1`, `${tag}@tavoro.local`, syncTv]);
await cq(`insert into "User"(id,email,name,"passwordHash","tavoroSub") values($1,$2,'Ghost','x',$3)`, [`${tag}c2`, `${tag}ghost@x.local`, `${tag}nobody`]);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
const page = await ctx.newPage();
let key = "";
try {
  // 1. Connect in Tavoro.
  await page.goto(`${TV}/login`);
  await page.fill('input[name="email"]', TV_EMAIL);
  await page.fill('input[name="password"]', TV_PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await page.goto(`${TV}/settings/apps`);
  ok("connected apps page", await page.getByRole("heading", { name: "Connected apps" }).isVisible());
  await page.fill("#app-url", "javascript:alert(1)");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.fill("#app-url", "ftp://x.example.com");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  ok("rejects a non-https address", await seen(page.getByRole("alert").filter({ hasText: "https://" })));
  await page.fill("#app-url", `${CF}/`);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  key = await page.getByLabel("Connection key").inputValue({ timeout: 10000 });
  ok("shows a connection key once", key.startsWith("tavoro-connect:"));
  const decoded = JSON.parse(Buffer.from(key.slice(15), "base64url").toString());
  ok("key names this Tavoro", decoded.tavoro === TV, decoded.tavoro);
  const app = (await tq(`select * from "ConnectedApp" where "clientId"=$1`, [decoded.client_id]))[0];
  ok("secret stored sealed, not plain", app && !app.secretSealed.includes(decoded.client_secret) && app.url === CF);
  await page.getByRole("button", { name: "Done" }).click();
  await page.reload();
  ok("sidebar links to CourseForge", (await page.getByRole("link", { name: "CourseForge" }).getAttribute("href")) === `${CF}/auth/tavoro/start`);
  await page.fill("#app-url", CF);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  ok("won't connect the same app twice", await seen(page.getByRole("alert").filter({ hasText: "already connected" })));

  // 2. Paste the key in CourseForge (as its owner, in another browser).
  const owner = await (await browser.newContext()).newPage();
  await owner.goto(`${CF}/login`);
  ok("CourseForge login: no Tavoro button before connecting", (await owner.getByRole("link", { name: "Sign in with Tavoro" }).count()) === 0);
  await owner.fill("#email", CF_EMAIL);
  await owner.fill("#password", CF_PASS);
  await owner.getByRole("button", { name: "Sign in" }).click();
  await owner.waitForURL((u) => !u.pathname.startsWith("/login"));
  await owner.goto(`${CF}/admin/settings`);
  const section = owner.locator("form", { has: owner.getByRole("heading", { name: "Sign in with Tavoro" }) });
  await section.locator("#t-key").fill("tavoro-connect:garbage");
  await section.getByRole("button", { name: "Save" }).click();
  ok("bad key refused", await seen(section.getByRole("alert")));
  const wrong = `tavoro-connect:${Buffer.from(JSON.stringify({ ...decoded, client_secret: "tvsec_wrong" })).toString("base64url")}`;
  await section.locator("#t-key").fill(wrong);
  await section.getByRole("button", { name: "Save" }).click();
  ok("wrong secret refused (checked against Tavoro)", await seen(section.getByRole("alert").filter({ hasText: "didn’t accept" })));
  await section.locator("#t-key").fill(key);
  await section.getByRole("button", { name: "Save" }).click();
  ok("key saved", await seen(section.getByRole("status")));
  const org = (await cq(`select * from "OrgSettings" where id='org'`))[0];
  ok("CourseForge stores the secret sealed", org.tavoroUrl === TV && org.tavoroClientId === decoded.client_id && org.tavoroSecret && !Buffer.from(org.tavoroSecret).toString("latin1").includes(decoded.client_secret), JSON.stringify([org.tavoroUrl, org.tavoroClientId, !!org.tavoroSecret]));
  const audit = (await cq(`select detail from "AuditEvent" where action='settings.changed' order by at desc limit 1`))[0];
  ok("audit log never holds the secret", !JSON.stringify(audit.detail).includes(decoded.client_secret) && audit.detail.tavoroSecret === "changed");

  // 3. Sign in with Tavoro: already signed in there, so no typing.
  await page.goto(`${CF}/login?next=/brand`);
  await page.getByRole("link", { name: "Sign in with Tavoro" }).click();
  await page.waitForURL((u) => u.origin === CF && u.pathname === "/brand", { timeout: 20000 });
  ok("lands on next page in CourseForge", true);
  const made = (await cq(`select * from "User" where email=$1`, [TV_EMAIL]))[0];
  ok("account created and linked", made && made.tavoroSub === tvUser);
  ok("roles follow Tavoro: a Tavoro admin is an owner here", made.role === "OWNER", made.role);
  await owner.goto(`${CF}/admin/members`);
  ok("Members: a linked member's role is locked", await owner.getByLabel(`Role for ${made.name}`).isDisabled());
  ok("sign-in audited", (await cq(`select count(*)::int n from "AuditEvent" where action='auth.sign-in' and "actorId"=$1 and detail->>'via'='tavoro'`, [made.id]))[0].n === 1);
  ok("CourseForge sidebar links back to Tavoro", (await page.getByRole("link", { name: "Tavoro" }).first().getAttribute("href")) === `${TV}/dashboard`);
  ok("pending cookie cleared", !(await ctx.cookies(CF)).some((c) => c.name === "cf_tavoro"));
  const app2 = (await tq(`select "lastUsedAt" from "ConnectedApp" where "clientId"=$1`, [decoded.client_id]))[0];
  ok("Tavoro records the sign-in", !!app2.lastUsedAt);

  // Sign out of CourseForge; the Tavoro sidebar link signs straight back in.
  await page.goto(`${CF}/`);
  // The account menu at the foot of the sidebar (its name includes the email).
  await page.locator('aside button[aria-haspopup="menu"]').first().click();
  await page.getByRole("menuitem", { name: "Sign out" }).first().click();
  await page.waitForURL((u) => u.pathname === "/login");
  await page.goto(`${TV}/dashboard`);
  await page.getByRole("link", { name: "CourseForge" }).click();
  await page.waitForURL((u) => u.origin === CF && !u.pathname.startsWith("/login") && !u.pathname.startsWith("/auth"), { timeout: 20000 });
  ok("Tavoro sidebar link signs in again", (await cq(`select count(*)::int n from "User" where email=$1`, [TV_EMAIL]))[0].n === 1);

  // 4. Tavoro-only: /login goes straight to Tavoro; editors can't use a password.
  //    (Roles stop following Tavoro here, so this account can be an editor.)
  await cq(`update "OrgSettings" set "tavoroRoles"=false where id='org'`);
  await cq(`update "User" set role='EDITOR' where id=$1`, [made.id]);
  await cq(`update "User" set "passwordHash"=$2 where id=$1`, [made.id, (await cq(`select "passwordHash" from "User" where email=$1`, [CF_EMAIL]))[0].passwordHash]);
  await owner.goto(`${CF}/admin/settings`);
  const sec2 = owner.locator("form", { has: owner.getByRole("heading", { name: "Sign in with Tavoro" }) });
  await sec2.getByLabel("Only sign in with Tavoro").check();
  await sec2.getByRole("button", { name: "Save" }).click();
  await sec2.getByRole("status").waitFor({ timeout: 8000 });
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${CF}/login`);
  await anon.waitForURL((u) => u.origin === TV, { timeout: 15000 });
  ok("Tavoro-only: /login sends you to Tavoro", anon.url().startsWith(`${TV}/login`));
  await anon.fill('input[name="email"]', TV_EMAIL);
  await anon.fill('input[name="password"]', TV_PASS);
  await anon.click('button[type="submit"]');
  await anon.waitForURL((u) => u.origin === CF && !u.pathname.startsWith("/login") && !u.pathname.startsWith("/auth"), { timeout: 20000 }).catch(() => {});
  ok("signed out of both: Tavoro sign-in returns you to CourseForge", new URL(anon.url()).origin === CF, anon.url());
  await anon.context().clearCookies();
  await anon.goto(`${CF}/login?password=1`);
  await anon.fill("#email", TV_EMAIL);
  await anon.fill("#password", CF_PASS);
  await anon.getByRole("button", { name: "Sign in" }).click();
  ok("Tavoro-only: an editor's password is refused", await seen(anon.getByRole("alert").filter({ hasText: "signs in with Tavoro" })));
  await anon.fill("#email", CF_EMAIL);
  await anon.fill("#password", CF_PASS);
  await anon.getByRole("button", { name: "Sign in" }).click();
  await anon.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 10000 }).catch(() => {});
  ok("Tavoro-only: owners can still use a password", !new URL(anon.url()).pathname.startsWith("/login"));
  await owner.goto(`${CF}/admin/settings`);
  const sec3 = owner.locator("form", { has: owner.getByRole("heading", { name: "Sign in with Tavoro" }) });
  await sec3.getByLabel("Only sign in with Tavoro").uncheck();
  await sec3.getByLabel("Roles follow Tavoro").check();
  await sec3.getByRole("button", { name: "Save" }).click();
  await sec3.getByRole("status").waitFor({ timeout: 8000 });

  // 5. Member sync: unknown and suspended Tavoro members are suspended here; restored after.
  ok("sync suspends someone Tavoro doesn't list", await until(async () => (await cq(`select "disabledAt" from "User" where id=$1`, [`${tag}c2`]))[0].disabledAt));
  ok("…and keeps an active member", (await cq(`select "disabledAt" from "User" where id=$1`, [`${tag}c1`]))[0].disabledAt === null);
  ok("sync: a Tavoro member's role follows (viewer → editor)", await until(async () => (await cq(`select role from "User" where id=$1`, [`${tag}c1`]))[0].role === "EDITOR"));
  await tq(`update "Membership" set role='ADMIN' where id=$1`, [`${tag}m`]);
  ok("sync: made a Tavoro admin → owner here", await until(async () => (await cq(`select role from "User" where id=$1`, [`${tag}c1`]))[0].role === "OWNER"));
  await tq(`update "Membership" set role='MEMBER' where id=$1`, [`${tag}m`]);
  ok("sync: back to member → editor here", await until(async () => (await cq(`select role from "User" where id=$1`, [`${tag}c1`]))[0].role === "EDITOR"));
  ok("role changes are audited as from Tavoro", (await cq(`select count(*)::int n from "AuditEvent" where action='member.role-changed' and "targetId"=$1 and detail->>'via'='tavoro'`, [`${tag}c1`]))[0].n >= 3);
  await tq(`update "Membership" set "suspendedAt"=now() where id=$1`, [`${tag}m`]);
  ok("suspended in Tavoro → suspended here", await until(async () => (await cq(`select "tavoroSuspended" s from "User" where id=$1`, [`${tag}c1`]))[0].s));
  await tq(`update "Membership" set "suspendedAt"=null where id=$1`, [`${tag}m`]);
  ok("reactivated in Tavoro → restored here", await until(async () => (await cq(`select "disabledAt" d from "User" where id=$1`, [`${tag}c1`]))[0].d === null));
  ok("sync recorded both sides", !!(await tq(`select "lastSyncAt" from "ConnectedApp" where "clientId"=$1`, [decoded.client_id]))[0].lastSyncAt && !!(await cq(`select "tavoroSyncedAt" from "OrgSettings"`))[0].tavoroSyncedAt);

  // A Tavoro user outside the connected workspace is told so, and gets no account here.
  const outsider = `${tag}out@tavoro.local`;
  await tq(`insert into "User"(id,email,name,"passwordHash","updatedAt") select $1,$2,'Outsider',"passwordHash",now() from "User" where id=$3`, [`${tag}o`, outsider, tvUser]);
  const op = await (await browser.newContext()).newPage();
  await op.goto(`${CF}/auth/tavoro/start`);
  await op.waitForURL((u) => u.origin === TV && u.pathname === "/login");
  await op.fill('input[name="email"]', outsider);
  await op.fill('input[name="password"]', TV_PASS);
  await op.click('button[type="submit"]');
  ok("outsider sees “No access”", await seen(op.getByRole("heading", { name: "No access to CourseForge" }), 15000));
  ok("…and gets no CourseForge account", (await cq(`select count(*)::int n from "User" where email=$1`, [outsider]))[0].n === 0);
  await tq(`delete from "User" where id=$1`, [`${tag}o`]);

  // 6. Protocol edges, straight at Tavoro.
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authz = (extra = {}) => `${TV}/suite/authorize?${new URLSearchParams({ response_type: "code", client_id: decoded.client_id, redirect_uri: `${CF}/auth/tavoro/callback`, state: "s1", nonce: "n1", code_challenge: challenge, code_challenge_method: "S256", ...extra })}`;
  let r = await page.request.get(authz({ redirect_uri: "https://evil.example/cb" }), { maxRedirects: 0 });
  ok("unregistered redirect is shown, not followed", r.status() === 200 && !r.headers().location && (await r.text()).includes("Can’t sign you in"));
  r = await page.request.get(authz({ code_challenge_method: "plain" }), { maxRedirects: 0 });
  ok("plain PKCE refused", r.status() >= 300 && r.status() < 400 && r.headers().location.includes("error=invalid_request"));
  r = await page.request.get(authz(), { maxRedirects: 0 });
  const code = new URL(r.headers().location).searchParams.get("code");
  ok("issues a code with iss", !!code && new URL(r.headers().location).searchParams.get("iss") === TV);
  const tok = (body, auth = `${decoded.client_id}:${decoded.client_secret}`) =>
    fetch(`${TV}/api/suite/token`, { method: "POST", headers: { authorization: `Basic ${Buffer.from(auth).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
  ok("wrong secret → 401", (await tok({ grant_type: "authorization_code", code, code_verifier: verifier }, `${decoded.client_id}:nope`)).status === 401);
  ok("wrong verifier refused", (await tok({ grant_type: "authorization_code", code, code_verifier: randomBytes(32).toString("base64url") })).status === 400);
  r = await page.request.get(authz(), { maxRedirects: 0 });
  const code2 = new URL(r.headers().location).searchParams.get("code");
  const good = await tok({ grant_type: "authorization_code", code: code2, code_verifier: verifier });
  const gj = await good.json();
  const claims = JSON.parse(Buffer.from(gj.id_token.split(".")[1], "base64url").toString());
  ok("id_token claims", claims.sub === tvUser && claims.aud === decoded.client_id && claims.nonce === "n1" && claims.iss === TV && claims.workspace.id === WS && claims.exp - claims.iat === 300);
  ok("code works once", (await tok({ grant_type: "authorization_code", code: code2, code_verifier: verifier })).status === 400);
  ok("members endpoint needs the secret", (await fetch(`${TV}/api/suite/members`)).status === 401);

  // 7. Disconnect in Tavoro: CourseForge's sync reports it; sign-in fails politely.
  await page.goto(`${TV}/settings/apps`);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
  ok("disconnected in Tavoro", await until(async () => (await tq(`select count(*)::int n from "ConnectedApp" where "clientId"=$1`, [decoded.client_id]))[0].n === 0));
  ok("CourseForge notices on its next sync", await until(async () => (await cq(`select "tavoroSyncError" e from "OrgSettings"`))[0].e?.includes("didn’t accept")));
  const after = await (await browser.newContext()).newPage();
  await after.goto(`${CF}/auth/tavoro/start`);
  ok("sign-in after disconnect shows Tavoro's error page", await seen(after.getByRole("heading", { name: "Can’t sign you in" })));
  await page.reload();
  ok("Tavoro sidebar link gone", (await page.getByRole("link", { name: "CourseForge" }).count()) === 0);
} finally {
  await cq(`update "OrgSettings" set "tavoroUrl"=null,"tavoroClientId"=null,"tavoroSecret"=null,"tavoroWorkspace"=null,"tavoroOnly"=false,"tavoroSyncedAt"=null,"tavoroSyncError"=null,"tavoroRoles"=true where id='org'`);
  await cq(`delete from "Session" where "userId" in (select id from "User" where email=$1 or id like $2)`, [TV_EMAIL, `${tag}%`]);
  await cq(`delete from "AuditEvent" where "actorId" in (select id from "User" where email=$1 or id like $2) or "targetId" like $2`, [TV_EMAIL, `${tag}%`]);
  await cq(`delete from "User" where email=$1 or id like $2`, [TV_EMAIL, `${tag}%`]);
  await tq(`delete from "ConnectedApp" where url=$1`, [CF]);
  await tq(`delete from "Membership" where id=$1`, [`${tag}m`]);
  await tq(`delete from "User" where id=$1`, [syncTv]);
  await browser.close();
  await tdb.end();
  await cdb.end();
  console.log(`\n${pass} passed, ${fail} failed`);
}
