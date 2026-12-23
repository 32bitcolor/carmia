// Local only: makes its own member in the studio's database and needs tests/mock-notify.mjs; against a hosted STUDIO_URL it exits 0.
// Two-factor sign-in end to end: set up an app (password first, wrong and right codes) → recovery codes → sign in with
// a code → what a half-finished sign-in can reach (nothing) → codes work once, also when sent twice at once → limits →
// recovery codes → changing the app, new recovery codes, turning it off → password resets keep it on.
// Usage: node tests/two-factor.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { createHmac, randomBytes, scryptSync } from "node:crypto";
import pg from "pg";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base)) {
  console.log("- two-factor e2e skipped (local only): it writes to the database and needs the mock mail server");
  process.exit(0);
}
const out = process.argv[2];
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
await db.connect();
let failures = 0;
const check = (ok, msg) => (console.log(`${ok ? "✓" : "✗"} ${msg}`), ok || failures++);
const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const axe = async (p, label) => {
  await p.waitForTimeout(400); // a button that was busy a moment ago is still fading back in
  const v = (await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  check(!v.length, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes[0].target.join(" ")}`).join("; ")})` : ""}`);
};
const mails = async (to) => (await (await fetch("http://127.0.0.1:4626/__received")).json()).mail.filter((m) => JSON.stringify(m).includes(to));

/** An authenticator app. */
const code = (secret, ahead = 0) => {
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret].map((c) => A.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const n = Buffer.alloc(8);
  n.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + ahead));
  const h = createHmac("sha1", key).update(n).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
};
const wrong = (secret) => { for (let i = 0; ; i++) { const c = String(i).padStart(6, "0"); if (![-2, -1, 0, 1, 2].some((d) => code(secret, d) === c)) return c; } };
/** Tests go faster than the clock: forget the last step used, as if 30 seconds had passed. */
const later = () => db.query('UPDATE "TotpFactor" SET "lastStep" = 0 WHERE "userId" = $1', [id]);

const run = randomBytes(4).toString("hex");
const id = `mfa${run}`;
const email = `mfa-${run}@courseforge.test`;
let password = `first-pass-${run}`;
const hash = (p) => { const s = randomBytes(16); return `scrypt$${s.toString("base64")}$${scryptSync(p, s, 64).toString("base64")}`; };
await db.query('INSERT INTO "User" (id, email, name, "passwordHash") VALUES ($1,$2,$3,$4)', [id, email, "Mia Factor", hash(password)]);
const org = (await db.query('SELECT id FROM "Organization" ORDER BY "createdAt" LIMIT 1')).rows[0].id;
const cols = (await db.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'Membership'`)).rows.map((r) => r.column_name);
await db.query(`INSERT INTO "Membership" (${cols.includes("id") ? "id, " : ""}"orgId", "userId", role) VALUES (${cols.includes("id") ? "'m" + run + "', " : ""}$1,$2,'EDITOR')`, [org, id]);

const browser = await browserType.launch();
const open = async (opts = {}) => (await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts })).newPage();
const signIn = async (p, next = "") => {
  await p.goto(`${base}/login${next && `?next=${encodeURIComponent(next)}`}`);
  await p.fill("#email", email);
  await p.fill("#password", password);
  await p.getByRole("button", { name: "Sign in" }).click();
};
const enter = async (p, c) => (await p.fill("#code", c), await p.getByRole("button", { name: "Continue" }).click());
const alert = (p) => p.locator('[role="alert"]:not(#__next-route-announcer__)').first();
const security = (p) => p.goto(`${base}/settings/account?tab=security`);
const cookie = async (p, name) => (await p.context().cookies([base, `${base}/login`])).find((c) => c.name === name);

try {
  /* ------------------------------------------------------------- setting up */
  const page = await open();
  const other = await open();
  await signIn(page);
  await page.waitForURL(`${base}/`);
  await signIn(other);
  await other.waitForURL(`${base}/`);
  check(true, "without two-factor, the password alone signs in, as before");
  await security(page);
  await axe(page, "sign-in settings, off");
  await page.getByRole("button", { name: "Set up an app" }).click();
  await page.getByLabel("Current password").last().fill("not my password");
  await page.getByRole("button", { name: "Continue" }).click();
  check(/password is incorrect/.test(await alert(page).innerText()), "setting up needs the right password");
  await page.locator("section", { hasText: "Two-factor sign-in" }).getByLabel("Current password").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("img", { name: /QR code/ }).waitFor();
  check(await page.evaluate(() => document.activeElement?.textContent === "Add Carmia to your authenticator app"), "the keyboard follows to the next step");
  let secret = (await page.locator("code").first().innerText()).replace(/\s/g, "");
  check(/^[A-Z2-7]{32}$/.test(secret), "the key is shown as text too");
  await axe(page, "QR code step");
  await shot(page, "scan");
  check((await db.query('SELECT 1 FROM "TotpFactor" WHERE "userId"=$1 AND "confirmedAt" IS NOT NULL', [id])).rowCount === 0, "nothing is on until a code confirms the app");
  await page.getByLabel("6-digit code from the app").fill(wrong(secret));
  await page.getByRole("button", { name: "Turn on two-factor" }).click();
  check(/isn't right/.test(await alert(page).innerText()), "a wrong code doesn't turn it on");
  const c0 = code(secret);
  await page.getByLabel("6-digit code from the app").fill(`${c0.slice(0, 3)} ${c0.slice(3)}`);
  await page.getByRole("button", { name: "Turn on two-factor" }).click();
  await page.getByRole("list", { name: "Recovery codes" }).waitFor();
  let recovery = await page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem").allInnerTexts();
  check(recovery.length === 10 && new Set(recovery).size === 10, "ten recovery codes");
  check(await page.getByRole("button", { name: "Done" }).isDisabled(), "Done waits for “I've saved these codes”");
  await axe(page, "recovery codes step");
  await shot(page, "codes");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download" }).click()]);
  check(dl.suggestedFilename() === "carmia-recovery-codes.txt", "codes download as a text file");
  await page.getByLabel("I've saved these codes").check();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByText("10 left").waitFor();
  await axe(page, "sign-in settings, on");
  await shot(page, "on");
  const stored = (await db.query('SELECT encode(secret, \'escape\') s FROM "TotpFactor" WHERE "userId"=$1', [id])).rows[0].s;
  const hashes = (await db.query('SELECT "codeHash" h FROM "RecoveryCode" WHERE "userId"=$1', [id])).rows.map((r) => r.h);
  check(!stored.includes(secret) && !hashes.some((h) => recovery.includes(h)), "the database holds neither the key nor the codes in the clear");
  await other.goto(`${base}/`);
  check(other.url().includes("/login"), "turning it on signs out the other browsers");
  await page.goto(`${base}/`);
  check(page.url() === `${base}/`, "but not this one");
  check((await mails(email)).some((m) => /Two-factor sign-in is on/.test(JSON.stringify(m))), "and it's emailed");

  /* ------------------------------------------------------------- signing in */
  const p = await open();
  await signIn(p, "/settings/account");
  await p.waitForURL("**/login/verify");
  check(!(await cookie(p, "cf_session")), "after the password there's no session yet");
  const half = await cookie(p, "cf_mfa");
  check(half?.httpOnly && half.path === "/login", "only a sign-in cookie, for /login alone");
  // An AI app asking to connect, with everything it needs but a signed-in person.
  const app = await (await fetch(`${base}/oauth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "e2e", redirect_uris: ["http://localhost:9/cb"] }) })).json();
  const authorize = `/oauth/authorize?response_type=code&client_id=${app.client_id}&redirect_uri=${encodeURIComponent("http://localhost:9/cb")}&code_challenge=${"a".repeat(43)}&code_challenge_method=S256`;
  for (const path of ["/", "/settings/account", "/api/account/export", "/api/assets", authorize]) {
    const r = await p.context().request.get(base + path, { maxRedirects: 0 });
    check([302, 303, 307, 308, 400, 401, 405].includes(r.status()) && !(await r.text()).includes(email), `half signed in, ${path.split("?")[0]} answers ${r.status()}`);
  }
  await axe(p, "code page");
  await shot(p, "verify");
  check((await p.locator("#code").getAttribute("autocomplete")) === "one-time-code", "phones can fill the code in");
  await enter(p, "12ab");
  check(/6-digit code/.test(await alert(p).innerText()), "something that isn't a code is explained, and isn't a try");
  await enter(p, wrong(secret));
  await p.waitForFunction(() => /isn't right/.test(document.querySelector('p[role="alert"]')?.textContent ?? ""));
  check(true, "a wrong code is refused");
  await later();
  const good = code(secret);
  await enter(p, good);
  await p.waitForURL("**/settings/account");
  check(!!(await cookie(p, "cf_session")), "the right code signs in, and goes where they were headed");
  check((await db.query('SELECT 1 FROM "Session" WHERE "userId"=$1 AND "mfaAt" IS NOT NULL AND "revokedAt" IS NULL', [id])).rowCount === 2, "sessions remember that they passed it");

  const again = await open();
  await signIn(again);
  await again.waitForURL("**/login/verify");
  await enter(again, good);
  await alert(again).waitFor();
  check(!(await cookie(again, "cf_session")), "the same code doesn't work a second time");

  // The same right code from two browsers at the same moment.
  await later();
  const [a, b] = [await open(), await open()];
  for (const x of [a, b]) (await signIn(x), await x.waitForURL("**/login/verify"));
  const now = code(secret);
  await Promise.all([a, b].map((x) => x.fill("#code", now)));
  await Promise.all([a, b].map((x) => x.getByRole("button", { name: "Continue" }).click()));
  await Promise.all([a, b].map((x) => Promise.race([x.waitForURL(`${base}/`), alert(x).waitFor()])));
  check([await cookie(a, "cf_session"), await cookie(b, "cf_session")].filter(Boolean).length === 1, "one code sent twice at once lets in one browser");

  /* ----------------------------------------------------------------- limits */
  await db.query('DELETE FROM "CodeAttempt" WHERE "userId"=$1', [id]);
  const g = await open();
  await signIn(g);
  await g.waitForURL("**/login/verify");
  const before = (await mails(email)).length;
  for (let i = 0; i < 5; i++) {
    await enter(g, wrong(secret));
    if (i < 4) await g.waitForFunction((n) => !document.querySelector("form button")?.disabled && document.querySelector('p[role="alert"]') && n >= 0, i);
    await g.waitForTimeout(250);
  }
  await g.waitForURL("**/login?expired=1");
  check(true, "five wrong codes: back to the password");
  await g.waitForTimeout(500);
  check((await mails(email)).length > before, "and the person is told someone knows their password");
  for (let round = 0; round < 1; round++) {
    await signIn(g);
    await g.waitForURL("**/login/verify");
    for (let i = 0; i < 4; i++) (await enter(g, wrong(secret)), await g.waitForTimeout(400));
  }
  await db.query('INSERT INTO "CodeAttempt" (id, "userId") SELECT $1 || n, $2 FROM generate_series(1, 5) n', [`x${run}`, id]);
  await signIn(g);
  await g.waitForURL("**/login/verify");
  await later();
  const tries = async () => (await db.query('SELECT 1 FROM "CodeAttempt" WHERE "userId"=$1', [id])).rowCount;
  const had = await tries();
  await enter(g, code(secret));
  await alert(g).waitFor();
  check(/Wait 15 minutes/.test(await alert(g).innerText()) && !(await cookie(g, "cf_session")), "after ten wrong codes even a right one waits, over all sign-ins");
  check((await tries()) === had, "tries made while waiting don't make the wait longer");
  await g.getByRole("link", { name: "Use a recovery code" }).click();
  await g.getByRole("heading", { name: "Enter a recovery code" }).waitFor();
  await axe(g, "recovery code page");
  await enter(g, recovery[0].toUpperCase().replace(/-/g, " "));
  await g.waitForURL(`${base}/`);
  check(true, "but a recovery code still gets the real person in, however it's typed");
  await db.query('DELETE FROM "CodeAttempt" WHERE "userId"=$1', [id]);
  await signIn(again);
  await again.waitForURL("**/login/verify");
  await again.getByRole("link", { name: "Use a recovery code" }).click();
  await again.getByRole("heading", { name: "Enter a recovery code" }).waitFor();
  await enter(again, recovery[0]);
  await alert(again).waitFor();
  check(/already used/.test(await alert(again).innerText()), "each recovery code works once");

  // Someone who knows the password can't flood the person's mailbox with warnings.
  const mailed = (await mails(email)).filter((m) => /finish signing in as you/.test(JSON.stringify(m))).length;
  const f = await open();
  await signIn(f);
  await f.waitForURL("**/login/verify");
  await f.goto(`${base}/login/verify?with=recovery`);
  for (let i = 0; i < 5; i++) {
    // Each try answered before the next: one sent while the button is busy isn't a try.
    const answered = f.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/login/verify"));
    await enter(f, "aaaa-aaaa-aaaa-aaaa");
    await answered;
    if (i < 4) await f.waitForFunction(() => !document.querySelector("form button")?.disabled && document.querySelector('p[role="alert"]'));
  }
  await f.waitForURL("**/login?expired=1");
  await f.waitForTimeout(500);
  check(mailed === 1 && (await mails(email)).filter((m) => /finish signing in as you/.test(JSON.stringify(m))).length === 1, "at most one warning email an hour");

  // A password change stops a sign-in that began with the old password.
  await signIn(again);
  await again.waitForURL("**/login/verify");
  await security(page);
  const next = `second-pass-${run}`;
  await page.locator("#current").fill(password);
  await page.locator("#next").fill(next);
  await page.getByRole("button", { name: "Change password" }).click();
  await page.getByText("Password changed").waitFor();
  password = next;
  await later();
  await enter(again, code(secret));
  await again.waitForURL("**/login?expired=1");
  check(!(await cookie(again, "cf_session")), "changing the password ends sign-ins that were waiting for a code");

  /* --------------------------------------------------------------- managing */
  const card = page.locator("section", { hasText: "Two-factor sign-in" });
  await security(page);
  await page.getByRole("button", { name: "Make new codes" }).click();
  await card.getByLabel("Current password").fill(password);
  await card.getByLabel(/Two-factor code/).fill(wrong(secret));
  await card.getByRole("button", { name: "Make new codes" }).click();
  await alert(card).waitFor();
  check(true, "managing it needs a code as well as the password");
  await later();
  await card.getByLabel(/Two-factor code/).fill(code(secret));
  await card.getByRole("button", { name: "Make new codes" }).click();
  await page.getByRole("list", { name: "Recovery codes" }).waitFor();
  const old = recovery;
  recovery = await page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem").allInnerTexts();
  check(!recovery.some((c) => old.includes(c)) && (await db.query('SELECT 1 FROM "RecoveryCode" WHERE "userId"=$1', [id])).rowCount === 10, "new recovery codes replace the old ones");
  await page.getByLabel("I've saved these codes").check();
  await page.getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "Change app" }).click();
  await card.getByLabel("Current password").fill(password);
  await card.getByLabel(/Two-factor code/).fill(recovery[1]);
  await card.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("img", { name: /QR code/ }).waitFor();
  const oldSecret = secret;
  secret = (await page.locator("code").first().innerText()).replace(/\s/g, "");
  const mid = await open();
  await later();
  await signIn(mid);
  await mid.waitForURL("**/login/verify");
  await enter(mid, code(oldSecret));
  await mid.waitForURL(`${base}/`);
  check(true, "the old app works until the new one is confirmed");
  await page.getByLabel("6-digit code from the app").fill(code(secret));
  await page.getByRole("button", { name: "Use this app" }).click();
  await page.getByText("Your new authenticator app is set up").waitFor();
  await later();
  await signIn(again);
  await again.waitForURL("**/login/verify");
  await enter(again, code(oldSecret));
  await alert(again).waitFor();
  check(!(await cookie(again, "cf_session")), "then it doesn't");

  // A phone: nothing is wider than the screen.
  const phone = await open({ viewport: { width: 320, height: 640 } });
  await signIn(phone);
  await phone.waitForURL("**/login/verify");
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the code page fits a 320 px screen");
  await later();
  await enter(phone, code(secret));
  await phone.waitForURL(`${base}/`);
  await security(phone);
  check(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "so do the settings");

  await page.getByRole("button", { name: "Turn off two-factor" }).click();
  await card.getByLabel("Current password").fill(password);
  await card.getByLabel(/Two-factor code/).fill(recovery[2]);
  await shot(page, "off");
  await card.getByRole("button", { name: "Turn off two-factor" }).click();
  await page.getByText("Two-factor sign-in is off.").waitFor();
  check((await db.query('SELECT 1 FROM "TotpFactor" WHERE "userId"=$1 UNION ALL SELECT 1 FROM "RecoveryCode" WHERE "userId"=$1', [id])).rowCount === 0, "turning it off deletes the key and the codes");
  const last = await open();
  await signIn(last);
  await last.waitForURL(`${base}/`);
  check(true, "and the password alone works again");

  const log = (await db.query('SELECT action FROM "AuditEvent" WHERE "targetId"=$1', [id])).rows.map((r) => r.action);
  for (const x of ["two-factor.on", "two-factor.off", "two-factor.app-replaced", "two-factor.recovery-codes", "auth.second-step-failed", "auth.second-step-locked"]) check(log.includes(x), `the audit log has ${x}`);
} catch (e) {
  console.log(`✗ stopped: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
  failures++;
} finally {
  await browser.close();
  await db.query('DELETE FROM "User" WHERE id=$1', [id]);
  await db.end();
}
console.log(failures ? `${failures} failed` : "two-factor e2e passed");
process.exit(failures ? 1 : 0);
