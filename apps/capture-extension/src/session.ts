/**
 * Capture sessions (service worker side): starting one (from the popup or a Carmia start page), the mode, pause,
 * the captures taken so far, screenshots and thumbnails, resizing the
 * window, the organization's domain policy, site access, and ending (Finish or Cancel).
 *
 * The session lives in chrome.storage.local ("session"). Starting, changing and ending it happen one at a time
 * (`inTurn`), and a change only applies to the session it was meant for (`mutate`): captures saved in parallel don't
 * overwrite each other's bookkeeping, and one that's still being recorded can't bring back a session that has ended.
 */
import { errorText, note } from "./activity-log";
import { api, RefusedError, SignedOutError } from "./api";
import { clearWaiting, dropWaiting, keepWaiting, readWaiting, waitingKeys, type WaitingCapture } from "./waiting";
import { addSessionOrigin, syncSessionScripts } from "./session-scripts";
import { captureBlockedReason, isSafeImage, VIEWPORT_LIMITS } from "@carmia/capture";
import type { CaptureMode, CaptureResult, Connection, OpenTab, RecaptureItem, Session, SessionCapture, SessionMessage, ToBar } from "./protocol";
import { isScreenshotMode } from "./protocol";
import { checkForUpdate } from "./update";
import { accessGranted, badge, hasAccess, hasAllSites, offLimits, originOf, requestAccess } from "./siteAccess";
import { rememberTab } from "./follow";

const VERSION = chrome.runtime.getManifest().version;
const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

/** Fill in what older or hand-made sessions lack. */
export function normalize(s: Session | undefined | null): Session | null {
  if (!s) return null;
  return {
    ...s,
    mode: s.mode ?? (s.clickToCapture === false ? "manual" : "click"),
    paused: s.paused ?? false,
    captures: s.captures ?? [],
    collectionViewport: s.collectionViewport ?? { width: 0, height: 0 },
    policy: s.policy ?? null,
  };
}

export const readSession = async () => normalize(await get<Session>("session"));

let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => {});
  return run;
}
/** The session running now, if it's still this one. */
const still = async (of: Session) => {
  const s = await readSession();
  return s && s.startedAt === of.startedAt ? s : null;
};
/** Change this session. Returns it as it is now, or null when it has ended (also if another one has started since). */
function mutate(of: Session, fn: (s: Session) => void | Promise<void>): Promise<Session | null> {
  return inTurn(async () => {
    const s = await still(of);
    if (!s) return null;
    await fn(s);
    await chrome.storage.local.set({ session: s });
    return s;
  });
}
/** End this session, after any change that's under way. One that started since stays. */
export const dropSession = (of: Session) => inTurn(async () => void ((await still(of)) && (await chrome.storage.local.remove("session"))));

/** Tell the bar (the session changed somewhere else, e.g. a capture from Chrome's shortcut). */
async function pushStatus(s: Session | null, tabId = s?.tabId) {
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
  note("No access to this site yet", { site: origin }, "warn");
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
  if (s?.thumbs === false && (await hasAllSites())) await pushStatus(await mutate(s, (x) => void delete x.thumbs));
  if (tabId !== null && s?.tabId === tabId) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    note("Site access given", { site: originOf(tab?.url) });
    await onSessionTabLoaded(tabId, tab?.url, true);
  }
});

/* ----------------------------------------------------------------------------- starting */

interface CollectionInfo {
  id: string;
  name: string;
  count: number;
  viewport: { width: number; height: number };
  /** Asked for with ?recapture=: the screens to take again. */
  recapture?: RecaptureItem[];
}

/** Start capturing a tab into a collection: the collection's size and the organization's policy. */
async function beginSession(opts: { tabId: number; collectionId: string; mode: CaptureMode; fromPage?: boolean; navigateTo?: string; recapture?: string }): Promise<{ ok: boolean; error?: string }> {
  void checkForUpdate(); // the six-hour cache keeps this cheap; the bar reads the answer
  const conn = await get<Connection>("connection");
  if (!conn) return { ok: false, error: "Carmia Capture isn't connected. Select its icon in Chrome's toolbar and connect it first." };
  let col: CollectionInfo, me: { policy?: Session["policy"] };
  try {
    [col, me] = await Promise.all([api<CollectionInfo>(conn, `/api/captures/collections/${encodeURIComponent(opts.collectionId)}${opts.recapture ? `?recapture=${encodeURIComponent(opts.recapture)}` : ""}`), api<{ policy?: Session["policy"] }>(conn, "/api/captures/session")]);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't reach Carmia." };
  }
  const policy = me.policy ?? null;
  const items = opts.recapture ? (col.recapture ?? []) : null;
  if (items && !items.length) return { ok: false, error: "Those screens aren't in this collection any more." };
  if (opts.navigateTo) {
    const blocked = captureBlockedReason(opts.navigateTo, policy);
    if (blocked) return { ok: false, error: blocked };
  }
  if (!opts.navigateTo) {
    // Say no now: a session on a page like this would have no bar, and look as if it were running.
    const why = offLimits((await chrome.tabs.get(opts.tabId).catch(() => null))?.url);
    if (why) {
      note("Didn't start: extensions can't work on this page", {}, "warn");
      return { ok: false, error: `${why} Open the app you want to capture, then start again.` };
    }
  }
  const session: Session = {
    tabId: opts.tabId,
    startTabId: opts.tabId,
    collectionId: col.id,
    collectionName: col.name,
    count: col.count,
    mode: opts.mode,
    paused: false,
    fromPage: opts.fromPage,
    captures: [],
    // Recapturing: offer each screen's own size, so the new screen matches the old one.
    collectionViewport: items ? items[0]!.viewport : col.viewport,
    policy,
    ...(items ? { recapture: { items, index: 0, done: [], skipped: [] } } : {}),
    startedAt: new Date().toISOString(),
  };
  await inTurn(async () => {
    await chrome.storage.session.remove(["askedOrigins"]);
    await clearThumbs();
    await clearWaiting();
    await chrome.storage.local.set({ session });
  });
  note("Capture session started", { mode: opts.mode, from: opts.fromPage ? "Carmia" : "popup", site: opts.navigateTo ? originOf(opts.navigateTo) : undefined, recapturing: items?.length, policy: policy ? "yes" : undefined });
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
async function pageStart(m: { collectionId: string; url: string; mode?: CaptureMode; recapture?: string }, sender: chrome.runtime.MessageSender) {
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
  const recapture = typeof m.recapture === "string" && /^[\w,-]{1,4000}$/.test(m.recapture) ? m.recapture : undefined;
  const r = await beginSession({ tabId, collectionId: m.collectionId, mode, fromPage: true, navigateTo: target.href, recapture });
  if (!r.ok && /doesn't exist/.test(r.error ?? "")) return { ok: false, error: `This collection isn't in the Carmia account Carmia Capture is connected to (${conn.user?.email ?? conn.server}).` };
  return r;
}

/* ----------------------------------------------------------------------------- saving captures */

/** Recapture upload's answer. */
interface RecaptureAnswer {
  id: string;
  position: number;
  edits: { total: number; carried: number; lost: unknown[] };
}

/** Where the next capture goes: a new screen in the collection, or the screen being recaptured. */
export function uploadTarget(s: Session): { path: string; item: RecaptureItem | null } | { error: string } {
  const r = s.recapture;
  if (!r) return { path: `/api/captures/collections/${s.collectionId}/captures`, item: null };
  const item = r.items[r.index];
  if (!item) return { error: r.items.length === 1 ? "This screen is recaptured. Select Finish to compare it in Carmia." : "Every screen is done. Select Finish to compare them in Carmia." };
  return { path: `/api/captures/${encodeURIComponent(item.id)}/recapture`, item };
}

/** A recapture was saved: move on to the next screen (and its size). */
async function recordRecapture(of: Session, item: RecaptureItem, a: RecaptureAnswer): Promise<{ session: Session | null; recaptured: NonNullable<CaptureResult["recaptured"]> }> {
  const recaptured = { position: item.position, carried: a.edits.carried, total: a.edits.total, lost: a.edits.lost.length };
  const session = await mutate(of, (s) => {
    const r = s.recapture;
    if (!r || r.items[r.index]?.id !== item.id) return;
    r.done = [...r.done.filter((d) => d.id !== item.id), { id: item.id, ...recaptured }];
    r.index++;
    const next = r.items[r.index];
    if (next) s.collectionViewport = next.viewport;
  });
  return { session, recaptured };
}

type NewCapture = { id: string; position: number; count: number; kind?: "web" | "image"; clicked?: string | null };

/**
 * A capture didn't save. When that's because the collection was deleted in Carmia, keep the capture and mark the
 * session: the bar asks where it should go. Otherwise, what to say.
 */
export async function notSaved(e: unknown, s: Session, sent: WaitingCapture | null, otherwise: string) {
  if (sent && !s.recapture && e instanceof RefusedError && e.status === 404) {
    let waiting = 0;
    const session = await mutate(s, async (x) => {
      waiting = await keepWaiting(sent).catch(() => 0);
      if (waiting) x.gone = { ...x.gone, waiting };
    });
    if (waiting) {
      note("The collection was deleted in Carmia; the capture is kept", { waiting }, "warn");
      return { ok: false, gone: true, session: session ?? undefined };
    }
  }
  return { ok: false, signedOut: e instanceof SignedOutError, error: e instanceof Error ? e.message : otherwise };
}

/** The collection is gone: go on in another one (null: a new one with the same name), and save what waited there. */
async function moveToCollection(conn: Connection, s: Session, id: string | null) {
  try {
    id ??= s.gone?.to ?? null; // trying again: not another new collection
    if (!id) {
      const tab = await chrome.tabs.get(s.tabId).catch(() => null);
      id = (await api<{ id: string }>(conn, "/api/captures/collections", json("POST", { name: s.collectionName, appUrl: tab?.url, viewport: s.collectionViewport }))).id;
    }
    const col = await api<CollectionInfo>(conn, `/api/captures/collections/${encodeURIComponent(id)}`);
    // The old collection's captures went with it, so the session's list starts again.
    await mutate(s, (x) => {
      Object.assign(x, { collectionId: col.id, collectionName: col.name, count: col.count, collectionViewport: col.viewport, captures: [] });
      if (x.gone) x.gone.to = col.id;
    });
    await clearThumbs();
    let saved = 0;
    for (const key of await waitingKeys()) {
      const c = await readWaiting(key);
      if (c) {
        const r = await api<NewCapture>(conn, `/api/captures/collections/${col.id}/captures`, { method: "POST", headers: c.headers, body: c.body });
        await recordCapture(s, r, c.shown);
        saved++;
      }
      await dropWaiting(key);
      await mutate(s, (x) => void (x.gone &&= { ...x.gone, waiting: Math.max(0, x.gone.waiting - 1) }));
    }
    const session = await mutate(s, (x) => void delete x.gone);
    note("Went on in another collection", { saved });
    return { ok: true, saved, session };
  } catch (e) {
    return { ok: false, signedOut: e instanceof SignedOutError, error: e instanceof Error ? e.message : "Couldn't reach Carmia." };
  }
}

/** Save to wherever the session sends captures: a new screen, or the one being recaptured. */
export async function uploadCapture(conn: Connection, s: Session, init: RequestInit) {
  const t = uploadTarget(s);
  if ("error" in t) throw new Error(t.error);
  if (!t.item) return { kind: "new" as const, r: await api<NewCapture>(conn, t.path, init) };
  const a = await api<RecaptureAnswer>(conn, t.path, init);
  return { kind: "recapture" as const, ...(await recordRecapture(s, t.item, a)) };
}

/** Why this page can't be captured under the organization's policy, or null. */
export const blockedReason = (s: Session, url: string) => captureBlockedReason(url, s.policy);

/** A capture was saved: add it to its session's list. */
export async function recordCapture(of: Session, r: { id: string; position: number; count: number; kind?: "web" | "image"; clicked?: string | null }, raw: { ref?: string; url: string; title: string }) {
  return mutate(of, (s) => {
    s.count = r.count;
    s.captures.push({ id: r.id, ref: raw.ref ?? r.id, position: r.position, kind: r.kind ?? "web", title: raw.title, url: raw.url, clicked: r.clicked ?? null } satisfies SessionCapture);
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

/** A picture of the tab at this width (never enlarged), as JPEG in base64. */
async function shrink(bmp: ImageBitmap, width: number, quality: number): Promise<string> {
  const w = Math.min(width, bmp.width), h = Math.max(1, Math.round((bmp.height / bmp.width) * w));
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext("2d")!;
  g.imageSmoothingQuality = "high"; // the default turns small text to mush
  g.drawImage(bmp, 0, 0, w, h);
  const blob = await c.convertToBlob({ type: "image/jpeg", quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** For the list, and for looking at one closely. In the browser's memory only, gone when the session ends. */
const THUMBS = "thumbs", PREVIEWS = "preview", SHOTS = "previewOrder";
async function clearThumbs() {
  const all = await chrome.storage.session.get(null);
  await chrome.storage.session.remove(Object.keys(all).filter((k) => k.startsWith(`${THUMBS}:`) || k.startsWith(`${PREVIEWS}:`) || k === SHOTS));
  grabs.clear();
}

/** Keep both sizes. Chrome allows an extension 10 MB here, so when it's full the oldest large ones go (their small ones stay). */
async function keepPictures(ref: string, png: string) {
  const bmp = await createImageBitmap(await (await fetch(png)).blob());
  await chrome.storage.session.set({ [`${THUMBS}:${ref}`]: await shrink(bmp, 480, 0.85) }).catch(() => {});
  const large = await shrink(bmp, 1920, 0.88);
  bmp.close();
  let order = ((await chrome.storage.session.get(SHOTS))[SHOTS] as string[] | undefined) ?? [];
  for (;;) {
    try {
      await chrome.storage.session.set({ [`${PREVIEWS}:${ref}`]: large, [SHOTS]: [...order.filter((r) => r !== ref), ref] });
      return;
    } catch {
      if (!order.length) return;
      const drop = order.slice(0, Math.max(1, Math.ceil(order.length / 4)));
      await chrome.storage.session.remove(drop.map((r) => `${PREVIEWS}:${r}`));
      order = order.slice(drop.length);
    }
  }
}

/** Picture of the visible tab, for a thumbnail (and, for a screenshot, kept to be saved). */
async function grab(s: Session, ref: string, full: boolean): Promise<{ ok: boolean; error?: string; needAccess?: boolean }> {
  const tab = await chrome.tabs.get(s.tabId);
  try {
    const png = await grabVisible(tab.windowId);
    if (full) grabs.set(ref, png);
    if (s.thumbs === false) await mutate(s, (x) => void delete x.thumbs);
    await keepPictures(ref, png).catch((e) => note("Couldn't keep a preview", { error: errorText(e) }, "warn"));
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!full) note("No thumbnail: Chrome didn't allow a picture of the tab", { error: errorText(e) }, "warn");
    const needAccess = /all_urls|activeTab|permission/i.test(msg);
    // Without access every one would be refused, so stop hiding the bar for them. Anything else (a page on its way
    // out, a tab being dragged) is about this picture only.
    if (!full && needAccess && !(await hasAllSites())) await mutate(s, (x) => void (x.thumbs = false));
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
  let sent: WaitingCapture | null = null;
  try {
    const { missing } = await api<{ missing: string[] }>(conn, "/api/captures/assets/check", json("POST", { sha256: [sha] }));
    if (missing.includes(sha)) await api(conn, `/api/captures/assets/${sha}`, { method: "PUT", headers: { "content-type": mime }, body: buf });
    const body = { format: "cf-capture/1", kind: "image", image: { sha256: sha, mime }, url: m.url, title: m.title, viewport: m.viewport, click: m.click, capturedAt: new Date().toISOString(), extension: VERSION };
    const init = json("POST", body);
    sent = { body: init.body as string, headers: init.headers as Record<string, string>, shown: { ref: m.ref, url: m.url, title: m.title } };
    const up = await uploadCapture(conn, s, init);
    if (up.kind === "recapture") return { ok: true, session: up.session ?? undefined, recaptured: up.recaptured };
    const session = await recordCapture(s, { ...up.r, kind: "image" }, { ref: m.ref, url: m.url, title: m.title });
    note("Screenshot captured", { site: originOf(m.url), kb: Math.round(buf.byteLength / 1024) });
    return { ok: true, count: up.r.count, session };
  } catch (e) {
    return notSaved(e, s, sent, "That screenshot didn't save.");
  }
}

/** Open a screen's page in the captured tab (recapture), if the organization allows that site. */
async function goTo(s: Session, url: string) {
  if (!/^https?:/.test(url) || captureBlockedReason(url, s.policy)) return;
  await chrome.tabs.update(s.tabId, { url }).catch(() => {});
}

/* ----------------------------------------------------------------------------- moving to another tab */

/** Tabs capturing could go on in: every window's, the captured one's window first. */
async function openTabs(s: Session): Promise<OpenTab[]> {
  const all = await chrome.tabs.query({ windowType: "normal" });
  const here = all.find((t) => t.id === s.tabId);
  return all
    .filter((t) => t.id !== undefined && t.incognito === (here?.incognito ?? false) && /^https?:/.test(t.url ?? ""))
    .sort((a, b) => Number(b.windowId === here?.windowId) - Number(a.windowId === here?.windowId) || a.windowId - b.windowId || a.index - b.index)
    .map((t) => ({ id: t.id!, title: (t.title || t.url!).slice(0, 120), host: new URL(t.url!).host, current: t.id === s.tabId, why: offLimits(t.url) ?? captureBlockedReason(t.url!, s.policy) ?? undefined }));
}

/** Bring a tab, and its window, to the front. */
async function showTab(tabId: number) {
  const t = await chrome.tabs.update(tabId, { active: true }).catch(() => null);
  if (t?.windowId !== undefined) await chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
}

/** Go on capturing in another tab. The captures, the mode and the collection stay; the bar moves. */
export async function moveToTab(tabId: number): Promise<{ ok: boolean; error?: string }> {
  const s = await readSession();
  if (!s) return { ok: false, error: "No capture session is running." };
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab) return { ok: false, error: "That tab is closed." };
  const why = offLimits(tab.url) ?? captureBlockedReason(tab.url!, s.policy);
  if (why) return { ok: false, error: why };
  const from = s.tabId;
  if (from !== tabId) {
    // The site first, so its next page load has the helpers; then the bar leaves the old tab before the new one gets it.
    await addSessionOrigin(tab.url!);
    await pushStatus(null, from);
    await badge(from, false);
    await rememberTab(from, tabId); // closing the new tab comes back here
    await mutate(s, (x) => void (x.tabId = tabId));
    note("Moved to another tab", { site: originOf(tab.url) });
  }
  await showTab(tabId);
  await onSessionTabLoaded(tabId, tab.url, true);
  return { ok: true };
}

/* ----------------------------------------------------------------------------- ending */

async function end(s: Session, opts: { toCollection: boolean }) {
  await dropSession(s);
  await clearThumbs();
  await clearWaiting();
  await badge(s.tabId, false);
  const conn = await get<Connection>("connection");
  if (!conn || !opts.toCollection) return;
  // A recapture session ends where its new screens are compared: one screen's compare page, or the collection's list.
  const done = s.recapture?.done ?? [];
  const url = s.gone ? `${conn.server}/captures` : `${conn.server}/captures/${s.collectionId}${done.length === 1 ? `/${done[0]!.id}/recapture` : done.length ? "/recapture" : ""}`;
  // Started from a Carmia page: bring that tab back to the collection (an assistant keeps its tab).
  // Only that tab: capturing may have moved on to another one, which stays as it is.
  const start = s.startTabId ?? s.tabId;
  if (s.fromPage && (await chrome.tabs.get(start).catch(() => null))) await chrome.tabs.update(start, { url, active: true });
  else await chrome.tabs.create({ url, index: (await chrome.tabs.get(s.tabId).catch(() => null))?.index });
}

/* ----------------------------------------------------------------------------- messages */

type Sender = chrome.runtime.MessageSender;
const fail = (error: string) => ({ ok: false, error });

/**
 * Session messages from the bar and the popup. Returns undefined for messages it doesn't handle (background.ts
 * handles those), and checks that bar messages come from the session's own tab.
 */
/**
 * The capture shortcut people actually have: Chrome's command shortcut (Alt+Shift+C unless changed at
 * chrome://extensions/shortcuts). Ctrl+Shift+C isn't offered: Chrome keeps it for DevTools' element picker.
 */
async function captureShortcut(): Promise<string> {
  const c = (await chrome.commands.getAll().catch(() => [])).find((x) => x.name === "capture");
  return c?.shortcut ?? "";
}

export async function handleSessionMessage(m: { type: string }, sender: Sender): Promise<unknown> {
  const msg = m as SessionMessage | { type: "session" } | { type: "set-click-to-capture"; on: boolean } | { type: "finish" } | { type: "page-start"; collectionId: string; url: string; mode?: CaptureMode; recapture?: string };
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
  if ((m as { type: string }).type === "shortcut") return captureShortcut();
  if (msg.type === "session") return fromTab !== undefined && fromTab === s?.tabId ? s : null;
  const known = ["set-click-to-capture", "finish", "set-mode", "pause", "grab", "save-screenshot", "thumbs", "preview", "open-capture", "delete-capture", "cancel", "collections", "move-to-collection", "resize", "session-flag", "request-access", "recapture-skip", "recapture-goto", "tabs", "use-tab", "show-tab"];
  if (!known.includes(msg.type)) return undefined;
  if (!s) return fail("No capture session is running.");
  const ownPage = !!sender.url?.startsWith(chrome.runtime.getURL(""));
  if (!ownPage && fromTab !== s.tabId) return fail("This tab isn't being captured.");
  const conn = await get<Connection>("connection");

  switch (msg.type) {
    case "set-click-to-capture":
      return mutate(s, (x) => void (x.mode = msg.on ? "click" : "manual"));
    case "set-mode":
      return mutate(s, (x) => {
        x.mode = msg.mode;
        x.paused = false;
      });
    case "recapture-skip": {
      const after = await mutate(s, (x) => {
        const r = x.recapture;
        const item = r?.items[r.index];
        if (!r || !item) return;
        r.skipped = [...new Set([...r.skipped, item.id])];
        r.index++;
        const next = r.items[r.index];
        if (next) x.collectionViewport = next.viewport;
      });
      const next = after?.recapture?.items[after.recapture.index];
      if (next) await goTo(after!, next.url);
      return after;
    }
    case "recapture-goto": {
      const item = s.recapture?.items[s.recapture.index];
      if (!item) return fail("There's no screen left to recapture.");
      await goTo(s, item.url);
      return s;
    }
    case "tabs":
      return openTabs(s);
    case "use-tab":
      return moveToTab(msg.tabId);
    case "show-tab":
      await showTab(s.tabId);
      return { ok: true };
    case "pause":
      return mutate(s, (x) => void (x.paused = msg.paused));
    case "grab":
      return grab(s, msg.ref, msg.full);
    case "save-screenshot":
      return saveScreenshot(msg, s);
    case "thumbs": {
      const keys = msg.refs.slice(0, 400).map((r) => `${THUMBS}:${r}`);
      const got = await chrome.storage.session.get(keys);
      return Object.fromEntries(Object.entries(got).map(([k, v]) => [k.slice(THUMBS.length + 1), v]));
    }
    case "preview": {
      const key = `${PREVIEWS}:${msg.ref}`;
      return ((await chrome.storage.session.get(key))[key] as string | undefined) ?? null;
    }
    case "open-capture": {
      // The capture itself, in Carmia, in a tab of its own beside this one. Capturing goes on here.
      const c = s.captures.find((x) => x.id === msg.id);
      if (!c || !conn) return fail("That capture isn't in this session any more.");
      const from = await chrome.tabs.get(s.tabId).catch(() => null);
      await chrome.tabs.create({ url: `${conn.server}/captures/${encodeURIComponent(s.collectionId)}/${encodeURIComponent(c.id)}`, index: from ? from.index + 1 : undefined, windowId: from?.windowId });
      return { ok: true };
    }
    case "delete-capture": {
      if (!conn) return fail("Carmia Capture isn't connected.");
      let count: number;
      try {
        ({ count } = await api<{ count: number }>(conn, `/api/captures/${encodeURIComponent(msg.id)}`, { method: "DELETE" }));
      } catch (e) {
        return fail(e instanceof Error ? e.message : "That capture wasn't deleted.");
      }
      return mutate(s, async (x) => {
        const gone = x.captures.find((c) => c.id === msg.id);
        x.captures = x.captures.filter((c) => c.id !== msg.id);
        // Screens after it moved up one.
        if (gone) for (const c of x.captures) if (c.position > gone.position) c.position--;
        x.count = count;
        if (gone) await chrome.storage.session.remove([`${THUMBS}:${gone.ref}`, `${PREVIEWS}:${gone.ref}`]);
      });
    }
    case "finish":
      note("Capture session finished", { captured: s.captures.length, recaptured: s.recapture?.done.length, skipped: s.recapture?.skipped.length });
      await end(s, { toCollection: true });
      await pushStatus(null, s.tabId);
      return { ok: true };
    case "collections":
      if (!conn) return [];
      return (await api<{ collections: { id: string; name: string }[] }>(conn, "/api/captures/collections").catch(() => ({ collections: [] }))).collections.slice(0, 5).map((c) => ({ id: c.id, name: c.name }));
    case "move-to-collection":
      return conn ? moveToCollection(conn, s, msg.id) : fail("Carmia Capture isn't connected.");
    case "cancel":
      note("Capture session canceled", { captured: s.captures.length });
      await end(s, { toCollection: false });
      await pushStatus(null, s.tabId);
      return { ok: true };
    case "resize":
      return resize(s.tabId, msg);
    case "session-flag":
      return mutate(s, (x) => {
        if (msg.flag === "resizeOffered") x.resizeOffered = true;
        else if (msg.flag === "hintDismissed") x.hintDismissed = true;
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

