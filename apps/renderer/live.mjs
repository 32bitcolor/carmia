// Live sign-in for server recapture: a real browser page on this server, streamed to the person in Carmia (a JPEG
// screencast) and driven by their mouse and keyboard, so they sign in however the app asks: single sign-on,
// password, push approval, authenticator code. Carmia keeps only the session it ends with (cookies and storage of
// the connection's own hosts). Nothing typed is logged or kept; passkeys and security keys can't be forwarded.
//
//   POST /live/start  { id, startUrl, allowedHosts, viewport, session?, credentials? } → { ok, signedIn, autoSignedIn, signInNote, session }
//   POST /live/frame  { id, after, wait }                             → { seq, image (base64 JPEG), url, title, popup } (long poll)
//   POST /live/input  { id, events: [...] }                           → { ok }
//   POST /live/finish { id, force }                                   → { session, url, signedIn } (not signed in and not force: session null, view stays open)
//   POST /live/capture { id }                                         → the page on show as a capture (see recapture.mjs), or { signedIn: false, url }
//   POST /live/close  { id }                                          → { ok }
//   POST /session/check { startUrl, allowedHosts, session, viewport } → { signedIn, url, title, session }
//
// With a session (and credentials), the view opens already signed in. Signing in with credentials happens before
// anything is streamed or can be clicked, and in pages that are then thrown away: what's typed can't be seen in,
// or uncovered from, the view.
//
// Safety: every request goes through the guard proxy (public addresses only) unless CAPTURE_ALLOW_PRIVATE=1. During
// sign-in the page may visit any public host (single sign-on hops through identity providers); the kept session only
// holds the connection's hosts. Downloads are refused. Idle sessions close after 10 minutes.
import { patchesFor, quiet, recorder, serialize } from "./recapture.mjs";
import { guardedContextOptions } from "./guard-proxy.mjs";
import { appHosts, autoLogin, hostMatches, isPublic, settle, signInState } from "./sign-in.mjs";

const ALLOW_PRIVATE = process.env.CAPTURE_ALLOW_PRIVATE === "1";
const MAX_SESSIONS = Number(process.env.LIVE_MAX_SESSIONS ?? 4);
const IDLE_MS = Number(process.env.LIVE_IDLE_MS ?? 10 * 60_000);
const sessions = new Map();

const bad = (msg, status = 422) => Object.assign(new Error(msg), { status });
const hostsOf = (startUrl, allowedHosts) => appHosts(startUrl, allowedHosts);
const size = (v) => ({ width: Math.min(1920, Math.max(800, Math.round(v?.width ?? 1280))), height: Math.min(1200, Math.max(600, Math.round(v?.height ?? 800))) });

/** A context that reaches public addresses only and never downloads. */
async function newContext(getBrowser, viewport, storageState) {
  const ctx = await (await getBrowser()).newContext({
    ...(!ALLOW_PRIVATE && (await guardedContextOptions())),
    viewport,
    deviceScaleFactor: 1,
    acceptDownloads: false,
    locale: "en-US",
    ...(storageState && { storageState }),
  });
  await ctx.route("**/*", async (route) => {
    let u;
    try {
      u = new URL(route.request().url());
    } catch {
      return route.abort();
    }
    if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
    if (u.protocol !== "https:" && u.protocol !== "http:") return route.abort();
    if (!(await isPublic(u.hostname.replace(/^\[|\]$/g, "")))) return route.abort();
    return route.continue();
  });
  return ctx;
}

/** Only the connection's own hosts: cookies by domain, local storage by origin. */
export function keepHosts(state, hosts) {
  const ok = (h) => hostMatches(String(h).replace(/^\./, "").toLowerCase(), hosts) || hosts.some((p) => !p.startsWith("*.") && p.endsWith(`.${String(h).replace(/^\./, "").toLowerCase()}`));
  return {
    cookies: (state.cookies ?? []).filter((c) => ok(c.domain)),
    origins: (state.origins ?? []).filter((o) => {
      try {
        return hostMatches(new URL(o.origin).hostname, hosts);
      } catch {
        return false;
      }
    }),
  };
}

const signedInOn = async (page, hosts) => (await signInState(page, hosts)) === "in";

function wake(s) {
  for (const w of s.waiters) w();
  s.waiters.clear();
}

/** Stream a page: the screencast sends a frame whenever it paints; a screenshot gives the first one at once. */
async function attach(s, page) {
  if (s.cdp) await s.cdp.send("Page.stopScreencast").catch(() => {});
  await s.cdp?.detach().catch(() => {});
  s.page = page;
  const cdp = (s.cdp = await s.ctx.newCDPSession(page));
  cdp.on("Page.screencastFrame", ({ data, sessionId }) => {
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    if (s.page !== page) return;
    s.frame = { seq: ++s.seq, image: data, url: page.url(), title: s.title };
    wake(s);
  });
  page.on("framenavigated", (f) => {
    if (f === page.mainFrame()) page.title().then((t) => (s.title = t)).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 72, maxWidth: s.viewport.width, maxHeight: s.viewport.height, everyNthFrame: 1 });
  const shot = await page.screenshot({ type: "jpeg", quality: 72 }).catch(() => null);
  if (shot && s.page === page) {
    s.frame = { seq: ++s.seq, image: shot.toString("base64"), url: page.url(), title: s.title };
    wake(s);
  }
}

function get(id) {
  const s = sessions.get(String(id ?? ""));
  if (!s?.ctx) throw bad("This sign-in session has ended. Start again.", 404);
  s.lastSeen = Date.now();
  return s;
}

export async function liveStart(getBrowser, { id, startUrl, allowedHosts, viewport, session, credentials }) {
  if (!id || sessions.has(id)) throw bad("Bad session id.", 400);
  if (sessions.size >= MAX_SESSIONS) throw bad("Too many people are signing in to apps right now. Try again in a few minutes.", 503);
  const start = new URL(startUrl);
  if (start.protocol !== "https:" && !(ALLOW_PRIVATE && start.protocol === "http:")) throw bad("The app's address must start with https://.");
  const hosts = hostsOf(startUrl, allowedHosts);
  const vp = size(viewport);
  const s = { id, ctx: null, hosts, viewport: vp, page: null, cdp: null, stack: [], seq: 0, frame: null, title: "", waiters: new Set(), lastSeen: Date.now() + 3 * 60_000 };
  sessions.set(id, s); // holds the place while signing in
  try {
    // Out of sight first: is the session still good; if not, sign in with the saved sign-in.
    let known = null;
    if (session || credentials) known = await sessionCheck(getBrowser, { startUrl, allowedHosts, session, credentials, viewport });
    const ctx = await newContext(getBrowser, vp, known?.session ?? undefined);
    if (sessions.get(id) !== s) {
      await ctx.close().catch(() => {});
      throw bad("This sign-in session has ended. Start again.", 404);
    }
    s.ctx = ctx;
    // For capturing from the view: the page patches (on the app's own sites) and the files its pages load.
    s.files = recorder(60 * 1024 * 1024);
    try {
      await ctx.addInitScript(patchesFor(hosts));
    } catch {
      // Capturing isn't built on this server: signing in still works, and capturing says so.
    }
    // Sign-in pop-ups (some single sign-on flows open one): show the newest; back to the one before when it closes.
    ctx.on("page", (p) => {
      s.stack.push(p);
      s.files.watch(p);
      attach(s, p).catch(() => {});
      p.on("close", () => {
        s.stack = s.stack.filter((x) => x !== p);
        const prev = s.stack.at(-1);
        if (prev && s.page === p) attach(s, prev).catch(() => {});
      });
    });
    const page = await ctx.newPage();
    await page.goto(start.toString(), { waitUntil: "domcontentloaded", timeout: 30_000 }).catch((e) => {
      throw bad(`Couldn't open ${start.hostname}: ${String(e?.message ?? e).split("\n")[0].slice(0, 200)}`);
    });
    // Say "signed in" about the page the person is about to see, not about the check before it.
    const signedIn = known?.signedIn ? await signedInOn(page, hosts) : false;
    s.lastSeen = Date.now();
    return { ok: true, signedIn, autoSignedIn: !!known?.autoSignedIn, signInNote: known?.signInNote ?? "", session: known?.session ?? null };
  } catch (e) {
    await liveClose({ id });
    throw e;
  }
}

export async function liveFrame({ id, after = 0, wait = 15_000 }) {
  const s = get(id);
  if (!s.frame || s.frame.seq <= after) {
    await new Promise((/** @type {(v?: unknown) => void} */ r) => {
      const t = setTimeout(r, Math.min(25_000, Math.max(0, wait)));
      s.waiters.add(() => (clearTimeout(t), r()));
    });
  }
  const f = s.frame;
  return f ? { seq: f.seq, image: f.image, url: f.url, title: f.title, popup: s.stack.length > 1 } : { seq: 0, image: null, url: "", title: "", popup: false };
}

const BUTTONS = new Set(["left", "right", "middle"]);
export async function liveInput({ id, events = [] }) {
  const s = get(id);
  const page = s.page;
  const vp = s.viewport;
  const pt = (e) => [Math.min(vp.width - 1, Math.max(0, Number(e.x) || 0)), Math.min(vp.height - 1, Math.max(0, Number(e.y) || 0))];
  for (const e of events.slice(0, 200)) {
    try {
      if (e.t === "move") await page.mouse.move(...pt(e));
      else if (e.t === "down") await page.mouse.move(...pt(e)).then(() => page.mouse.down({ button: BUTTONS.has(e.button) ? e.button : "left", clickCount: Math.min(3, Number(e.count) || 1) }));
      else if (e.t === "up") await page.mouse.move(...pt(e)).then(() => page.mouse.up({ button: BUTTONS.has(e.button) ? e.button : "left", clickCount: Math.min(3, Number(e.count) || 1) }));
      else if (e.t === "wheel") await page.mouse.move(...pt(e)).then(() => page.mouse.wheel(Number(e.dx) || 0, Number(e.dy) || 0));
      else if (e.t === "keydown" && typeof e.key === "string" && e.key.length <= 24) await page.keyboard.down(e.key);
      else if (e.t === "keyup" && typeof e.key === "string" && e.key.length <= 24) await page.keyboard.up(e.key);
      else if (e.t === "text" && typeof e.text === "string") await page.keyboard.insertText(e.text.slice(0, 2000));
      else if (e.t === "back") await page.goBack({ timeout: 15_000 }).catch(() => {});
      else if (e.t === "reload") await page.reload({ timeout: 30_000 }).catch(() => {});
      else if (e.t === "home") await page.goto(page.url().startsWith("http") ? new URL(page.url()).origin : "about:blank").catch(() => {});
    } catch {
      // A key name the browser doesn't know (dead keys, IME), or a page that navigated mid-event: skip it.
    }
  }
  return { ok: true };
}

export async function liveFinish({ id, force = false }) {
  const s = get(id);
  // The sign-in may have ended in a pop-up; the app is in the first page.
  const main = s.stack[0] ?? s.page;
  await settle(main).catch(() => {});
  const signedIn = await signedInOn(main, s.hosts);
  // Still on a sign-in page: say so and keep the view open (the person may not be done), unless told to save anyway.
  if (!signedIn && !force) return { session: null, url: main.url(), signedIn: false };
  const session = keepHosts(await s.ctx.storageState(), s.hosts);
  const url = main.url();
  await liveClose({ id });
  return { session, url, signedIn };
}

/** The page on show, as it is: an open menu or dialog included. Only pages of the app, never a sign-in page. */
export async function liveCapture({ id }) {
  const s = get(id);
  const page = s.page;
  if ((await signInState(page, s.hosts)) === "out") return { signedIn: false, url: page.url() };
  await quiet(page, 400, 4000);
  const r = await serialize(page, s.files);
  s.lastSeen = Date.now();
  return { signedIn: true, ...r };
}

export async function liveClose({ id }) {
  const s = sessions.get(String(id ?? ""));
  if (!s) return { ok: true };
  sessions.delete(s.id);
  wake(s);
  await s.ctx?.close().catch(() => {});
  return { ok: true };
}

/** Is a saved session still signed in? Opens the start page with it; returns the refreshed session (sliding sessions stay alive). */
export async function sessionCheck(getBrowser, { startUrl, allowedHosts, session, viewport, credentials }) {
  const hosts = hostsOf(startUrl, allowedHosts);
  const ctx = await newContext(getBrowser, size(viewport), session ?? undefined);
  try {
    const page = await ctx.newPage();
    const start = new URL(startUrl).toString();
    await page.goto(start, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await settle(page);
    let signedIn = await signedInOn(page, hosts);
    // Signed out, with a saved sign-in: sign in by itself (only on the app's own https pages), then look again.
    let autoSignedIn = false;
    let signInNote = "";
    if (!signedIn && credentials) {
      const did = await autoLogin(page, credentials, hosts).catch((e) => [`error: ${e instanceof Error ? e.message : e}`]);
      await settle(page);
      if (!(await signedInOn(page, hosts))) {
        await page.goto(start, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => {});
        await settle(page);
      }
      signedIn = autoSignedIn = await signedInOn(page, hosts);
      signInNote = signedIn ? "" : did.length ? did.join(", ") : "no sign-in fields found";
    }
    return { signedIn, autoSignedIn, signInNote, url: page.url(), title: await page.title().catch(() => ""), session: signedIn ? keepHosts(await ctx.storageState(), hosts) : null };
  } finally {
    await ctx.close().catch(() => {});
  }
}

setInterval(() => {
  const now = Date.now();
  for (const s of sessions.values()) if (now - s.lastSeen > IDLE_MS) liveClose({ id: s.id });
}, 30_000).unref();
