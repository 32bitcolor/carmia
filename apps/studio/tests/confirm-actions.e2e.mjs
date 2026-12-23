// Buttons that stop something working ask first, say what will stop, and do nothing on Cancel: an LMS connection
// (which can be reconnected), the SCIM token, AI tokens and gateways, other browsers, and an app connection.
// Seeds its own rows, so it needs the database (DATABASE_URL) and an owner. Usage: node tests/confirm-actions.e2e.mjs
import AxeBuilder from "@axe-core/playwright";
import pg from "pg";
import { browserType, cutOff } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
if (!process.env.DATABASE_URL || !/localhost|127\.0\.0\.1/.test(base)) { console.log("- skipped: local only (it seeds the database)"); process.exit(0); }
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const one = async (sql, args = []) => (await db.query(sql, args)).rows[0];
const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1360, height: 950 } })).newPage();
const errors = [];
page.on("pageerror", (e) => cutOff(e) || errors.push(e.message));
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");

const s = Date.now().toString(36);
const me = await one(`SELECT u.id, m."orgId" FROM "User" u JOIN "Membership" m ON m."userId" = u.id WHERE u.email = $1`, [process.env.STUDIO_EMAIL ?? "owner@courseforge.local"]);
const ids = { lti: `ca-lti-${s}`, gw: `ca-gw-${s}`, tok: `ca-tok-${s}`, via: `ca-via-${s}`, conn: `ca-conn-${s}`, ses: `ca-ses-${s}` };
const scimBefore = await one(`SELECT "scimTokenHash", "scimTokenPrefix", "scimTokenCreatedAt" FROM "OrgSettings" WHERE "orgId" = $1`, [me.orgId]).catch(() => null);
const row = (table, id) => one(`SELECT * FROM "${table}" WHERE id = $1`, [id]);
const dialog = page.getByRole("dialog");
/** Open the question, check what it says, cancel (nothing happens), then open it again and go ahead. */
async function asks(what, open, confirm, says, unchanged) {
  await open.click();
  await dialog.waitFor();
  const text = (await dialog.innerText()).replace(/\s+/g, " ");
  check(says.every((x) => x.test(text)), `${what}: asks first, and says what happens: "${text.slice(0, 260)}"`);
  // Read colors once the dialog has finished fading in.
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[role="dialog"]').parentElement).opacity === "1");
  const ax = await new AxeBuilder({ page }).include('[role="dialog"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  check(!ax.violations.length, `${what}: axe ${ax.violations.map((v) => `${v.id}: ${v.nodes[0]?.failureSummary}`).join(", ")}`);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await dialog.waitFor({ state: "detached" });
  check(await unchanged(), `${what}: Cancel changes nothing`);
  await open.click();
  await dialog.getByRole("button", { name: confirm, exact: true }).click();
  await dialog.waitFor({ state: "detached" });
}
const login = (cid) => fetch(`${base}/api/lti/login?${new URLSearchParams({ iss: `https://lms-${s}.example.com`, client_id: cid, login_hint: "x" })}`, { redirect: "manual" });

try {
  /* ---- LMS connection */
  await db.query(`INSERT INTO "LtiPlatform" (id, "orgId", name, issuer, "clientId", "authLoginUrl", "authTokenUrl", "jwksUrl") VALUES ($1,$2,$3,$4,$5,$6,$6,$6)`, [ids.lti, me.orgId, `Fernwood ${s}`, `https://lms-${s}.example.com`, `c-${s}`, `https://lms-${s}.example.com/auth`]);
  check((await login(`c-${s}`)).status === 302, "a connected LMS can launch");
  await page.goto(base + "/admin/lti");
  await asks("Disconnect an LMS", page.getByRole("button", { name: `Disconnect Fernwood ${s}` }), "Disconnect", [/stop opening/, /gradebook/, /Nothing is deleted/], async () => !(await row("LtiPlatform", ids.lti)).disconnectedAt);
  const reconnect = page.getByRole("button", { name: `Reconnect Fernwood ${s}` });
  await reconnect.waitFor();
  const refused = await login(`c-${s}`);
  check(refused.status === 400 && /isn(&#39;|&#x27;|'|’)t connected/.test(await refused.text()), "a disconnected LMS can't launch, and is told why");
  await reconnect.click();
  await page.getByRole("button", { name: `Disconnect Fernwood ${s}` }).waitFor();
  check((await login(`c-${s}`)).status === 302 && !!(await row("LtiPlatform", ids.lti)), "reconnected, the same connection launches again (so its learners keep their place)");

  /* ---- SCIM token */
  await page.goto(base + "/admin/sso");
  const hash = async () => (await one(`SELECT "scimTokenHash" h FROM "OrgSettings" WHERE "scimTokenHash" IS NOT NULL LIMIT 1`))?.h;
  if (!(await hash())) { await page.getByRole("button", { name: "Make a SCIM token" }).click(); await page.getByText("SCIM token (shown once").waitFor(); }
  const h1 = await hash();
  await asks("Replace the SCIM token", page.getByRole("button", { name: "Replace the token" }), "Replace the token", [/stops working at once/], async () => (await hash()) === h1);
  await page.getByText("the old one stopped working").waitFor();
  const h2 = await hash();
  check(!!h2 && h2 !== h1, "replacing makes a new token, and shows it");
  await asks("Revoke the SCIM token", page.getByRole("button", { name: "Revoke the token" }), "Revoke the token", [/won't be suspended here/, /keep their accounts/], async () => (await hash()) === h2);
  await page.getByRole("button", { name: "Make a SCIM token" }).waitFor();
  check(!(await hash()), "revoking removes it");

  /* ---- AI tokens and gateways */
  await db.query(`INSERT INTO "OAuthClient" (id, name, "redirectUris", "secretHash", "orgId") VALUES ($1,$2,$3,'x',$4)`, [ids.gw, `Gateway ${s}`, ["https://gw.example.com/cb"], me.orgId]);
  // An hour-long token that ran out, and the refresh token that renews it: still a connected person.
  await db.query(`INSERT INTO "ApiToken" (id, "orgId", name, "tokenHash", prefix, kind, "userId", "clientId") VALUES ($1,$2,$3,$1,'cf_x','REFRESH',$4,$5)`, [ids.via, me.orgId, `Gateway ${s}`, me.id, ids.gw]);
  await db.query(`INSERT INTO "ApiToken" (id, "orgId", name, "tokenHash", prefix, kind, "userId") VALUES ($1,$2,$3,$1,'cf_y','PERSONAL',$4)`, [ids.tok, me.orgId, `Laptop ${s}`, me.id]);
  await page.goto(base + "/admin/ai");
  await asks("Remove a gateway", page.getByRole("button", { name: `Remove Gateway ${s}` }), "Remove gateway", [/One person who connects/, /can't be undone/], async () => !!(await row("OAuthClient", ids.gw)));
  await page.getByRole("button", { name: `Remove Gateway ${s}` }).waitFor({ state: "detached" });
  check(!(await row("OAuthClient", ids.gw)) && !(await row("ApiToken", ids.via)), "removing it disconnects them");
  await page.goto(base + "/settings/connections");
  await asks("Revoke a token", page.getByRole("button", { name: `Revoke Laptop ${s}` }), "Revoke", [/Anything using this token stops working/, /make a new token/], async () => !!(await row("ApiToken", ids.tok)));
  await page.getByRole("button", { name: `Revoke Laptop ${s}` }).waitFor({ state: "detached" });
  check(!(await row("ApiToken", ids.tok)), "revoking deletes it");

  /* ---- other browsers */
  await db.query(`INSERT INTO "Session" (id, "userId", "userAgent", "expiresAt") VALUES ($1,$2,'Mozilla/5.0 (X11; CrOS x86_64) Chrome/140.0 Safari/537.36', now() + interval '1 day')`, [ids.ses, me.id]);
  await page.goto(base + "/settings/account?tab=security");
  const out = page.getByRole("button", { name: /^Sign out .+/ }).filter({ hasNotText: "everywhere" });
  await asks("Sign out a browser", out.first(), "Sign it out", [/has to sign in again/], async () => !(await row("Session", ids.ses)).revokedAt);
  await db.query(`UPDATE "Session" SET "revokedAt" = NULL WHERE id = $1`, [ids.ses]);
  await page.reload();
  await asks("Sign out everywhere else", page.getByRole("button", { name: "Sign out everywhere else" }), "Sign out the others", [/This one stays signed in/], async () => !(await row("Session", ids.ses)).revokedAt);
  await page.getByRole("button", { name: "Sign out everywhere else" }).waitFor({ state: "detached" });
  check(!!(await row("Session", ids.ses)).revokedAt, "the other browser is signed out");

  /* ---- app connection (its page is there only when server recapture is on) */
  await db.query(`INSERT INTO "AppConnection" (id, "orgId", name, "startUrl", "createdById", "updatedAt") VALUES ($1,$2,$3,'https://app.example.com',$4, now())`, [ids.conn, me.orgId, `Console ${s}`, me.id]);
  const r = await page.goto(`${base}/captures/connections/${ids.conn}`);
  if (r.status() === 404) console.log("- app connection skipped: server recapture is off here");
  else {
    await asks("Delete an app connection", page.getByRole("button", { name: "Delete connection and its session" }), "Delete connection", [/signed out of Console/, /can't be undone/], async () => !!(await row("AppConnection", ids.conn)));
    await page.waitForURL(/\/captures\/connections$/);
    check(!(await row("AppConnection", ids.conn)), "deleting it goes back to the list");
  }
  check(!errors.length, `no page errors ${errors[0] ?? ""}`);
} finally {
  for (const [t, id] of [["LtiPlatform", ids.lti], ["ApiToken", ids.via], ["ApiToken", ids.tok], ["OAuthClient", ids.gw], ["Session", ids.ses], ["AppConnection", ids.conn]]) await db.query(`DELETE FROM "${t}" WHERE id = $1`, [id]);
  if (scimBefore?.scimTokenHash) await db.query(`UPDATE "OrgSettings" SET "scimTokenHash"=$1, "scimTokenPrefix"=$2, "scimTokenCreatedAt"=$3 WHERE "orgId"=$4`, [scimBefore.scimTokenHash, scimBefore.scimTokenPrefix, scimBefore.scimTokenCreatedAt, me.orgId]);
  await db.end();
  await b.close();
}
