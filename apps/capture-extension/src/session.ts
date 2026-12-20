/**
 * Capture sessions (service worker side): starting one (from the popup or a Carmia start page), the mode, pause,
 * simulations (groups), the captures taken so far with their step text, screenshots and thumbnails, resizing the
 * window, the organization's domain policy, site access, and ending (Finish or Cancel).
 *
 * The session lives in chrome.storage.local ("session"); every change goes through `mutate`, one at a time, so
 * captures saved in parallel don't overwrite each other's bookkeeping.
 */
import { syncSessionScripts } from "./session-scripts";
import { captureBlockedReason, isSafeImage, VIEWPORT_LIMITS } from "@carmia/capture";
import type { CaptureMode, Connection, RawCapture, Session, SessionCapture, SessionMessage, SimGroup, ToBar } from "./protocol";
import { isScreenshotMode } from "./protocol";
import { accessGranted, badge, hasAccess, hasAllSites, originOf, requestAccess } from "./siteAccess";

const VERSION = chrome.runtime.getManifest().version;
const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;

async function api<T>(conn: Connection, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(conn.server + path, { ...init, headers: { authorization: `Bearer ${conn.token}`, ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Carmia answered ${r.status}.`);
  return body as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

const newKey = () => crypto.randomUUID().slice(0, 12);
const groupName = (n: number) => `Simulation ${n}`;

/** Fill in what older or hand-made sessions lack. */
export function normalize(s: Session | undefined | null): Session | null {
  if (!s) return null;
  const key = s.activeGroup || s.groups?.[0]?.key || "";
  return {
    ...s,
    mode: s.mode ?? (s.clickToCapture === false ? "manual" : "click"),
    paused: s.paused ?? false,
    groups: s.groups?.length ? s.groups : [{ key, name: "" }],
    activeGroup: key,
    captures: s.captures ?? [],
    collectionViewport: s.collectionViewport ?? { width: 0, height: 0 },
    policy: s.policy ?? null,
  };
}

export const readSession = async () => normalize(await get<Session>("session"));

let queue: Promise<unknown> = Promise.resolve();
/** Change the session (one change at a time). Returns the new session, or null when there's none. */
export function mutate(fn: (s: Session) => void | Promise<void>): Promise<Session | null> {
  const run = queue.then(async () => {
    const s = await readSession();
    if (!s) return null;
    await fn(s);
    await chrome.storage.local.set({ session: s });
    return s;
  });
  queue = run.catch(() => {});
  return run;
}

/** Tell the bar (the session changed somewhere else, e.g. a capture from Chrome's shortcut). */
export async function pushStatus(s: Session | null, tabId = s?.tabId) {
  if (tabId !== undefined) await chrome.tabs.sendMessage(tabId, { type: "status", session: s } satisfies ToBar).catch(() => {});
}

/* ----------------------------------------------------------------------------- injection and site access */

let injectBar: (tabId: number) => Promise<void> = async () => {};
/** background.ts supplies how the bar is injected (it owns the content scripts). */
export function configureSession(opts: { inject: (tabId: number) => Promise<void> }) {
  injectBar = opts.inject;
}

/** Origins already asked about in this session (a sign-in page passed through isn't asked about twice). */
async function askedBefore(origin: string): Promise<boolean> {
  const asked = ((await chrome.storage.session.get("askedOrigins")).askedOrigins as string[] | undefined) ?? [];
  if (asked.includes(origin)) return true;
  await chrome.storage.session.set({ askedOrigins: [...asked, origin] });
  return false;
}

/**
 * The session's tab finished loading: show the bar if Carmia Capture may reach the site; otherwise ask for access
 * (once per site per session, and only if the tab stays there: sign-in redirects pass straight through).
 */
export async function onSessionTabLoaded(tabId: number, url: string | undefined, first = false) {
  const origin = originOf(url);
  if (!origin) return void (await badge(tabId, false));
  if (await hasAccess(origin)) {
    await badge(tabId, false);
    return injectBar(tabId);
  }
  await badge(tabId, true);
  const s = await readSession();
  if (captureBlockedReason(url!, s?.policy)) return; // not allowed anyway: don't ask
  if (!first) {
    await new Promise((r) => setTimeout(r, 1500));
    const now = await chrome.tabs.get(tabId).catch(() => null);
    if (originOf(now?.url) !== origin || (await readSession())?.tabId !== tabId) return;
    if (await askedBefore(origin)) return;
  } else await askedBefore(origin);
  await requestAccess(tabId, [origin], { reason: "start", all: s ? isScreenshotMode(s.mode) : false });
}

chrome.permissions.onAdded.addListener(async () => {
  const tabId = await accessGranted();
  const s = await readSession();
  if (tabId !== null && s?.tabId === tabId) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    await onSessionTabLoaded(tabId, tab?.url, true);
  }
});

/* ----------------------------------------------------------------------------- starting */

interface CollectionInfo {
  id: string;
  name: string;
  count: number;
  viewport: { width: number; height: number };
  groups: { key: string; name: string; count: number }[];
}

/** Start capturing a tab into a collection: the collection's simulations and size, and the organization's policy. */
export async function beginSession(opts: { tabId: number; collectionId: string; mode: CaptureMode; fromPage?: boolean; navigateTo?: string }): Promise<{ ok: boolean; error?: string }> {
  const conn = await get<Connection>("connection");
  if (!conn) return { ok: false, error: "Carmia Capture isn't connected. Select its icon in Chrome's toolbar and connect it first." };
  let col: CollectionInfo, me: { policy?: Session["policy"] };
  try {
    [col, me] = await Promise.all([api<CollectionInfo>(conn, `/api/captures/collections/${encodeURIComponent(opts.collectionId)}`), api<{ policy?: Session["policy"] }>(conn, "/api/captures/session")]);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't reach Carmia." };
  }
  const policy = me.policy ?? null;
  if (opts.navigateTo) {
    const blocked = captureBlockedReason(opts.navigateTo, policy);
    if (blocked) return { ok: false, error: blocked };
  }
  const first: SimGroup = { key: newKey(), name: groupName(col.groups.filter((g) => g.key || g.name).length + 1) };
  const session: Session = {
    tabId: opts.tabId,
    collectionId: col.id,
    collectionName: col.name,
    count: col.count,
    mode: opts.mode,
    paused: false,
    fromPage: opts.fromPage,
    groups: [first],
    activeGroup: first.key,
    captures: [],
    collectionViewport: col.viewport,
    policy,
    startedAt: new Date().toISOString(),
  };
  await chrome.storage.session.remove(["askedOrigins"]);
  await clearThumbs();
  await chrome.storage.local.set({ session });
  // Page patches and header rules must be in place before the app's next page load.
  await syncSessionScripts();
  if (opts.navigateTo) await chrome.tabs.update(opts.tabId, { url: opts.navigateTo });
  else {
    const tab = await chrome.tabs.get(opts.tabId).catch(() => null);
    await onSessionTabLoaded(opts.tabId, tab?.url, true);
  }
  return { ok: true };
}

/** A Carmia start page asked to capture: check it really is one, then turn that tab into the capture session. */
export async function pageStart(m: { collectionId: string; url: string; mode?: CaptureMode }, sender: chrome.runtime.MessageSender) {
  const conn = await get<Connection>("connection");
  if (!conn) return { ok: false, error: "Carmia Capture isn't connected. Select its icon in Chrome's toolbar and connect it first." };
  // The tab's URL, not sender.url: Carmia navigates in place (pushState), and sender.url keeps the page's first URL.
  const href = sender.tab?.url || sender.url;
  const from = href ? new URL(href) : null;
  const tabId = sender.tab?.id;
  if (!from || tabId === undefined || sender.frameId !== 0 || from.origin !== conn.server || !/^\/captures\/[^/]+\/capture\/?$/.test(from.pathname))
    return { ok: false, error: `Carmia Capture only starts from your connected Carmia (${conn.server}).` };
  let target: URL;
  try {
    target = new URL(m.url);
    if (!/^https?:$/.test(target.protocol)) throw new Error();
  } catch {
    return { ok: false, error: "Enter the address of the web app to capture, starting with https://." };
  }
  const mode: CaptureMode = m.mode && ["manual", "click", "screenshot", "click-screenshot"].includes(m.mode) ? m.mode : "click";
  const r = await beginSession({ tabId, collectionId: m.collectionId, mode, fromPage: true, navigateTo: target.href });
  if (!r.ok && /doesn't exist/.test(r.error ?? "")) return { ok: false, error: `This collection isn't in the Carmia account Carmia Capture is connected to (${conn.user?.email ?? conn.server}).` };
  return r;
}

/* ----------------------------------------------------------------------------- saving captures */

/** What a capture upload carries about the session (its simulation). */
export function uploadFields(s: Session) {
  const g = s.groups.find((x) => x.key === s.activeGroup);
  return { groupKey: s.activeGroup, groupName: g?.name ?? "" };
}

/** Why this page can't be captured under the organization's policy, or null. */
export const blockedReason = (s: Session, url: string) => captureBlockedReason(url, s.policy);

/** A capture was saved: add it to the session's list. */
export async function recordCapture(r: { id: string; position: number; count: number; kind?: "web" | "image"; clicked?: string | null }, raw: { ref?: string; url: string; title: string }) {
  return mutate((s) => {
    s.count = r.count;
    s.captures.push({ id: r.id, ref: raw.ref ?? r.id, position: r.position, kind: r.kind ?? "web", groupKey: s.activeGroup, title: raw.title, url: raw.url, stepText: "", stepType: "tooltip", clicked: r.clicked ?? null } satisfies SessionCapture);
  });
}

/* ----------------------------------------------------------------------------- screenshots and thumbnails */

/** Pictures just taken, waiting to be saved (screenshot captures), by the bar's ref. */
const grabs = new Map<string, string>();

async function grabVisible(windowId: number): Promise<string> {
  try {
    return await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  } catch (e) {
    // Chrome allows two pictures a second.
    if (/MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota/i.test(String(e))) {
      await new Promise((r) => setTimeout(r, 600));
      return chrome.tabs.captureVisibleTab(windowId, { format: "png" });
    }
    throw e;
  }
}

async function thumbnail(dataUrl: string): Promise<string> {
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const w = 320, h = Math.max(1, Math.round((bmp.height / bmp.width) * w));
  const c = new OffscreenCanvas(w, h);
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  const blob = await c.convertToBlob({ type: "image/jpeg", quality: 0.72 });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const THUMBS = "thumbs";
async function clearThumbs() {
  const all = await chrome.storage.session.get(null);
  await chrome.storage.session.remove(Object.keys(all).filter((k) => k.startsWith(`${THUMBS}:`)));
  grabs.clear();
}

/** Picture of the visible tab, for a thumbnail (and, for a screenshot, kept to be saved). */
async function grab(tabId: number, ref: string, full: boolean): Promise<{ ok: boolean; error?: string; needAccess?: boolean }> {
  const tab = await chrome.tabs.get(tabId);
  try {
    const png = await grabVisible(tab.windowId);
    if (full) grabs.set(ref, png);
    await chrome.storage.session.set({ [`${THUMBS}:${ref}`]: await thumbnail(png) }).catch(() => {});
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const needAccess = /all_urls|activeTab|permission/i.test(msg);
    if (!full) await mutate((s) => void (s.thumbs = false));
    return { ok: false, needAccess, error: needAccess ? "Screenshots need access to all sites. Chrome only lets an extension take pictures of a tab with that access." : `Unable to take a screenshot (${msg.slice(0, 120)}).` };
  }
}

async function sha256(buf: ArrayBuffer) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Save a screenshot capture: the picture as a capture file, then the capture (kind "image"). */
async function saveScreenshot(m: Extract<SessionMessage, { type: "save-screenshot" }>, s: Session) {
  const conn = await get<Connection>("connection");
  const png = grabs.get(m.ref);
  grabs.delete(m.ref);
  if (!conn || !png) return { ok: false, error: "That screenshot wasn't taken. Try again." };
  const blocked = blockedReason(s, m.url);
  if (blocked) return { ok: false, error: blocked };
  const blob = await (await fetch(png)).blob();
  const buf = await blob.arrayBuffer();
  const sha = await sha256(buf);
  const mime = isSafeImage(blob.type) ? blob.type : "image/png";
  try {
    const { missing } = await api<{ missing: string[] }>(conn, "/api/captures/assets/check", json("POST", { sha256: [sha] }));
    if (missing.includes(sha)) await api(conn, `/api/captures/assets/${sha}`, { method: "PUT", headers: { "content-type": mime }, body: buf });
    const body = { format: "cf-capture/1", kind: "image", image: { sha256: sha, mime }, url: m.url, title: m.title, viewport: m.viewport, click: m.click, capturedAt: new Date().toISOString(), extension: VERSION, ...uploadFields(s) };
    const r = await api<{ id: string; position: number; count: number }>(conn, `/api/captures/collections/${s.collectionId}/captures`, json("POST", body));
    const session = await recordCapture({ ...r, kind: "image" }, { ref: m.ref, url: m.url, title: m.title });
    return { ok: true, count: r.count, session };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "That screenshot didn't save." };
  }
}

/* ----------------------------------------------------------------------------- ending */

async function end(s: Session, opts: { toCollection: boolean }) {
  await chrome.storage.local.remove("session");
  await clearThumbs();
  await badge(s.tabId, false);
  const conn = await get<Connection>("connection");
  if (!conn || !opts.toCollection) return;
  const url = `${conn.server}/captures/${s.collectionId}`;
  // Started from a Carmia page: bring that tab back to the collection (an assistant keeps its tab).
  if (s.fromPage) await chrome.tabs.update(s.tabId, { url });
  else await chrome.tabs.create({ url, index: (await chrome.tabs.get(s.tabId).catch(() => null))?.index });
}

/* ----------------------------------------------------------------------------- messages */

type Sender = chrome.runtime.MessageSender;
const fail = (error: string) => ({ ok: false, error });

/**
 * Session messages from the bar and the popup. Returns undefined for messages it doesn't handle (background.ts
 * handles those), and checks that bar messages come from the session's own tab.
 */
export async function handleSessionMessage(m: { type: string }, sender: Sender): Promise<unknown> {
  const msg = m as SessionMessage | { type: "session" } | { type: "set-click-to-capture"; on: boolean } | { type: "finish" } | { type: "page-start"; collectionId: string; url: string; mode?: CaptureMode };
  if (msg.type === "page-start") return pageStart(msg, sender);
  if (msg.type === "start") {
    // Only Carmia Capture's own pages (the popup) start sessions this way; web pages use page-start.
    if (!sender.url?.startsWith(chrome.runtime.getURL(""))) return fail("Start from Carmia Capture's popup.");
    const r = await beginSession({ tabId: msg.tabId, collectionId: msg.collectionId, mode: msg.mode });
    return r;
  }
  const s = await readSession();
  const fromTab = sender.tab?.id;
  // Carmia Capture's own pages (the popup) may act on the session too; web pages only from the captured tab.
  if (msg.type === "session") return fromTab !== undefined && fromTab === s?.tabId ? s : null;
  const known = ["set-click-to-capture", "finish", "set-mode", "pause", "grab", "save-screenshot", "thumbs", "update-capture", "delete-capture", "new-group", "rename-groups", "cancel", "resize", "session-flag", "request-access"];
  if (!known.includes(msg.type)) return undefined;
  if (!s) return fail("No capture session is running.");
  const ownPage = !!sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!ownPage && fromTab !== s.tabId) return fail("This tab isn't being captured.");
  const conn = await get<Connection>("connection");

  switch (msg.type) {
    case "set-click-to-capture":
      return mutate((x) => void (x.mode = msg.on ? "click" : "manual"));
    case "set-mode":
      return mutate((x) => {
        x.mode = msg.mode;
        x.paused = false;
      });
    case "pause":
      return mutate((x) => void (x.paused = msg.paused));
    case "grab":
      return grab(s.tabId, msg.ref, msg.full);
    case "save-screenshot":
      return saveScreenshot(msg, s);
    case "thumbs": {
      const keys = msg.refs.slice(0, 400).map((r) => `${THUMBS}:${r}`);
      const got = await chrome.storage.session.get(keys);
      return Object.fromEntries(Object.entries(got).map(([k, v]) => [k.slice(THUMBS.length + 1), v]));
    }
    case "update-capture": {
      if (!conn) return fail("Carmia Capture isn't connected.");
      const patch: Record<string, string> = {};
      if (typeof msg.stepText === "string") patch.stepText = msg.stepText.slice(0, 2000);
      if (msg.stepType) patch.stepType = msg.stepType;
      try {
        await api(conn, `/api/captures/${encodeURIComponent(msg.id)}`, json("PATCH", patch));
      } catch (e) {
        return fail(e instanceof Error ? e.message : "That step didn't save.");
      }
      return mutate((x) => {
        const c = x.captures.find((c) => c.id === msg.id);
        if (c) Object.assign(c, patch);
      });
    }
    case "delete-capture": {
      if (!conn) return fail("Carmia Capture isn't connected.");
      let count: number;
      try {
        ({ count } = await api<{ count: number }>(conn, `/api/captures/${encodeURIComponent(msg.id)}`, { method: "DELETE" }));
      } catch (e) {
        return fail(e instanceof Error ? e.message : "That capture wasn't deleted.");
      }
      return mutate(async (x) => {
        const gone = x.captures.find((c) => c.id === msg.id);
        x.captures = x.captures.filter((c) => c.id !== msg.id);
        // Screens after it moved up one.
        if (gone) for (const c of x.captures) if (c.position > gone.position) c.position--;
        x.count = count;
        if (gone) await chrome.storage.session.remove(`${THUMBS}:${gone.ref}`);
      });
    }
    case "new-group":
      return mutate((x) => {
        const key = newKey();
        const name = msg.name.trim().slice(0, 120) || groupName(x.groups.length + 1);
        // An empty simulation the person moves on from is dropped.
        x.groups = x.groups.filter((g) => g.key !== x.activeGroup || x.captures.some((c) => c.groupKey === g.key));
        x.groups.push({ key, name });
        x.activeGroup = key;
      });
    case "rename-groups": {
      if (!conn) return fail("Carmia Capture isn't connected.");
      const groups = msg.groups.filter((g) => g.name.trim()).map((g) => ({ key: g.key, name: g.name.trim().slice(0, 120) }));
      try {
        await api(conn, `/api/captures/collections/${s.collectionId}`, json("PATCH", { groups }));
      } catch (e) {
        return fail(e instanceof Error ? e.message : "The simulations weren't renamed.");
      }
      return mutate((x) => {
        for (const g of x.groups) g.name = groups.find((n) => n.key === g.key)?.name ?? g.name;
      });
    }
    case "finish":
      await end(s, { toCollection: true });
      await pushStatus(null, s.tabId);
      return { ok: true };
    case "cancel":
      await end(s, { toCollection: false });
      await pushStatus(null, s.tabId);
      return { ok: true };
    case "resize":
      return resize(s.tabId, msg);
    case "session-flag":
      return mutate((x) => {
        if (msg.flag === "resizeOffered") x.resizeOffered = true;
        else if (msg.flag === "hintDismissed") x.hintDismissed = true;
        else if (msg.flag === "nudged" && msg.value) x.nudged = [...new Set([...(x.nudged ?? []), msg.value])];
        else if (msg.flag === "dismissed" && msg.value) x.dismissed = [...new Set([...(x.dismissed ?? []), msg.value])];
      });
    case "request-access": {
      const tab = await chrome.tabs.get(s.tabId).catch(() => null);
      const origins = msg.origins?.length ? msg.origins : [originOf(tab?.url)].filter((o): o is string => !!o);
      if (msg.all && (await hasAllSites())) return { ok: true, granted: true };
      await requestAccess(s.tabId, origins, { all: msg.all, reason: msg.origins?.length ? "files" : msg.all ? "screenshots" : "start" });
      return { ok: true };
    }
  }
  return undefined;
}

/**
 * Resize the window so the tab's page area is width × height (Chrome's own toolbars and borders added on). The bar
 * measures the result and asks again if Chrome's chrome isn't what it seemed (zoom, a docked panel).
 */
async function resize(tabId: number, m: Extract<SessionMessage, { type: "resize" }>) {
  const L = VIEWPORT_LIMITS;
  const w = Math.round(m.width), h = Math.round(m.height);
  if (!(w >= L.minWidth && w <= L.maxWidth && h >= L.minHeight && h <= L.maxHeight)) return fail(`Choose a size from ${L.minWidth}×${L.minHeight} to ${L.maxWidth}×${L.maxHeight}.`);
  const tab = await chrome.tabs.get(tabId);
  let win = await chrome.windows.get(tab.windowId);
  if (win.state !== "normal") win = await chrome.windows.update(win.id!, { state: "normal" });
  const extraW = Math.max(0, (win.width ?? m.inner.width) - m.inner.width);
  const extraH = Math.max(0, (win.height ?? m.inner.height) - m.inner.height);
  const width = w + extraW, height = h + extraH;
  // Keep the window on the screen (Chrome refuses a window mostly off it): move it up and left if it would overflow.
  const pos: { left?: number; top?: number } = {};
  const sc = m.screen;
  if (sc && win.left !== undefined && win.top !== undefined) {
    if (win.left + width > sc.left + sc.width) pos.left = Math.max(sc.left, sc.left + sc.width - width);
    if (win.top + height > sc.top + sc.height) pos.top = Math.max(sc.top, sc.top + sc.height - height);
  }
  try {
    await chrome.windows.update(win.id!, { width, height, ...pos });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Chrome couldn't resize the window.");
  }
  return { ok: true };
}

