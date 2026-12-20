/**
 * Service worker: keeps the capture session, re-injects the bar after each page load, and saves
 * captures: fetches cross-origin stylesheets and every file the page uses (with the page's cookies,
 * through the extension's host permission), uploads the files Carmia doesn't have yet (by SHA-256),
 * then the capture itself.
 */
import { assetUrls, fillSheets, replaceUrls } from "@carmia/capture";
import type { CaptureResult, Connection, RawCapture, Session, ToBar, ToWorker } from "./protocol";
import { rewriteStates } from "./css-states";
import { CaptureLog, writeDebugBundle } from "./debug";
import { dataUrlBytes, forgetTab, onFidelityMessage, stitchFrames, type StitchLog } from "./fidelity";
import { returnFromPopup, watchPopups } from "./follow";
import { getFile, mentionedResources, watchResources } from "./resources";
import { absoluteCssUrls } from "./serialize";
import { injectFidelity, syncSessionScripts, watchSessionScripts } from "./session-scripts";
import { getSettings } from "./settings";

const sessionTab = async () => (await get<Session>("session"))?.tabId;
// Capture fidelity: the captured tab's files, page scripts for its sites, following its popups.
watchResources(sessionTab);
watchSessionScripts(sessionTab);
watchPopups();
const VERSION = chrome.runtime.getManifest().version;

const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;
const set = (key: string, value: unknown) => chrome.storage.local.set({ [key]: value });

export async function api<T>(conn: Connection, path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(conn.server + path, { ...init, headers: { authorization: `Bearer ${conn.token}`, ...(init.headers ?? {}) } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((body as { error?: string }).error ?? `Carmia answered ${r.status}.`);
  return body as T;
}

async function sha256(buf: ArrayBuffer) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Run fn over items, n at a time. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k]!);
    }
  }));
  return out;
}

async function gzip(text: string): Promise<Blob> {
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(s).blob();
}

async function save(raw: RawCapture, tabId: number): Promise<CaptureResult> {
  const conn = await get<Connection>("connection");
  const session = await get<Session>("session");
  if (!conn || !session) return { ok: false, error: "Connect to Carmia and start a capture session first." };
  const settings = await getSettings();
  const log = new CaptureLog();
  const fetchOpts = { corsCompat: settings.corsRedirectCompat };

  // 0. Cross-origin frames: their own captures, stitched in.
  const frames: StitchLog = { stitched: 0, timedOut: [], unknown: [] };
  await stitchFrames(tabId, raw, frames);
  log.add("frames", frames);
  log.add("page patches", raw.stats ?? []);
  const rawHtml = raw.html;

  // 1. Cross-origin stylesheets, read here instead.
  let html = raw.html;
  if (raw.sheets.length) {
    const texts = new Map<string, string>();
    await pool(raw.sheets, 6, async (href) => {
      const { file, via } = await getFile(href, fetchOpts);
      log.add("stylesheet", { href, via });
      if (file) texts.set(href, rewriteStates(absoluteCssUrls(new TextDecoder().decode(file.buf), href)));
    });
    html = fillSheets(html, texts);
  }

  // 2. Files: hash, keep the ones Carmia hasn't got, refer to them as cf-asset:<sha>.
  const files = new Map<string, { sha: string; mime: string; buf: ArrayBuffer }>();
  // blob: URLs only work inside the page: their bytes came with the capture.
  for (const [url, data] of Object.entries(raw.blobs ?? {})) {
    const f = dataUrlBytes(data);
    if (f) files.set(url, { sha: await sha256(f.buf), mime: f.mime, buf: f.buf });
  }
  const known = assetUrls(html);
  const urls = [...known, ...mentionedResources(html, known)];
  let missing = 0;
  await pool(urls, 6, async (url) => {
    let f: { buf: ArrayBuffer; mime: string } | null;
    if (url.startsWith("data:")) {
      if (url.length < 2048) return; // small inline icons stay inline
      f = dataUrlBytes(url);
    } else {
      const r = await getFile(url, fetchOpts);
      log.add("file", { url: url.slice(0, 300), via: r.via, bytes: r.file?.buf.byteLength });
      f = r.file;
    }
    if (!f) return void missing++;
    files.set(url, { sha: await sha256(f.buf), mime: f.mime, buf: f.buf });
  });
  const lost = (html.match(/blob:https?:\/\/[^"'\s)<>&]+/g) ?? []).filter((u) => !files.has(u));
  missing += new Set(lost).size;
  log.add("files", { found: files.size, missing });
  const shas = [...new Set([...files.values()].map((f) => f.sha))];
  try {
    const { missing: need } = shas.length ? await api<{ missing: string[] }>(conn, "/api/captures/assets/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sha256: shas }) }) : { missing: [] };
    const want = new Set(need);
    const uploads = [...files.values()].filter((f) => want.has(f.sha) && (want.delete(f.sha), true));
    await pool(uploads, 4, (f) => api(conn, `/api/captures/assets/${f.sha}`, { method: "PUT", headers: { "content-type": f.mime }, body: f.buf }));
    html = replaceUrls(html, new Map([...files].map(([url, f]) => [url, `cf-asset:${f.sha}`])));

    // 3. The capture.
    const body = {
      format: "cf-capture/1",
      url: raw.url,
      title: raw.title,
      viewport: raw.viewport,
      html,
      scroll: raw.scroll,
      click: raw.click,
      assets: [...new Map([...files.values()].map((f) => [f.sha, { sha256: f.sha, mime: f.mime }])).values()],
      capturedAt: raw.capturedAt,
      extension: VERSION,
    };
    const r = await api<{ count: number }>(conn, `/api/captures/collections/${session.collectionId}/captures`, {
      method: "POST",
      headers: { "content-type": "application/json", "content-encoding-cf": "gzip" },
      body: await gzip(JSON.stringify(body)),
    });
    session.count = r.count;
    await set("session", session);
    log.add("saved", { count: r.count });
    if (settings.verbose) await writeDebugBundle(tabId, rawHtml, log).catch((e) => console.warn("Carmia Capture: debug bundle", e));
    return { ok: true, count: r.count, missingAssets: missing };
  } catch (e) {
    log.add("failed", String(e));
    if (settings.verbose) await writeDebugBundle(tabId, rawHtml, log).catch(() => {});
    return { ok: false, error: e instanceof Error ? e.message : "That capture didn't save." };
  }
}

async function inject(tabId: number) {
  await injectFidelity(tabId);
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] }).catch(() => {});
}

export async function startSession(s: Session) {
  await set("session", s);
  await syncSessionScripts();
  await inject(s.tabId);
}

/** The bridge runs only on the connected Carmia's pages (re-registered whenever the connection changes); it acts only on the start page. */
async function syncBridge() {
  const conn = await get<Connection>("connection");
  await chrome.scripting.unregisterContentScripts({ ids: ["carmia-bridge"] }).catch(() => {});
  if (!conn) return;
  await chrome.scripting
    .registerContentScripts([{ id: "carmia-bridge", matches: [`${conn.server}/*`], js: ["bridge.js"], runAt: "document_idle", allFrames: false, persistAcrossSessions: true }])
    .catch((e) => console.warn("Carmia Capture: couldn't watch for start pages", e));
}
chrome.runtime.onInstalled.addListener(() => void syncBridge());
chrome.runtime.onStartup.addListener(() => void syncBridge());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && "connection" in changes) void syncBridge();
});

/** A Carmia start page asked to capture: check it really is one, then turn that tab into the capture session. */
async function pageStart(m: { collectionId: string; url: string }, sender: chrome.runtime.MessageSender) {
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
  try {
    const { collections } = await api<{ collections: { id: string; name: string; count: number }[] }>(conn, "/api/captures/collections");
    const col = collections.find((c) => c.id === m.collectionId);
    if (!col) return { ok: false, error: `This collection isn't in the Carmia account Carmia Capture is connected to (${conn.user?.email ?? conn.server}).` };
    await set("session", { tabId, collectionId: col.id, collectionName: col.name, count: col.count, clickToCapture: true, fromPage: true } satisfies Session);
    await chrome.tabs.update(tabId, { url: target.href });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't start capturing." };
  }
}

chrome.runtime.onMessage.addListener((m: ToWorker | { type: "start"; session: Session }, sender, reply) => {
  const fid = onFidelityMessage(m, sender, sessionTab);
  if (fid !== undefined) return fid;
  if ((m as { target?: string }).target === "carmia-offscreen") return false;
  (async () => {
    const session = await get<Session>("session");
    if (m.type === "start") return sender.tab ? { ok: false } : startSession(m.session).then(() => ({ ok: true }));
    if (m.type === "page-start") return pageStart(m, sender);
    if (m.type === "session") return sender.tab?.id === session?.tabId ? session : null;
    if (m.type === "capture") return sender.tab?.id === session?.tabId ? save(m.capture, sender.tab!.id!) : { ok: false, error: "This tab isn't being captured." };
    if (m.type === "set-click-to-capture") {
      if (session) await set("session", { ...session, clickToCapture: m.on });
      return { ok: true };
    }
    if (m.type === "finish") {
      await chrome.storage.local.remove("session");
      const conn = await get<Connection>("connection");
      if (conn && session) {
        const url = `${conn.server}/captures/${session.collectionId}`;
        // Started from a Carmia page: bring that tab back to the collection (an assistant keeps its tab).
        if (session.fromPage) await chrome.tabs.update(session.tabId, { url });
        else await chrome.tabs.create({ url });
      }
      return { ok: true };
    }
    return null;
  })().then(reply, (e) => reply({ ok: false, error: String(e) }));
  return true; // reply asynchronously
});

// Keep the bar on the captured tab across page loads.
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== "complete") return;
  const session = await get<Session>("session");
  if (session?.tabId === tabId) await inject(tabId);
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  void forgetTab(tabId);
  if (await returnFromPopup(tabId)) return; // a popup the app opened closed: back to its opener
  const session = await get<Session>("session");
  if (session?.tabId === tabId) await chrome.storage.local.remove("session");
});

chrome.commands.onCommand.addListener(async (command) => {
  const session = await get<Session>("session");
  if (command === "capture" && session) await chrome.tabs.sendMessage(session.tabId, { type: "capture-now" } satisfies ToBar).catch(() => {});
});
