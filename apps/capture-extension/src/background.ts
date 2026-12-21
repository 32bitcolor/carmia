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
import { blockedReason, configureSession, handleSessionMessage, onSessionTabLoaded, readSession, recordCapture, uploadCapture, uploadTarget } from "./session";
import { originsWithoutAccess } from "./siteAccess";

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
  const session = await readSession();
  if (!conn || !session) return { ok: false, error: "Connect to Carmia and start a capture session first." };
  const blocked = blockedReason(session, raw.url);
  if (blocked) return { ok: false, error: blocked };
  const target = uploadTarget(session);
  if ("error" in target) return { ok: false, error: target.error };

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
  // Files that failed because Carmia Capture can't reach their site: the bar offers to ask for it.
  const needAccess = missing ? await originsWithoutAccess(urls.filter((u) => !files.has(u))) : [];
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
    const up = await uploadCapture(conn, session, {
      method: "POST",
      headers: { "content-type": "application/json", "content-encoding-cf": "gzip" },
      body: await gzip(JSON.stringify(body)),
    });
    if (settings.verbose) await writeDebugBundle(tabId, rawHtml, log).catch((e) => console.warn("Carmia Capture: debug bundle", e));
    if (up.kind === "recapture") {
      log.add("recaptured", up.recaptured);
      return { ok: true, missingAssets: missing, needAccess, session: up.session ?? undefined, recaptured: up.recaptured };
    }
    const after = await recordCapture(up.r, raw);
    log.add("saved", { count: up.r.count });
    return { ok: true, count: up.r.count, missingAssets: missing, needAccess, session: after ?? undefined };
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

configureSession({ inject });

/** The bridge runs only on the connected Carmia's pages (re-registered whenever the connection changes); it acts only on the start page. */
async function syncBridge() {
  const conn = await get<Connection>("connection");
  await chrome.scripting.unregisterContentScripts({ ids: ["carmia-bridge"] }).catch(() => {});
  if (!conn) return;
  await chrome.scripting
    .registerContentScripts([{ id: "carmia-bridge", matches: [`${conn.server}/*`], js: ["bridge.js"], runAt: "document_idle", allFrames: false, persistAcrossSessions: true }])
    .catch((e) => console.warn("Carmia Capture: couldn't watch for start pages", e));
}
chrome.runtime.onInstalled.addListener((d) => {
  void syncBridge();
  // After an update (unzip + Reload), the popup says so once.
  if (d.reason === "update" && d.previousVersion !== chrome.runtime.getManifest().version) void chrome.storage.local.set({ justUpdated: chrome.runtime.getManifest().version });
});
chrome.runtime.onStartup.addListener(() => void syncBridge());
// Self-hosted Carmia: its site is granted when connecting (popup), after which the bridge can be registered.
chrome.permissions.onAdded.addListener(() => void syncBridge());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && "connection" in changes) void syncBridge();
});

chrome.runtime.onMessage.addListener((m: ToWorker, sender, reply) => {
  const fid = onFidelityMessage(m, sender, sessionTab);
  if (fid !== undefined) return fid;
  if ((m as { target?: string }).target === "carmia-offscreen") return false;
  (async () => {
    if (m.type === "capture") {
      const session = await readSession();
      return sender.tab?.id === session?.tabId ? save(m.capture, sender.tab!.id!) : { ok: false, error: "This tab isn't being captured." };
    }
    // Sessions: start, mode, pause, screenshots, resize, Finish and Cancel (session.ts).
    return (await handleSessionMessage(m, sender)) ?? null;
  })().then(reply, (e) => reply({ ok: false, error: String(e) }));
  return true; // reply asynchronously
});

// Keep the bar on the captured tab across page loads.
chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== "complete") return;
  const session = await get<Session>("session");
  if (session?.tabId === tabId) await onSessionTabLoaded(tabId, tab.url);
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
