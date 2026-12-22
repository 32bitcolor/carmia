// Local only: reads the studio's database and needs tests/mock-notify.mjs; against a hosted STUDIO_URL it exits 0.
// "Forgot password?" end to end: login links to /forgot → an unknown address gets the same answer and no email →
// a member's address gets a one-hour, one-time link → the reset page checks the confirmation and the org's
// minimum length → the new password works, the old one doesn't, and every other browser is signed out → the
// link can't be reused → expired links, suspended members and the per-address limit send nothing.
// Needs tests/mock-notify.mjs and the studio started with SMTP_URL=smtp://127.0.0.1:4625 MAIL_FROM=…
// Usage: node tests/password-reset.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
import { randomBytes, scryptSync } from "node:crypto";
import pg from "pg";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
if (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(base)) {
  console.log("- password-reset e2e skipped (local only): it reads the database and needs the mock mail server");
  process.exit(0);
}
const MOCK = "http://127.0.0.1:4626";
const out = process.argv[2] ?? ".";
const db = new pg.Client({ connectionString: process.env.DATABASE_URL ?? "postgresql://courseforge:courseforge@localhost:5433/courseforge" });
await db.connect();
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) failures++; };
const axe = async (page, label) => {
  const v = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze()).violations;
  check(v.length === 0, `${label}: no axe violations${v.length ? ` (${v.map((x) => `${x.id}: ${x.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`).join("; ")})` : ""}`);
};
const mails = async () => (await (await fetch(`${MOCK}/__received`)).json()).mail;
const decodeQp = (raw) => raw.replace(/=\r?\n/g, "").replace(/(?:=[0-9A-F]{2})+/g, (run) => Buffer.from(run.split("=").slice(1).map((h) => parseInt(h, 16))).toString("utf8"));
const waitFor = async (fn, ms = 15_000) => { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 400)); } return null; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (pw) => { const salt = randomBytes(16); return `scrypt$${salt.toString("base64")}$${scryptSync(pw, salt, 64).toString("base64")}`; };

const stamp = Date.now().toString(36).slice(-5);
const email = `reset-${stamp}@example.test`;
const OLD = "old-password-123";
const NEW = "brand-new-password-9";
await db.query(`DELETE FROM "User" WHERE email LIKE 'reset-%@example.test'`);
const id = `reset-${stamp}`;
await db.query(`INSERT INTO "User"(id, email, name, "passwordHash", "mustChangePassword") VALUES ($1, $2, 'Robin Reset', $3, true)`, [id, email, hash(OLD)]);
// An editor in the dev account's organization.
await db.query(`INSERT INTO "Membership"("orgId", "userId", role) SELECT m."orgId", $1, 'EDITOR' FROM "Membership" m JOIN "User" u ON u.id = m."userId" WHERE u.email=$2 ORDER BY m."createdAt" LIMIT 1`, [id, process.env.STUDIO_EMAIL ?? "owner@courseforge.local"]);
await fetch(`${MOCK}/__reset`, { method: "POST" });

const browser = await browserType.launch();
const newPage = async () => { const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); await p.emulateMedia({ reducedMotion: "reduce" }); return p; };
const signIn = async (p, pw) => {
  await p.goto(base + "/login"); await p.fill("#email", email); await p.fill("#password", pw); await p.click("button:has-text('Sign in')");
  return waitFor(async () => (!p.url().includes("/login") ? "in" : (await p.locator("form [role=alert]").count()) ? "refused" : null), 15_000);
};

/* ---- a browser already signed in (it should be signed out by the reset) */
const other = await newPage();
check((await signIn(other, OLD)) === "in", "the member can sign in with the old password");

/* ---- login → forgot */
const p = await newPage();
await p.goto(base + "/login");
await p.getByRole("link", { name: "Forgot password?" }).click();
await p.waitForURL(base + "/forgot");
check(true, "the login page links to Forgot password");
await axe(p, "forgot page");
await p.screenshot({ path: `${out}/forgot.png` });

/* ---- an unknown address: same answer, no email */
await p.fill("#email", `nobody-${stamp}@example.test`);
await p.click("button:has-text('Send me a link')");
await p.waitForURL(base + "/forgot?sent=1");
check(await p.getByRole("heading", { name: "Check your email" }).isVisible(), "an unknown address gets the same 'check your email'");
await sleep(1500);
check(!(await mails()).some((m) => m.to.includes(`nobody-${stamp}@example.test`)), "…and no email is sent");

/* ---- the member's address: a link */
await p.goto(base + "/forgot");
await p.fill("#email", email.toUpperCase());
await p.click("button:has-text('Send me a link')");
await p.waitForURL(base + "/forgot?sent=1");
const mail = await waitFor(async () => (await mails()).find((m) => m.to.includes(email)));
const body = mail ? decodeQp(mail.raw) : "";
const link = body.match(/https?:\/\/[^\s"<]+\/reset\/[A-Za-z0-9_-]+/)?.[0];
check(!!link && body.includes("works once, for an hour"), "the member is emailed a one-time, one-hour link (email matched case-insensitively)");
const row = (await db.query(`SELECT "tokenHash" FROM "PasswordReset" WHERE "userId"=$1`, [id])).rows[0];
check(!!row && !row.tokenHash.includes(link.split("/reset/")[1]), "only a hash of the link's token is stored");
const resetPath = new URL(link).pathname;

/* ---- the reset page */
await p.goto(base + resetPath);
check(await p.getByText(`For ${email}`).isVisible(), "the reset page names the account");
await axe(p, "reset page");
await p.screenshot({ path: `${out}/reset.png` });
await p.fill("#password", "short"); await p.fill("#confirm", "short");
await p.locator("#confirm").evaluate((el) => el.form.noValidate = true);
await p.click("button:has-text('Save new password')");
check(!!(await waitFor(async () => (await p.locator("form [role=alert]").textContent().catch(() => ""))?.includes("at least 10"))), "a password under the org's minimum is refused");
await p.fill("#password", NEW); await p.fill("#confirm", NEW + "x");
await p.locator("#confirm").evaluate((el) => el.form.noValidate = true);
await p.click("button:has-text('Save new password')");
check(!!(await waitFor(async () => (await p.locator("form [role=alert]").textContent().catch(() => ""))?.includes("don't match"))), "a mismatched confirmation is refused");
await p.fill("#password", NEW); await p.fill("#confirm", NEW);
await p.click("button:has-text('Save new password')");
await p.waitForURL(base + "/login?reset=1");
check(await p.getByText("Your password is changed.").isVisible(), "back at sign-in with a 'password changed' note");
await axe(p, "login after reset");

/* ---- the results */
const u = (await db.query(`SELECT "mustChangePassword" FROM "User" WHERE id=$1`, [id])).rows[0];
check(u.mustChangePassword === false, "choosing a password clears 'must change password'");
await other.goto(base + "/");
check(other.url().includes("/login"), "the other signed-in browser was signed out");
const q = await newPage();
check((await signIn(q, OLD)) === "refused", "the old password no longer works");
check((await signIn(q, NEW)) === "in", "the new password works");
const audits = (await db.query(`SELECT action FROM "AuditEvent" WHERE "targetId"=$1 AND action LIKE 'auth.password-reset%'`, [id])).rows.map((r) => r.action);
check(audits.includes("auth.password-reset-requested") && audits.includes("auth.password-reset"), "both steps are in the audit log");

/* ---- the link is spent */
await p.goto(base + resetPath);
check(await p.getByRole("heading", { name: "This link has expired" }).isVisible(), "a used link can't be used again");

/* ---- expired links */
await fetch(`${MOCK}/__reset`, { method: "POST" });
await p.goto(base + "/forgot"); await p.fill("#email", email); await p.click("button:has-text('Send me a link')"); await p.waitForURL(/sent=1/);
const m2 = await waitFor(async () => (await mails()).find((m) => m.to.includes(email)));
const link2 = decodeQp(m2.raw).match(/https?:\/\/[^\s"<]+\/reset\/[A-Za-z0-9_-]+/)?.[0];
await db.query(`UPDATE "PasswordReset" SET "expiresAt" = now() - interval '1 minute' WHERE "userId"=$1 AND "usedAt" IS NULL`, [id]);
await p.goto(base + new URL(link2).pathname);
check(await p.getByRole("heading", { name: "This link has expired" }).isVisible(), "an expired link shows 'expired' with a way to get a new one");

/* ---- the per-address limit (3 an hour): two used above, a third goes out, the fourth doesn't */
await fetch(`${MOCK}/__reset`, { method: "POST" });
for (let i = 0; i < 2; i++) { await p.goto(base + "/forgot"); await p.fill("#email", email); await p.click("button:has-text('Send me a link')"); await p.waitForURL(/sent=1/); }
await sleep(1500);
check((await mails()).filter((m) => m.to.includes(email)).length === 1, "a fourth link in an hour isn't sent (and the page doesn't say so)");

/* ---- suspended members */
await db.query(`DELETE FROM "PasswordReset" WHERE "userId"=$1`, [id]);
await db.query(`UPDATE "User" SET "disabledAt" = now() WHERE id=$1`, [id]);
await fetch(`${MOCK}/__reset`, { method: "POST" });
await p.goto(base + "/forgot"); await p.fill("#email", email); await p.click("button:has-text('Send me a link')"); await p.waitForURL(/sent=1/);
await sleep(1500);
check(!(await mails()).some((m) => m.to.includes(email)), "a suspended member gets no link");

await db.query(`DELETE FROM "User" WHERE id=$1`, [id]);
await browser.close();
await db.end();
console.log(failures ? `\n${failures} failure(s)` : "\nall passed");
process.exit(failures ? 1 : 0);
