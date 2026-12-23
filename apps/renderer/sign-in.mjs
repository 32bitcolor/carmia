// Signing in to a web app and telling whether it's signed in, shared by the live view (live.mjs) and server
// recapture (recapture.mjs): one-time codes, sign-in forms, and which hosts an app may use.
//
// Safety: nothing reaches a private network address unless CAPTURE_ALLOW_PRIVATE=1 (development and tests).
import { createHash, createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPrivate } from "./private-ip.mjs";

const ALLOW_PRIVATE = process.env.CAPTURE_ALLOW_PRIVATE === "1";
const STEP_TIMEOUT = 15_000;

const publicHost = new Map();
export async function isPublic(host) {
  if (ALLOW_PRIVATE) return true;
  if (publicHost.has(host)) return publicHost.get(host);
  let ok;
  if (isIP(host)) ok = !isPrivate(host);
  else {
    const addrs = await lookup(host, { all: true }).catch(() => []);
    ok = addrs.length > 0 && !addrs.some((a) => isPrivate(a.address));
  }
  if (publicHost.size > 2000) publicHost.clear();
  publicHost.set(host, ok);
  return ok;
}
/** "console.example.com" or "*.example.com" (any subdomain, and the domain itself). */
export const hostMatches = (host, patterns) =>
  patterns.some((p) => {
    const pat = String(p).toLowerCase().trim();
    if (pat.startsWith("*.")) return host === pat.slice(2) || host.endsWith(pat.slice(1));
    return host === pat;
  });

/**
 * An app connection's sites as host patterns: the start page's own host always, and a bare domain also
 * covers its subdomains (people write "example.com" meaning console.example.com too). "*.x" stays as is.
 */
export function appHosts(startUrl, allowed) {
  const out = new Set();
  try {
    out.add(new URL(startUrl).hostname.toLowerCase());
  } catch {}
  for (const raw of allowed ?? []) {
    const h = String(raw).trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "");
    if (!h) continue;
    out.add(h);
    if (!h.startsWith("*.")) out.add(`*.${h}`);
  }
  return [...out];
}

/** RFC 6238 time-based one-time code (SHA-1, 30 s, 6 digits) from a base32 secret. */
export function totp(secret, now = Date.now()) {
  const clean = String(secret).replace(/[\s=-]/g, "").toUpperCase();
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of clean) {
    const v = alphabet.indexOf(c);
    if (v < 0) throw new Error("The authenticator secret isn't valid base32.");
    bits += v.toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  const code = ((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString();
  return code.padStart(6, "0");
}

const USER = 'input[type=email]:visible, input[autocomplete=username]:visible, input[name*=email i]:visible, input[name*=user i]:visible, input[id*=email i]:visible, input[id*=user i]:visible';
const PASS = "input[type=password]:visible";
const OTP = 'input[autocomplete=one-time-code]:visible, input[name*=otp i]:visible, input[name*=totp i]:visible, input[id*=otp i]:visible, input[name*=code i][inputmode=numeric]:visible';

export async function settle(page) {
  await page.waitForLoadState("domcontentloaded", { timeout: STEP_TIMEOUT }).catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(() => {});
}

// One-time codes split into a box per digit.
const DIGITS = 'input[maxlength="1"]:visible';

/** Submit a sign-in step: click the form's enabled submit button (single-page apps often enable it a moment after typing), else press Enter. */
async function submitStep(page, field) {
  const form = field.locator("xpath=ancestor::form[1]");
  const scope = (await form.count()) ? form : page;
  // Only buttons that say they sign in (never a generic submit, which on an app's form could be Save).
  const button = scope.locator(':is(button, input[type=submit], [role=button]):visible:text-matches("^\\s*(continue|next|sign in|log in|login|verify|submit|sign on|authenticate)\\s*$", "i")').first();
  if (await button.count()) {
    await button.waitFor({ state: "visible", timeout: 2000 }).catch(() => {});
    for (let i = 0; i < 20 && (await button.isDisabled().catch(() => false)); i++) await page.waitForTimeout(150);
    if (!(await button.isDisabled().catch(() => true))) return button.click({ timeout: 5000 }).catch(() => field.press("Enter"));
  }
  return field.press("Enter");
}

/** After submitting: wait for the next screen (new address, or a password, code or other field appearing). */
async function nextScreen(page, before) {
  await page
    .waitForFunction(
      (b) => location.href !== b.url || [...document.querySelectorAll("input:not([type=hidden])")].filter((i) => i.getClientRects().length).map((i) => i.type + i.name).join() !== b.fields,
      before,
      { timeout: 12_000, polling: 250 },
    )
    .catch(() => {});
  await settle(page);
}
const screenState = (page) => page.evaluate(() => ({ url: location.href, fields: [...document.querySelectorAll("input:not([type=hidden])")].filter((i) => i.getClientRects().length).map((i) => i.type + i.name).join() }));

/** A sign-in screen right now: a password or code field, or an email/username field on a sign-in address. */
export async function onSignInScreen(page) {
  const here = new URL(page.url());
  // "/sso" and "/auth" are also ordinary admin pages (an app's single sign-on settings): with the app around them,
  // they aren't a sign-in screen.
  const loginUrl = isLoginUrl(here) && !(!HARD_LOGIN_URL.test(here.pathname + here.hash) && (await appAround(page)));
  const signInPage = loginUrl || (await barePage(page));
  if (!signInPage) return false;
  if ((await page.locator(PASS).count()) || (await page.locator(OTP).count()) || (await page.locator(DIGITS).count()) >= 4) return true;
  return (await page.locator(USER).count()) > 0 && loginUrl;
}

/**
 * Signed in to the app or not, once the page has made up its mind: "in" or "out". A sign-in address whose form
 * hasn't drawn yet, a blank page or a redirect in progress is neither, so this waits; undecided at the end is "out"
 * (never call a page signed in without seeing the app).
 */
export async function signInState(page, hosts, timeoutMs = 15_000) {
  const end = Date.now() + timeoutMs;
  let last = null;
  let since = 0;
  for (;;) {
    const now = await verdict(page, hosts).catch(() => null); // navigating
    if (now !== last) (last = now), (since = Date.now());
    if (last && Date.now() - since >= 900) return last;
    if (Date.now() > end) return "out";
    await page.waitForTimeout(250);
  }
}
async function verdict(page, hosts) {
  const here = new URL(page.url());
  if (!hostMatches(here.hostname, hosts)) return null;
  if (await onSignInScreen(page)) return "out";
  if (HARD_LOGIN_URL.test(here.pathname + here.hash)) return null;
  if (isLoginUrl(here) && !(await appAround(page))) return null;
  // Something to see: text or controls (an app still loading shows neither).
  const drawn = await page.evaluate(() => (document.body?.innerText ?? "").trim().length > 15 || document.querySelectorAll("button, a[href], input").length > 2);
  return drawn ? "in" : null;
}

/** Wait until this secret's current code is fresh: apps refuse a code used twice, and one about to run out. */
const usedCodes = new Map();
async function freshTotp(page, secret) {
  const id = createHash("sha256").update(secret).digest("hex");
  for (;;) {
    const now = Date.now();
    const step = Math.floor(now / 30_000);
    const left = 30_000 - (now % 30_000);
    if ((usedCodes.get(id) ?? -1) < step && left > 3000) {
      usedCodes.set(id, step);
      return totp(secret);
    }
    await page.waitForTimeout(left + 250);
  }
}

/**
 * Automatic sign-in: fill whichever of username, password and one-time code the page asks for, a few rounds.
 * Returns what it did, for error messages. With `hosts`, it types only into https pages on those hosts: a sign-in
 * page anywhere else (a redirect to another site, a look-alike) gets nothing.
 */
export async function autoLogin(page, creds, hosts) {
  const did = [];
  for (let round = 0; round < 6; round++) {
    if (hosts) {
      let here;
      try {
        here = new URL(page.url());
      } catch {
        return (did.push("stopped: not on a web page"), did);
      }
      // Plain http only in tests against local stand-ins (CAPTURE_ALLOW_PRIVATE, never set in production).
      const secure = here.protocol === "https:" || (process.env.CAPTURE_ALLOW_PRIVATE === "1" && here.protocol === "http:");
      if (!secure || !hostMatches(here.hostname, hosts)) {
        if (await onSignInScreen(page).catch(() => false)) did.push(`stopped: the sign-in page is on ${here.host}, not one of the app's sites (sign in live instead)`);
        return did;
      }
    }
    // Past the first step, only carry on while this is clearly still a sign-in screen. Once the app
    // itself shows (often straight on the page that was asked for), its own email fields, such as
    // a settings form's contact email, must never be filled.
    if (hosts) {
      if ((await signInState(page, hosts, 10_000)) === "in") return did;
      if (!(await onSignInScreen(page).catch(() => false))) {
        // Moved to another site: the check above says so on the next round. Otherwise it's a step we can't answer.
        if (hostMatches(new URL(page.url()).hostname, hosts)) return (did.push("the app then asked for something a saved sign-in can't answer"), did);
        did.push("redirected");
        continue;
      }
    } else if (!(await onSignInScreen(page))) return did;
    const before = await screenState(page).catch(() => ({ url: page.url(), fields: "" }));
    const pass = page.locator(PASS).first();
    const user = page.locator(USER).first();
    const otp = page.locator(OTP).first();
    const digits = page.locator(DIGITS);
    if (await pass.count()) {
      // Once only: a second try with the same password just uses up the account's lockout allowance.
      if (hosts && did.includes("password")) return (did.push("the password wasn't accepted"), did);
      if ((await user.count()) && creds.username && !(await user.inputValue().catch(() => ""))) await user.fill(creds.username);
      if (!creds.password) return (did.push("password asked, but the profile has none"), did);
      await pass.fill(creds.password);
      did.push("password");
      await submitStep(page, pass);
    } else if ((await otp.count()) || (await digits.count()) >= 4) {
      if (!creds.totp) return (did.push("one-time code asked, but the profile has no authenticator secret"), did);
      const code = await freshTotp(page, creds.totp);
      if (await otp.count()) {
        await otp.fill(code);
        did.push("code");
        await submitStep(page, otp);
      } else {
        await digits.first().click();
        await page.keyboard.type(code, { delay: 40 });
        did.push("code (digit boxes)");
        await submitStep(page, digits.first());
      }
    } else if ((await user.count()) && creds.username) {
      await user.fill(creds.username);
      did.push("email");
      await submitStep(page, user);
    } else return did;
    await nextScreen(page, before);
    // The same screen again after submitting: the app didn't accept it (wrong value, or it wants something else).
    if (did.length >= 2 && did.at(-1) === did.at(-2)) return (did.push(`the ${did.at(-1)} screen came back (was it accepted?)`), did);
  }
  return did;
}

/** Addresses of sign-in pages (/login, /login/admin, /signin, /sso, #/auth…). */
const LOGIN_URL = /(?:^|[/#])(?:log-?in|sign-?in|sso|auth|authenticate|session\/new)(?:[/?#]|$)/i;
/** The ones that are never an ordinary page of an app. */
const HARD_LOGIN_URL = /(?:^|[/#])(?:log-?in|sign-?in|authenticate|session\/new)(?:[/?#]|$)/i;
/** The app itself is on screen: its navigation, or plenty of links and buttons. */
const appAround = async (page) => (await page.locator("nav:visible, [role=navigation]:visible, aside:visible").count()) > 0 || (await page.locator("a:visible, button:visible").count()) > 15;
const isLoginUrl = (u) => LOGIN_URL.test(u.pathname + u.hash);
/**
 * A sign-in screen: a password or code field; or an email/username field (email-first sign-in)
 * on a sign-in address, or after being sent away from the page asked for.
 */
const needsLogin = async (page, target) => {
  const here = new URL(page.url());
  // A password or code box alone doesn't make a sign-in screen: apps have them in settings
  // (an identity provider's client secret, an SMTP password). Only on a sign-in address, or on a
  // bare page (a handful of fields and none of the app's navigation).
  const signInPage = isLoginUrl(here) || (await barePage(page));
  if (((await page.locator(PASS).count()) > 0 || (await page.locator(OTP).count()) > 0) && signInPage) return true;
  if (!(await page.locator(USER).count())) return false;
  return isLoginUrl(here) || (here.pathname !== target.pathname && signInPage);
};
/** Few visible fields and no app navigation: what a sign-in screen looks like (and an app page doesn't). */
async function barePage(page) {
  const fields = await page.locator("input:visible:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button])").count().catch(() => 0);
  const chrome = await page.locator("nav:visible, [role=navigation]:visible, aside:visible").count().catch(() => 0);
  return fields <= 4 && chrome === 0;
}
