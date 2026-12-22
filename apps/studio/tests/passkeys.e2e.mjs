// Local only (as two-factor.e2e.mjs), and Chromium only: its virtual authenticator stands in for a fingerprint reader.
// Passkeys end to end: add one (turns two-factor on) → sign in with it → a passkey of someone else's, a copied one, and
// an answer sent twice are refused → a second passkey and an app beside it → changing settings with a passkey → rename,
// remove, and removing the last one turns two-factor off.
// Usage: node tests/passkeys.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { randomBytes, scryptSync } from "node:crypto";
import pg from "pg";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
if (!/^https?:\/\/localhost(:\d+)?(\/|$)/.test(base) || browserType.name() !== "chromium") {
  console.log("- passkeys e2e skipped: it needs a local studio, its database, and Chromium");
  process.exit(0);
}
const out = process.argv[2];
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
await db.connect();
let failures = 0;
const check = (ok, msg) => (console.log(`${ok ? "✓" : "✗"} ${msg}`), ok || failures++);
const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const axe = async (p, label) => {
  await p.waitForTimeout(400);
  const v = (await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  check(!v.length, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes[0].target.join(" ")}`).join("; ")})` : ""}`);
};
const run = randomBytes(4).toString("hex");
const password = `passkey-pass-${run}`;
const hash = (p) => { const s = randomBytes(16); return `scrypt$${s.toString("base64")}$${scryptSync(p, s, 64).toString("base64")}`; };
const org = (await db.query('SELECT id FROM "Organization" ORDER BY "createdAt" LIMIT 1')).rows[0].id;
const hasId = (await db.query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'Membership' AND column_name = 'id'`)).rowCount;
const person = async (n) => {
  const u = { id: `pk${n}${run}`, email: `pk-${n}-${run}@courseforge.test` };
  await db.query('INSERT INTO "User" (id, email, name, "passwordHash") VALUES ($1,$2,$3,$4)', [u.id, u.email, `Pat ${n}`, hash(password)]);
  await db.query(`INSERT INTO "Membership" (${hasId ? "id, " : ""}"orgId", "userId", role) VALUES (${hasId ? `'m${n}${run}', ` : ""}$1,$2,'EDITOR')`, [org, u.id]);
  return u;
};
const pat = await person("a"), mal = await person("b");

const browser = await browserType.launch();
/** A browser with its own passkey store. */
const device = async () => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return { page, cdp, authenticatorId, keys: async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials };
};
const signIn = async (p, u) => {
  await p.goto(`${base}/login`);
  await p.fill("#email", u.email);
  await p.fill("#password", password);
  await p.getByRole("button", { name: "Sign in" }).click();
};
const alert = (p) => p.locator('[role="alert"]:not(#__next-route-announcer__)').first();
const inside = async (p) => !!(await p.context().cookies()).find((c) => c.name === "cf_session");
const card = (p) => p.locator("section", { hasText: "Two-factor sign-in" });
const security = (p) => p.goto(`${base}/settings/account?tab=security`);
const add = async (p, name, code) => {
  await security(p);
  await p.getByRole("button", { name: "Add a passkey" }).click();
  await card(p).getByLabel("Current password").fill(password);
  if (code) await card(p).getByLabel(/recovery code/i).fill(code);
  await card(p).getByRole("button", { name: "Continue" }).click();
  await p.getByRole("heading", { name: "Name your passkey" }).waitFor();
  if (name) await card(p).getByLabel("Name", { exact: true }).fill(name);
};

try {
  const a = await device();
  await signIn(a.page, pat);
  await a.page.waitForURL(`${base}/`);
  await security(a.page);
  await axe(a.page, "settings, off");
  await shot(a.page, "passkeys-off");
  await add(a.page);
  check(/Chrome on/.test(await card(a.page).getByLabel("Name", { exact: true }).inputValue()), "the name suggests this browser");
  await axe(a.page, "naming step");
  await shot(a.page, "passkeys-name");
  await card(a.page).getByLabel("Name", { exact: true }).fill("Work laptop");
  await card(a.page).getByRole("button", { name: "Create passkey" }).click();
  await a.page.getByRole("list", { name: "Recovery codes" }).waitFor();
  const recovery = await a.page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem").allInnerTexts();
  check(recovery.length === 10, "the first passkey turns two-factor on, with recovery codes");
  await a.page.getByLabel("I've saved these codes").check();
  await a.page.getByRole("button", { name: "Done" }).click();
  await a.page.getByText("Work laptop").waitFor();
  await axe(a.page, "settings, with a passkey");
  await shot(a.page, "passkeys-on");
  const row = (await db.query('SELECT * FROM "Passkey" WHERE "userId"=$1', [pat.id])).rows[0];
  check(row.name === "Work laptop" && row.publicKey.length > 30, "the server keeps its name and public key");

  /* signing in */
  await a.page.context().clearCookies();
  await signIn(a.page, pat);
  await a.page.waitForURL("**/login/verify");
  check(!(await inside(a.page)), "the password alone doesn't sign in any more");
  await a.page.getByRole("heading", { name: "Use your passkey" }).waitFor();
  check((await a.page.getByRole("link", { name: /authenticator app/ }).count()) === 0, "it offers only what this person set up");
  await axe(a.page, "passkey page");
  await shot(a.page, "passkeys-verify");
  // Keep what the browser sends, to try it again below.
  let sent = null;
  a.page.on("request", (r) => r.method() === "POST" && /login\/verify/.test(r.url()) && (r.postData() ?? "").includes("authenticatorData") && (sent = { headers: r.headers(), body: r.postData() }));
  // Every error the page shows on the way in, however briefly.
  await a.page.evaluate(() => {
    sessionStorage.setItem("said", "");
    new MutationObserver(() => {
      const t = document.querySelector('p[role="alert"]')?.textContent;
      if (t) sessionStorage.setItem("said", t);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await a.page.getByRole("button", { name: /passkey/ }).click();
  await a.page.waitForURL(`${base}/`);
  check(await inside(a.page), "the passkey signs in");
  const said = await a.page.evaluate(() => sessionStorage.getItem("said"));
  check(!said, `and no error flashes by on the way${said ? ` (“${said}”)` : ""}`);
  check((await db.query('SELECT 1 FROM "Session" WHERE "userId"=$1 AND "mfaAt" IS NOT NULL AND "revokedAt" IS NULL', [pat.id])).rowCount >= 1, "and the session remembers it");

  /* The same answer again, in another half-finished sign-in. */
  const thief = await device();
  await signIn(thief.page, pat);
  await thief.page.waitForURL("**/login/verify");
  const half = (await thief.page.context().cookies(`${base}/login`)).find((c) => c.name === "cf_mfa").value;
  const again = await fetch(`${base}/login/verify`, { method: "POST", redirect: "manual", headers: { ...Object.fromEntries(Object.entries(sent.headers).filter(([k]) => /^(next-|content-type|accept|origin|user-agent)/.test(k))), origin: base, cookie: `cf_mfa=${half}` }, body: sent.body });
  check(!/cf_session/.test(again.headers.get("set-cookie") ?? "") && /didn't work/.test(await again.text()), "an answer sent before can't be used again");
  // No passkey for this account on that device.
  await thief.page.getByRole("button", { name: "Use your passkey" }).click();
  await alert(thief.page).waitFor({ timeout: 70_000 });
  check(!(await inside(thief.page)), "a device without the passkey gets nowhere, and says so");

  /* Someone else's passkey: Mal has one, and knows Pat's password. */
  const m = await device();
  await signIn(m.page, mal);
  await m.page.waitForURL(`${base}/`);
  await add(m.page, "Mal's");
  await card(m.page).getByRole("button", { name: "Create passkey" }).click();
  await m.page.getByRole("list", { name: "Recovery codes" }).waitFor();
  const [theirs] = await m.keys();
  await m.page.getByLabel("I've saved these codes").check();
  await m.page.getByRole("button", { name: "Done" }).click();
  await m.page.context().clearCookies();
  await signIn(m.page, pat);
  await m.page.waitForURL("**/login/verify");
  // Their browser is made to answer with their own key, whatever the page asks for.
  const mine = theirs.credentialId.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  await m.page.evaluate((id) => {
    const real = navigator.credentials.get.bind(navigator.credentials);
    const bytes = Uint8Array.from(atob(id.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    navigator.credentials.get = (o) => real({ ...o, publicKey: { ...o.publicKey, allowCredentials: [{ type: "public-key", id: bytes }] } });
  }, mine);
  await m.page.getByRole("button", { name: "Use your passkey" }).click();
  await alert(m.page).waitFor();
  check(/didn't work/.test(await alert(m.page).innerText()) && !(await inside(m.page)), "someone else's passkey is refused");

  /* A copied key: its use count is behind what the server saw. */
  await db.query('UPDATE "Passkey" SET counter = 100000 WHERE "userId"=$1', [pat.id]);
  await a.page.context().clearCookies();
  await signIn(a.page, pat);
  await a.page.waitForURL("**/login/verify");
  await a.page.getByRole("button", { name: "Use your passkey" }).click();
  await alert(a.page).waitFor();
  check(!(await inside(a.page)), "a key whose count went backwards (a copy) is refused");
  await db.query('UPDATE "Passkey" SET counter = 0 WHERE "userId"=$1', [pat.id]);
  await a.page.getByRole("button", { name: "Use your passkey" }).click();
  await a.page.waitForURL(`${base}/`);
  check(true, "and trying again on the same page works");

  /* settings: confirm with a passkey, add an app, rename, remove */
  await security(a.page);
  await a.page.getByRole("button", { name: "Set up an app" }).click();
  await card(a.page).getByLabel("Current password").fill(password);
  check((await card(a.page).getByLabel(/recovery code/i).count()) === 0, "with a passkey, no code is asked for");
  await axe(a.page, "confirming with a passkey");
  await card(a.page).getByRole("button", { name: "Continue" }).click();
  await a.page.getByRole("img", { name: /QR code/ }).waitFor();
  check(true, "a passkey confirms a change");
  await a.page.getByRole("button", { name: "Cancel" }).click();
  // A second one, on another device, confirmed there with a recovery code.
  const b = await device();
  await signIn(b.page, pat);
  await b.page.waitForURL("**/login/verify");
  await b.page.getByRole("link", { name: "Use a recovery code" }).click();
  await b.page.fill("#code", recovery[0]);
  await b.page.getByRole("button", { name: "Continue" }).click();
  await b.page.waitForURL(`${base}/`);
  await security(b.page);
  await b.page.getByRole("button", { name: "Add a passkey" }).click();
  await card(b.page).getByRole("button", { name: "Use a code instead" }).click();
  await card(b.page).getByLabel("Current password").fill(password);
  await card(b.page).getByLabel("A recovery code").fill(recovery[1]);
  await card(b.page).getByRole("button", { name: "Continue" }).click();
  await card(b.page).getByLabel("Name", { exact: true }).fill("Phone");
  await card(b.page).getByRole("button", { name: "Create passkey" }).click();
  await b.page.getByText("“Phone” was added.").waitFor();
  check((await db.query('SELECT 1 FROM "Passkey" WHERE "userId"=$1', [pat.id])).rowCount === 2, "a second passkey, on another device");
  await b.page.getByRole("button", { name: "Rename Phone" }).click();
  await b.page.getByLabel("Passkey name").fill("Old phone");
  await b.page.getByRole("button", { name: "Save" }).click();
  await b.page.getByRole("button", { name: "Remove Old phone" }).waitFor();
  check(true, "passkeys can be renamed");
  await b.page.getByRole("button", { name: "Remove Work laptop" }).click();
  await card(b.page).getByLabel("Current password").fill(password);
  await card(b.page).getByRole("button", { name: "Remove passkey" }).click();
  await b.page.getByText("“Work laptop” was removed.").waitFor();
  await a.page.context().clearCookies();
  await signIn(a.page, pat);
  await a.page.waitForURL("**/login/verify");
  await a.page.getByRole("button", { name: "Use your passkey" }).click();
  await alert(a.page).waitFor({ timeout: 70_000 });
  check(!(await inside(a.page)), "a removed passkey no longer signs in");
  await b.page.getByRole("button", { name: "Remove Old phone" }).click();
  await b.page.getByText("It's your only second step").waitFor();
  await card(b.page).getByLabel("Current password").fill(password);
  await card(b.page).getByRole("button", { name: "Remove passkey" }).click();
  await b.page.getByText("Two-factor sign-in is off.").waitFor();
  check((await db.query('SELECT 1 FROM "Passkey" WHERE "userId"=$1 UNION ALL SELECT 1 FROM "RecoveryCode" WHERE "userId"=$1', [pat.id])).rowCount === 0, "removing the last one says so, and turns two-factor off");
  await b.page.setViewportSize({ width: 320, height: 700 });
  await security(b.page);
  check(await b.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the settings fit a 320 px screen");
  const log = (await db.query('SELECT action FROM "AuditEvent" WHERE "targetId"=$1', [pat.id])).rows.map((r) => r.action);
  for (const x of ["two-factor.on", "two-factor.passkey-added", "two-factor.passkey-removed", "two-factor.off"]) check(log.includes(x), `the audit log has ${x}`);
} catch (e) {
  console.log(`✗ stopped: ${e.message.split("\n").slice(0, 4).join(" | ")}`);
  failures++;
} finally {
  await browser.close();
  await db.query('DELETE FROM "User" WHERE id = ANY($1)', [[pat.id, mal.id]]);
  await db.end();
}
console.log(failures ? `${failures} failed` : "passkeys e2e passed");
process.exit(failures ? 1 : 0);
