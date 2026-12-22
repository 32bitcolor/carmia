// Screen capture: sign in to a web app (a capture profile), follow a recipe's steps, and
// screenshot the result for Carmia's image library. See docs/CAPTURE.md.
//
// Safety: the top-level page only navigates within the profile's allowed hosts; every other
// request (scripts, styles, images from CDNs) may load from public hosts, and nothing reaches a
// private network address unless CAPTURE_ALLOW_PRIVATE=1 (development, local test portals).
import { createHash, createHmac } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { guardedContextOptions } from "./guard-proxy.mjs";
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

/** A screenshot of a sign-in that didn't work, with every field blacked out (never shows what was typed). */
async function failureShot(page) {
  return page.screenshot({ type: "jpeg", quality: 60, mask: [page.locator("input, textarea")], maskColor: "#111" }).catch(() => null);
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

const fillVars = (s, creds) =>
  String(s ?? "")
    .replaceAll("{{username}}", creds.username ?? "")
    .replaceAll("{{password}}", creds.password ?? "")
    .replace(/\{\{totp\}\}/g, () => (creds.totp ? totp(creds.totp) : ""));

/** One step of a recipe (or of a custom sign-in). Targets are Playwright selectors (CSS, text=…, role=…). */
async function runStep(page, step, base, creds) {
  const t = step.target ? page.locator(step.target).first() : null;
  switch (step.action) {
    case "goto":
      await page.goto(new URL(fillVars(step.value, creds), base).toString(), { waitUntil: "domcontentloaded", timeout: 30_000 });
      return settle(page);
    case "click":
      await t.click({ timeout: STEP_TIMEOUT });
      return settle(page);
    case "fill":
      return t.fill(fillVars(step.value, creds), { timeout: STEP_TIMEOUT });
    case "select":
      return t.selectOption(String(step.value ?? ""), { timeout: STEP_TIMEOUT });
    case "press":
      await (t ?? page.keyboard).press(String(step.value ?? "Enter"));
      return settle(page);
    case "hover":
      return t.hover({ timeout: STEP_TIMEOUT });
    case "scroll":
      return t ? t.scrollIntoViewIfNeeded({ timeout: STEP_TIMEOUT }) : page.mouse.wheel(0, Number(step.value ?? 600));
    case "wait":
      if (t) return t.waitFor({ state: "visible", timeout: Math.min(Number(step.ms ?? STEP_TIMEOUT), 30_000) });
      return page.waitForTimeout(Math.min(Number(step.ms ?? step.value ?? 1000), 10_000));
    default:
      throw new Error(`Unknown step "${step.action}".`);
  }
}

/* ------------------------------------------------------------- page cleanup */

// In-app messaging, product tours, chat launchers, survey and cookie tools: never part of a screenshot.
const WIDGETS = [
  "#pendo-base", "[id^=pendo-guide]", "._pendo-guide", "._pendo-badge", "[id^=pendo-resource-center]",
  ".appcues", "appcues-container", "[class*=appcues]",
  "#intercom-container", "#intercom-frame", ".intercom-lightweight-app", "iframe[name^=intercom]",
  "[id^=walkme-]", "[class*=walkme-]", "[class^=wfx_], [class*=' wfx_']",
  "#hubspot-messages-iframe-container", "#drift-widget-container", "#drift-frame-controller", "iframe#launcher", "iframe#webWidget",
  "#beamerSelector", ".beamer_defaultBeamerSelector", "#userpilotContainer", "[id^=userpilot]", "[id^=chmln]", "[class*=chmln]",
  "#apt-widget", "[id^=apt-]", "._hj_feedback_container", ".QSIWebResponsive", "#qualtrics_container",
  "#onetrust-consent-sdk", "#onetrust-banner-sdk", "#CybotCookiebotDialog", ".cc-window", "#truste-consent-track", "#usercentrics-root", ".osano-cm-window",
  "[id*=cookie-banner i]", "[class*=cookie-banner i]", "[class*=cookie-consent i]",
];
const NOTICE_CLASS = /toast|snack|notif|banner|announce|promo|trial|upsell|nudge|alert|popover|tooltip|guide|tour|coachmark|callout|marketing/i;
const DEFAULT_WORDS = [
  "free trial", "your trial", "trial ends", "trial expires", "trial has ended", "trial period", "days left in your trial", "days remaining in your trial",
  "stop the trial", "thank you for trying", "fair use period", "past the fair use", "upgrade now", "upgrade your plan", "start your trial", "days past",
];
// Words that mark a dismissible in-page notice as an announcement, tip or promotion (not page content).
const ANNOUNCE = /\b(learn more|learn how|got it|enable|new:|new!|what's new|you can now|now available|now integrates|introducing|enhancement|try (it|our|adding)|prepare for|deprecat|retire|retirement|recommended|streamline|save time|tip:|did you know|upgrade|trial|beta)\b/i;

/**
 * Remove temporary messaging so screenshots show the app as people normally see it, by hiding
 * (never clicking: clicks can change the app or open "unsaved changes" prompts): messaging
 * widgets and cookie notices; small floating toasts; full-width alert strips pinned to the top;
 * banners, cards and pop-ups whose text mentions trial or upgrade wording (or the profile's own
 * words), even when the words are split across links; the profile's and recipe's selectors.
 * With `dialogs`, pop-up dialogs open on arrival and their backdrops are hidden too (before a
 * recipe's steps, so a dialog the steps open on purpose stays). Returns what was removed and
 * what still floats over the page (with a selector to hide it).
 */
async function cleanPage(page, { auto = true, hide = [], words = [], dialogs = false } = {}) {
  const args = { auto, hide, words, dialogs, WIDGETS: auto ? WIDGETS : [], NOTICE: NOTICE_CLASS.source, DEFAULT_WORDS, ANNOUNCE: ANNOUNCE.source };
  // Every frame: apps often render parts of a page (headers, micro-frontends) in iframes.
  const res = { removed: [], leftovers: [] };
  for (const frame of page.frames()) {
    if (frame.isDetached()) continue;
    const r = await frame.evaluate(CLEAN_IN_FRAME, args).catch(() => null);
    if (!r) continue;
    res.removed.push(...r.removed);
    if (frame === page.mainFrame()) res.leftovers.push(...r.leftovers);
  }
  if (res.removed.length) await page.waitForTimeout(300);
  return res;
}

/** The cleanup itself, run inside one frame (see cleanPage). */
const CLEAN_IN_FRAME =
({ auto, hide, words, dialogs, WIDGETS, NOTICE, DEFAULT_WORDS, ANNOUNCE: ANNOUNCE_SRC }) => {
        const ANNOUNCE = new RegExp(ANNOUNCE_SRC, "i");
        const out = [];
        // The document and every open shadow root in it (web components keep their markup there).
        const roots = [document];
        for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
        const qsa = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]);
        const up = (el) => el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
        const vw = innerWidth, vh = innerHeight;
        const noticeRe = new RegExp(NOTICE, "i");
        const norm = (t) => (t || "").replace(/\s+/g, " ").trim().toLowerCase();
        const wordList = [...(auto ? DEFAULT_WORDS : []), ...words].map(norm).filter(Boolean);
        const cls = (el) => (typeof el.className === "string" ? el.className : el.getAttribute("class") || "");
        const label = (el) => {
          const t = (el.getAttribute("aria-label") || el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
          return t ? `“${t.slice(0, 60)}${t.length > 60 ? "…" : ""}”` : el.id ? `#${el.id}` : el.tagName.toLowerCase();
        };
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
        };
        const pos = (el) => getComputedStyle(el).position;
        const floating = (el) => pos(el) === "fixed" || pos(el) === "sticky";
        const area = (el) => {
          const r = el.getBoundingClientRect();
          return Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        };
        const isChrome = (el) => el.matches("main, [role=main], nav, [role=navigation], aside, header, [role=banner], form") || !!el.querySelector("main, [role=main], nav, [role=navigation], form, input:not([type=hidden]), select, textarea");
        const gone = new Set();
        const hideEl = (el, why) => {
          if (!el || gone.has(el) || el === document.body || el === document.documentElement) return;
          for (const g of gone) if (g.contains(el)) return;
          gone.add(el);
          el.setAttribute("data-cf-hidden", "");
          out.push(`${why} ${label(el)}`);
        };

        for (const sel of hide) {
          try {
            for (const el of qsa(sel)) hideEl(el, "Hidden by rule:");
          } catch {}
        }
        if (auto) {
          for (const sel of WIDGETS) {
            try {
              for (const el of qsa(sel)) if (visible(el)) hideEl(el, "Messaging widget");
            } catch {}
          }
          for (const el of qsa("*")) {
            if (!floating(el) || !visible(el)) continue;
            const r = el.getBoundingClientRect();
            const role = el.getAttribute("role");
            const noticeish = role === "alert" || role === "status" || role === "alertdialog" || noticeRe.test(cls(el)) || noticeRe.test(el.id);
            // Small floating notices (toasts, snackbars, nudges).
            if (noticeish && r.width < vw * 0.6 && r.height < vh * 0.45 && !isChrome(el)) hideEl(el, "Notification");
          }
          // Full-width alert strips pinned to the very top (account alerts, announcements).
          for (const el of qsa("*")) {
            if (!visible(el) || gone.has(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.top > 2 || r.height > 90 || r.height < 16 || r.width < vw * 0.9) continue;
            const role = el.getAttribute("role");
            if (isChrome(el)) continue;
            // An alert-like strip, or a thin strip that reads as a sentence (not a header with a logo and menus).
            const words = norm(el.innerText).split(" ").filter(Boolean).length;
            const sentence = r.height <= 60 && words >= 5 && !el.querySelector("img, svg, [role=menubar], [role=search]");
            if (role === "alert" || role === "status" || noticeRe.test(cls(el)) || noticeRe.test(el.id) || sentence) hideEl(el, "Top banner");
          }
        }
        // Text-based: find the smallest elements whose whole text contains a phrase (even across
        // links), then hide the largest banner, card or floating panel around it that isn't page
        // content (never more than 40% of the window, never navigation, forms or main content).
        if (wordList.length) {
          const hits = new Set();
          const descend = (el, w) => {
            let deeper = false;
            for (const c of el.children) if (!c.matches("script, style, noscript, template") && norm(c.textContent).includes(w)) (descend(c, w), (deeper = true));
            if (!deeper) hits.add(el);
          };
          for (const root of roots) {
            const top = root === document ? document.body : root;
            const all = norm(top.textContent);
            for (const w of wordList) if (all.includes(w)) for (const c of top.children) if (!c.matches("script, style, noscript, template") && norm(c.textContent).includes(w)) descend(c, w);
          }
          for (const hit of hits) {
            if (hit.closest("script, style, noscript, template, [data-cf-hidden]") || !visible(hit)) continue;
            let el = hit;
            let pick = null;
            while (el && el !== document.body) {
              if (!visible(el)) break;
              if (area(el) > vw * vh * 0.4 || isChrome(el) || el.matches("h1, h2") || el.querySelector("h1, h2, table, [role=grid]")) break;
              const r = el.getBoundingClientRect();
              const bannerLike = r.width >= vw * 0.5 && r.height <= 160;
              if (floating(el) || pos(el) === "absolute" || bannerLike || noticeRe.test(cls(el)) || /dialog|alert|status/.test(el.getAttribute("role") || "")) pick = el;
              el = up(el);
            }
            // A small badge (about 2% of a laptop window; in pixels, since an iframe's own window can be tiny).
            if (!pick && area(hit) < 26_000 && !isChrome(hit) && !hit.matches("h1, h2, h3")) pick = hit.closest("[class*=badge i], [class*=tag i], [class*=chip i], [class*=pill i]") ?? hit;
            if (pick) hideEl(pick, "Promotional message");
          }
        }
        // Dismissible in-page notices: announcements, tips and onboarding panels with a close (×),
        // "Got it" or "collapse" control and announcement wording. Hidden whole (never clicked).
        if (auto) {
          const closers = [...qsa("button, [role=button], a")].filter((b) => {
            if (!visible(b) || gone.has(b)) return false;
            const t = norm(b.getAttribute("aria-label") || b.textContent);
            const iconOnly = !norm(b.textContent) && !!b.querySelector("svg, img, i, span");
            return /^(close|dismiss|got it|collapse|hide|×|✕|x|close banner|close notification|dismiss banner)$/.test(t) || /close|dismiss/i.test(b.getAttribute("aria-label") || "") || (iconOnly && /close|dismiss|x-?mark|cross/i.test(cls(b) + " " + (b.querySelector("svg")?.getAttribute("class") || "") + " " + (b.querySelector("svg title")?.textContent || "") + " " + (b.getAttribute("data-testid") || "")));
          });
          for (const b of closers) {
            let el = up(b);
            let pick = null;
            while (el && el !== document.body) {
              if (!visible(el) || area(el) > vw * vh * 0.4 || isChrome(el) || el.querySelector("table, [role=grid], h1")) break;
              if (ANNOUNCE.test(norm(el.innerText)) && norm(el.innerText).length > 15) pick = el;
              el = up(el);
            }
            if (pick && !floating(pick)) hideEl(pick, "Announcement");
          }
        }
        if (dialogs) {
          // Pop-ups open on arrival (real dialogs, or fixed overlay panels), and the dimming behind them.
          for (const el of qsa("[role=dialog], [role=alertdialog], [aria-modal=true], dialog[open]")) {
            if (visible(el)) hideEl(el, "Pop-up");
          }
          for (const el of qsa("*")) {
            if (pos(el) !== "fixed" || !visible(el) || gone.has(el)) continue;
            const r = el.getBoundingClientRect();
            const bg = getComputedStyle(el).backgroundColor;
            const dim = /rgba\(.*,\s*0?\.\d+\)/.test(bg) && !norm(el.textContent);
            if (r.width >= vw * 0.95 && r.height >= vh * 0.95 && dim) hideEl(el, "Backdrop");
          }
        }
        // Hidden inside shadow roots too (a document style sheet doesn't reach them).
        for (const g of gone) if (g.getRootNode() instanceof ShadowRoot) g.style.setProperty("display", "none", "important");
        if (!document.getElementById("cf-clean")) {
          const st = document.createElement("style");
          st.id = "cf-clean";
          st.textContent = `[data-cf-hidden]{display:none!important}${WIDGETS.length ? `${WIDGETS.join(",")}{display:none!important}` : ""}`;
          document.head.appendChild(st);
        }
        if (out.length) for (const el of [document.documentElement, document.body]) if (getComputedStyle(el).overflow === "hidden") el.style.setProperty("overflow", "auto", "important");

        // What still floats over the page, with a selector to hide it (for anything the rules miss).
        const selectorFor = (el) => {
          if (el.id && !/\d{3,}/.test(el.id)) return `#${CSS.escape(el.id)}`;
          for (const a of ["data-testid", "data-test", "data-qa", "data-cy"]) if (el.getAttribute(a)) return `[${a}="${el.getAttribute(a)}"]`;
          const stable = cls(el).split(/\s+/).filter((c) => c && !/\d{2,}|^css-|^sc-|^jsx-|__\w{5,}$/.test(c));
          if (stable.length) return `${el.tagName.toLowerCase()}.${stable.slice(0, 2).map((c) => CSS.escape(c)).join(".")}`;
          return null;
        };
        const leftovers = [];
        for (const el of qsa("*")) {
          if (leftovers.length >= 8 || !visible(el) || isChrome(el) || el.closest("[role=dialog], [role=alertdialog], dialog")) continue;
          const r = el.getBoundingClientRect();
          const topStrip = r.top <= 2 && r.width >= vw * 0.9 && r.height >= 16 && r.height <= 90;
          if (!floating(el) && !topStrip) continue;
          if ([...gone].some((g) => g.contains(el)) || leftovers.some((l) => l.el.contains(el) || el.contains(l.el))) continue;
          if (r.width * r.height < 4000 || area(el) > vw * vh * 0.5 || !norm(el.textContent)) continue;
          const sel = selectorFor(el);
          if (sel) leftovers.push({ el, selector: sel, text: label(el) });
        }
        return { removed: out, leftovers: leftovers.map(({ selector, text }) => ({ selector, text })) };
      };

/** Highlight boxes (with optional numbered/labeled callouts) and blurred redactions, drawn into the page. */
async function annotate(page, highlights, redactions) {
  for (const sel of redactions) {
    const els = await page.locator(sel).all().catch(() => []);
    for (const el of els) await el.evaluate((n) => (n.style.filter = "blur(7px)")).catch(() => {});
  }
  let n = 0;
  for (const h of highlights) {
    const box = await page.locator(h.target).first().boundingBox().catch(() => null);
    if (!box) continue;
    n++;
    const label = h.label ?? (h.numbered ? String(n) : "");
    await page.evaluate(
      ({ box, label, color }) => {
        const sx = window.scrollX, sy = window.scrollY;
        const ring = document.createElement("div");
        ring.setAttribute("data-cf-annotation", "");
        Object.assign(ring.style, { position: "absolute", left: `${box.x + sx - 4}px`, top: `${box.y + sy - 4}px`, width: `${box.width + 8}px`, height: `${box.height + 8}px`, border: `3px solid ${color}`, borderRadius: "8px", boxShadow: "0 0 0 4px rgb(255 255 255 / .6)", zIndex: 2147483646, pointerEvents: "none" });
        document.body.appendChild(ring);
        if (label) {
          const tag = document.createElement("div");
          tag.setAttribute("data-cf-annotation", "");
          tag.textContent = label;
          Object.assign(tag.style, { position: "absolute", left: `${box.x + sx - 16}px`, top: `${box.y + sy - 16}px`, minWidth: "26px", height: "26px", padding: "0 7px", borderRadius: "13px", background: color, color: "#fff", font: "700 14px/26px system-ui, sans-serif", textAlign: "center", boxShadow: "0 2px 6px rgb(0 0 0 / .3)", zIndex: 2147483647, pointerEvents: "none" });
          document.body.appendChild(tag);
        }
      },
      { box, label, color: /^#[0-9a-f]{6}$/i.test(h.color ?? "") ? h.color : "#e5246b" },
    );
  }
}

/**
 * profile: { startUrl, allowedHosts[], loginMode: auto|steps|none, loginSteps[], credentials{username,password,totp}, session? }
 * recipe:  { url, steps[], width, height, scale, crop?, highlights[{target,label?,numbered?,color?}], redactions[], ignore[] }
 * → { image (PNG), session, url, title, ignore: [{x,y,width,height}] in image pixels }
 */
/**
 * A browser context for a profile: navigation limited to its allowed hosts, every request to a
 * public address, the saved session loaded, then the target opened and signed in if the app asks.
 */
async function openApp(getBrowser, profile, target, { width = 1440, height = 900, scale = 1 } = {}) {
  const allowed = (profile.allowedHosts ?? []).filter(Boolean);
  if (!allowed.length) allowed.push(new URL(profile.startUrl).hostname);
  if (!hostMatches(target.hostname, allowed)) throw new Error(`${target.hostname} isn't one of this profile's allowed domains.`);
  // Through the guard proxy (pinned, public-only DNS) unless private addresses are deliberately allowed.
  const ctx = await (await getBrowser()).newContext({ ...(!ALLOW_PRIVATE && (await guardedContextOptions())), viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: "reduce", ...(profile.session && { storageState: profile.session }) });
  try {
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      let u;
      try {
        u = new URL(req.url());
      } catch {
        return route.abort();
      }
      if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
      if (u.protocol !== "https:" && u.protocol !== "http:") return route.abort();
      const host = u.hostname.replace(/^\[|\]$/g, "");
      // The page itself stays on the allowed hosts; everything must be a public address.
      if (req.isNavigationRequest() && req.frame() === req.frame().page()?.mainFrame() && !hostMatches(host, allowed)) return route.abort();
      if (!(await isPublic(host))) return route.abort();
      return route.continue();
    });
    const page = await ctx.newPage();
    const creds = profile.credentials ?? {};
    await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 30_000 });
    await settle(page);
    // Sign in if the app asks (a saved session usually skips this).
    if (profile.loginMode !== "none" && (await needsLogin(page, target))) {
      let did = [];
      if (profile.loginMode === "steps") for (const s of profile.loginSteps ?? []) await runStep(page, s, target, creds);
      else did = await autoLogin(page, creds);
      if (await needsLogin(page, target)) {
        const here = new URL(page.url());
        const e = new Error(`Sign-in didn't work: the app is still showing a sign-in screen (${here.pathname}${here.hash}).${did.length ? ` Filled in: ${did.join(", then ")}.` : ""} Check the profile's sign-in details, or use custom sign-in steps. The screenshot shows where it stopped (fields blacked out).`);
        e.screenshot = await failureShot(page);
        throw e;
      }
      // Asked for the sign-in page itself (a start address like /login/admin): stay where the app lands after signing in.
      if (!isLoginUrl(target) && page.url() !== target.toString()) {
        await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 30_000 });
        await settle(page);
      }
    }
    return { ctx, page, creds, allowed };
  } catch (e) {
    await ctx.close();
    throw e;
  }
}

export async function capture(getBrowser, { profile, recipe }) {
  const target = new URL(recipe.url || profile.startUrl, profile.startUrl);
  const width = Math.min(Math.max(Number(recipe.width) || 1440, 320), 3840);
  const height = Math.min(Math.max(Number(recipe.height) || 900, 240), 2400);
  const scale = Math.min(Math.max(Number(recipe.scale) || 2, 1), 3);
  const { ctx, page, creds } = await openApp(getBrowser, profile, target, { width, height, scale });
  try {
    const clean = { auto: profile.cleanup !== false, hide: [...(profile.hideSelectors ?? []), ...(recipe.hide ?? [])], words: profile.hideWords ?? [] };
    // Pop-ups that greet the page are dismissed before the steps (a dialog the steps open stays).
    const first = await cleanPage(page, { ...clean, dialogs: clean.auto });
    const cleaned = first.removed;
    for (const [i, s] of (recipe.steps ?? []).entries()) {
      try {
        await runStep(page, s, target, creds);
      } catch (e) {
        throw new Error(`Step ${i + 1} (${s.action}${s.target ? ` ${s.target}` : ""}) failed: ${String(e?.message ?? e).split("\n")[0]}`);
      }
    }
    await settle(page);
    await page.evaluate(() => document.fonts?.ready).catch(() => {});
    await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 8_000 }).catch(() => {});
    // Notices that turned up while the steps ran (toasts, late banners and guides), without touching dialogs.
    if (clean.auto || clean.hide.length || clean.words.length) await page.waitForTimeout(1200);
    const last = await cleanPage(page, clean);
    cleaned.push(...last.removed);
    await annotate(page, recipe.highlights ?? [], recipe.redactions ?? []);
    await page.waitForTimeout(250);

    let clip;
    if (recipe.crop) {
      const el = page.locator(recipe.crop).first();
      await el.scrollIntoViewIfNeeded({ timeout: STEP_TIMEOUT }).catch(() => {});
      const box = await el.boundingBox();
      if (!box) throw new Error(`Couldn't find the crop target ${recipe.crop}.`);
      const pad = 16;
      const x = Math.max(0, box.x - pad), y = Math.max(0, box.y - pad);
      clip = { x, y, width: Math.min(box.width + pad * 2, width - x), height: Math.min(box.height + pad * 2, height - y) };
    }
    // Ignore regions (dynamic content: dates, counters), relative to the image, in image pixels.
    const ignore = [];
    for (const sel of recipe.ignore ?? []) {
      for (const el of await page.locator(sel).all().catch(() => [])) {
        const b = await el.boundingBox().catch(() => null);
        if (!b) continue;
        const ox = clip?.x ?? 0, oy = clip?.y ?? 0;
        ignore.push({ x: Math.round((b.x - ox) * scale), y: Math.round((b.y - oy) * scale), width: Math.round(b.width * scale), height: Math.round(b.height * scale) });
      }
    }
    const image = await page.screenshot({ type: "png", ...(clip && { clip }) });
    return { image, session: await ctx.storageState(), url: page.url(), title: await page.title(), ignore, cleaned: [...new Set(cleaned)].slice(0, 30), leftovers: last.leftovers };
  } finally {
    await ctx.close();
  }
}

/* ------------------------------------------------------------ page discovery */

// Links a crawl never opens: signing out, and anything that sounds like it changes data.
const UNSAFE = /log[\s_-]?out|sign[\s_-]?out|log[\s_-]?off|sign[\s_-]?off|switch (account|organi[sz]ation|tenant)|delete|remove|destroy|deactivate|disable|revoke|reset|terminate|unenroll|wipe|lock[\s_-]?device|erase|purge|cancel[\s_-]?subscription|restart|reboot|shut ?down|run now|execute|approve|deny|suspend|unlock/i;
const FILE = /\.(pdf|csv|zip|xlsx?|docx?|pptx?|dmg|exe|msi|pkg|tar|gz|json|xml|png|jpe?g|gif|svg|webp|mp4)(?:[?#]|$)/i;
// Path segments that are ids: one example page per pattern is enough (users/<id>, devices/<id>…).
const ID = /^(?:[0-9a-f]{16,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+|(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{20,})$/i;

// Where an app keeps its navigation, and what can be clicked in it.
const NAV = "nav, [role=navigation], aside, [class*=sidebar i], [class*=sidenav i], [class*=side-nav i], [class*=leftnav i], [class*=left-nav i]";
const CLICKABLE = "a, button, [role=button], [role=menuitem], [role=treeitem], [role=link], [role=tab], li[tabindex], [tabindex='0']";

/**
 * Open the app's navigation and find the pages behind it, including menus that only exist once
 * opened (pop-out sections whose items navigate by script, with no links to follow). From the
 * start page, each navigation item is clicked; if the address changes, that's a page; if a menu
 * or sub-list appears, each of its items is clicked in turn. Only navigation is clicked (never
 * page content), never sign-out or data-changing items, and the start page is reloaded between
 * clicks. Returns { url, label, section }.
 */
async function exploreNav(page, startUrl, { skip, allowed, deadline, report }) {
  const found = [];
  const seenUrls = new Set();
  const safe = (label) => label && label.length <= 60 && !skip.some((re) => re.test(label));
  // A real reload each time (going to the same address with a different #/route wouldn't reset an open menu).
  const home = async () => {
    await page.goto("about:blank").catch(() => {});
    await page.goto(startUrl, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => {});
    await settle(page);
  };
  // Labels of every visible clickable element (to see what a click revealed).
  const visibleLabels = () =>
    page.evaluate((CLICKABLE) => {
      const out = [];
      for (const el of document.querySelectorAll(CLICKABLE)) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden") continue;
        const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
        if (t) out.push({ t, href: el instanceof HTMLAnchorElement ? el.href : "", inNav: !!el.closest("nav, [role=navigation], aside, [role=menu], [role=menubar], [role=tree]") });
      }
      return out;
    }, CLICKABLE).catch(() => []);
  // Menu items often carry tags ("Workflows NEW", "Agents PREVIEW", "Beta"): not part of the page's name.
  const tidy = (label) => label?.replace(/(\s+(?:[A-Z]{2,10}|new|beta|preview|alpha|eap|soon|pro))+$/g, "").trim() || label;
  const record = (url, rawLabel, rawSection) => {
    const label = tidy(rawLabel);
    const section = tidy(rawSection);
    let u;
    try {
      u = new URL(url);
    } catch {
      return;
    }
    if (!hostMatches(u.hostname, allowed) || isLoginUrl(u)) return;
    const k = pattern(route(u));
    if (seenUrls.has(k)) return;
    seenUrls.add(k);
    found.push({ url: u.toString(), label, section });
  };
  const clickText = async (label, scopeSel) => {
    const scope = scopeSel ? page.locator(scopeSel).filter({ visible: true }) : page;
    const target = scope.getByText(label, { exact: true }).filter({ visible: true }).last();
    if (!(await target.count())) return false;
    await target.click({ timeout: 5000 }).catch(() => null);
    await page.waitForTimeout(700);
    return true;
  };

  await home();
  // The navigation's own items, in order (from the largest navigation area on the page).
  const top = await page
    .evaluate(
      ({ NAV, CLICKABLE }) => {
        const navs = [...document.querySelectorAll(NAV)].filter((n) => {
          const r = n.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        const items = [];
        for (const n of navs)
          for (const el of n.querySelectorAll(CLICKABLE)) {
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            const t = (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
            if (t && !items.includes(t)) items.push(t);
          }
        return items.slice(0, 40);
      },
      { NAV, CLICKABLE },
    )
    .catch(() => []);

  for (const label of top) {
    if (Date.now() > deadline) break;
    if (!safe(label)) continue;
    report?.(`menu: ${label}`);
    await home();
    // Never carry on signed out (a click that ends the session would make everything after it a sign-in page).
    if (await needsLogin(page, new URL(startUrl))) break;
    const before = new Set((await visibleLabels()).map((x) => x.t));
    const url0 = page.url();
    if (!(await clickText(label, NAV))) continue;
    await settle(page);
    if (page.url() !== url0) {
      record(page.url(), label);
      continue;
    }
    // A menu or sub-list opened: its new items (links are recorded directly; others are clicked).
    const appeared = (await visibleLabels()).filter((x) => !before.has(x.t) && x.t !== label);
    const subs = [...new Map(appeared.map((x) => [x.t, x])).values()].slice(0, 30);
    for (const sub of subs) {
      if (Date.now() > deadline) break;
      if (!safe(sub.t)) continue;
      if (sub.href) {
        record(sub.href, sub.t, label);
        continue;
      }
      report?.(`menu: ${label} › ${sub.t}`);
      await home();
      if (await needsLogin(page, new URL(startUrl))) break;
      if (!(await clickText(label, NAV))) continue;
      const url1 = page.url();
      if (!(await clickText(sub.t))) continue;
      await settle(page);
      if (page.url() !== url1) record(page.url(), sub.t, label);
    }
  }
  await home();
  return found;
}

/** A page's route: the path, or the hash route of a single-page app (#/users). Query strings are dropped. */
function route(u) {
  const hash = /^#!?\//.test(u.hash) ? u.hash.replace(/^#!?/, "").split("?")[0] : "";
  const h = hash.replace(/\/$/, "");
  return `${u.host}${u.pathname.replace(/\/$/, "") || "/"}${h ? `#${h}` : ""}`;
}
const pattern = (r) =>
  r
    .split(/(?=[/#])/)
    .map((seg) => (ID.test(seg.replace(/^[/#]+/, "")) ? seg.replace(/[^/#].*$/, ":id") : seg))
    .join("");

/**
 * Find the pages of an app by following its links, breadth first, from the start address: only
 * links (never buttons), only on the profile's allowed domains, never sign-out or data-changing
 * links, one example of each id-style page. Stops at maxPages, maxDepth or the time budget.
 */
/** Progress of discovery jobs, for GET /progress?id= (the studio polls it to show a live count). */
export const discoveryProgress = new Map();

export async function discover(getBrowser, { profile, maxPages = 150, maxDepth = 3, budgetMs = 10 * 60_000, exclude = [], jobId }) {
  const report = (p) => jobId && discoveryProgress.set(jobId, { ...p, at: Date.now() });
  report({ phase: "signing-in", found: 0 });
  const started = Date.now();
  const start = new URL(profile.startUrl);
  const { ctx, page, allowed } = await openApp(getBrowser, profile, start);
  const skip = [UNSAFE, ...exclude.filter(Boolean).map((x) => new RegExp(String(x).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*"), "i"))];
  try {
    const seen = new Set();
    const pages = [];
    const queue = [{ url: page.url(), depth: 0 }];
    // Pages behind the navigation's menus (often not links at all): queued like links from the start page.
    const navPages = await exploreNav(page, page.url(), { skip, allowed, deadline: started + budgetMs * 0.5, report: (checking) => report({ phase: "finding", found: 0, checking }) }).catch(() => []);
    const labels = new Map();
    for (const n of navPages) {
      queue.push({ url: n.url, depth: 1 });
      labels.set(pattern(route(new URL(n.url))), n);
    }
    let truncated = false;
    let skipped = 0;
    while (queue.length) {
      if (pages.length >= Math.min(maxPages, 1000) || Date.now() - started > budgetMs) {
        truncated = true;
        break;
      }
      const { url, depth } = queue.shift();
      report({ phase: "finding", found: pages.length, queued: queue.length, checking: url });
      const key = pattern(route(new URL(url)));
      if (seen.has(key)) continue;
      seen.add(key);
      if (depth > 0) {
        try {
          await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
          await settle(page);
        } catch {
          continue;
        }
        // Sent to a sign-in page (or somewhere else entirely): not a page of the app.
        if ((await needsLogin(page, new URL(url))) || !hostMatches(new URL(page.url()).hostname, allowed)) continue;
      }
      const info = await page.evaluate(() => {
        const text = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
        const h1 = [...document.querySelectorAll("h1, [role=heading][aria-level='1']")].find((e) => e.getClientRects().length);
        const links = [...document.querySelectorAll("a[href], [role=link][href], area[href]")]
          .filter((a) => !a.hasAttribute("download") && a.getAttribute("target") !== "_blank")
          .map((a) => ({ href: a.href, text: text(a).slice(0, 80) }));
        return { title: document.title, heading: text(h1).slice(0, 120), links };
      });
      const nav = labels.get(key);
      pages.push({ url: page.url(), route: key, title: info.title, heading: info.heading, depth, ...(nav && { label: nav.label, section: nav.section }) });
      if (depth >= maxDepth) continue;
      for (const l of info.links) {
        let u;
        try {
          u = new URL(l.href);
        } catch {
          continue;
        }
        if ((u.protocol !== "https:" && u.protocol !== "http:") || !hostMatches(u.hostname, allowed) || FILE.test(u.pathname) || isLoginUrl(u)) continue;
        if (skip.some((re) => re.test(u.pathname + u.hash) || re.test(l.text))) {
          skipped++;
          continue;
        }
        const k = pattern(route(u));
        if (!seen.has(k) && !queue.some((q) => pattern(route(new URL(q.url))) === k)) queue.push({ url: u.toString(), depth: depth + 1 });
      }
    }
    return { pages, truncated, skipped, session: await ctx.storageState() };
  } finally {
    await ctx.close();
    if (jobId) setTimeout(() => discoveryProgress.delete(jobId), 60_000);
  }
}

/* ------------------------------------------------------------- inspection */

/**
 * What a page is made of where it matters, for building selectors and debugging cleanup: the
 * element chain under given points (descending into iframes and open shadow roots; a closed
 * shadow root shows as its host), where given text appears (main page, frames, open shadow
 * roots), and the page's frames. Read-only: runs the recipe's steps like a capture, no screenshot.
 */
export async function inspect(getBrowser, { profile, recipe, points = [], texts = [] }) {
  const target = new URL(recipe.url || profile.startUrl, profile.startUrl);
  const { ctx, page, creds } = await openApp(getBrowser, profile, target, { width: Number(recipe.width) || 1440, height: Number(recipe.height) || 900, scale: 1 });
  try {
    // Cleaned like a capture, so it shows what a screenshot would.
    const clean = { auto: profile.cleanup !== false, hide: [...(profile.hideSelectors ?? []), ...(recipe.hide ?? [])], words: profile.hideWords ?? [] };
    const removed = (await cleanPage(page, { ...clean, dialogs: clean.auto })).removed;
    for (const s of recipe.steps ?? []) await runStep(page, s, target, creds);
    await settle(page);
    await page.waitForTimeout(800);
    removed.push(...(await cleanPage(page, clean)).removed);
    const describe = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cls = (typeof el.className === "string" ? el.className : el.getAttribute?.("class") || "").trim().slice(0, 120);
      return {
        tag: el.tagName?.toLowerCase(),
        id: el.id || undefined,
        class: cls || undefined,
        role: el.getAttribute?.("role") || undefined,
        text: (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80) || undefined,
        box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        shadow: el.shadowRoot ? "open" : customElements.get(el.localName) || el.localName?.includes("-") ? "custom element (maybe closed)" : undefined,
      };
    };
    const probe = async (frame, x, y, depth = 0) => {
      const chain = await frame
        .evaluate(
          ({ x, y, src }) => {
            const describe = eval(src);
            const out = [];
            let root = document;
            let el = root.elementFromPoint(x, y);
            // Into open shadow roots.
            while (el && el.shadowRoot) {
              const inner = el.shadowRoot.elementFromPoint(x, y);
              if (!inner || inner === el) break;
              out.push({ ...describe(el), note: "shadow host" });
              el = inner;
            }
            const path = [];
            for (let n = el; n && n !== document.documentElement; n = n.parentElement || n.getRootNode()?.host) path.push(describe(n));
            return { at: describe(el), ancestors: path.slice(1, 9), shadowHosts: out, isFrame: el?.tagName === "IFRAME" };
          },
          { x, y, src: `(${describe.toString()})` },
        )
        .catch((e) => ({ error: String(e.message).slice(0, 200) }));
      if (chain.isFrame && depth < 3) {
        const handle = await frame.evaluateHandle(({ x, y }) => document.elementFromPoint(x, y), { x, y });
        const child = await handle.asElement()?.contentFrame();
        const box = await handle.asElement()?.boundingBox();
        if (child && box) return { ...chain, frame: { url: child.url(), inner: await probe(child, x - box.x, y - box.y, depth + 1) } };
      }
      return chain;
    };
    const found = [];
    for (const frame of page.frames()) {
      const hits = await frame
        .evaluate(
          ({ texts, src }) => {
            const describe = eval(src);
            const out = [];
            const roots = [document];
            for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
            for (const t of texts) {
              const want = t.toLowerCase();
              for (const [ri, root] of roots.entries()) {
                for (const el of root.querySelectorAll("*")) {
                  const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").toLowerCase();
                  if (own.includes(want)) out.push({ text: t, inShadowRoot: ri > 0, element: describe(el), parent: describe(el.parentElement) });
                }
              }
            }
            return { hits: out.slice(0, 20), openShadowRoots: roots.length - 1 };
          },
          { texts, src: `(${describe.toString()})` },
        )
        .catch((e) => ({ error: String(e.message).slice(0, 200) }));
      found.push({ frame: frame === page.mainFrame() ? "main" : frame.url(), ...hits });
    }
    const atPoints = [];
    for (const p of points.slice(0, 10)) atPoints.push({ x: p.x, y: p.y, ...(await probe(page.mainFrame(), p.x, p.y)) });
    return { url: page.url(), frames: page.frames().map((f) => f.url()), removedFirst: removed, texts: found, points: atPoints };
  } finally {
    await ctx.close();
  }
}
