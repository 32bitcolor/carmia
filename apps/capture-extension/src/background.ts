/**
 * Service worker: keeps the capture session, re-injects the bar after each page load, and saves
 * captures: fetches cross-origin stylesheets and every file the page uses (with the page's cookies,
 * through the extension's host permission), uploads the files Carmia doesn't have yet (by SHA-256),
 * then the capture itself.
 */
import { assetUrls, fillSheets, replaceUrls } from "@carmia/capture";
import { errorText, note, tidy, type LogMessage } from "./activity-log";
import { api } from "./api";
import type { WaitingCapture } from "./waiting";
import type { CaptureResult, Connection, RawCapture, Session, ToBar, ToWorker } from "./protocol";
import { rewriteStates } from "./css-states";
import { CaptureLog, writeDebugBundle } from "./debug";
import { dataUrlBytes, forgetTab, onFidelityMessage, stitchFrames, type StitchLog } from "./fidelity";
import { returnFromPopup, watchPopups } from "./follow";
import { getFile, mentionedResources, watchResources } from "./resources";
import { absoluteCssUrls } from "./serialize";
import { injectFidelity, watchSessionScripts } from "./session-scripts";
import { openSettings } from "./open-settings";
import { getSettings } from "./settings";
import { blockedReason, configureSession, dropSession, handleSessionMessage, onSessionTabLoaded, readSession, notSaved, recordCapture, uploadCapture, uploadTarget, moveToTab } from "./session";
import { originsWithoutAccess } from "./siteAccess";

const sessionTab = async () => (await get<Session>("session"))?.tabId;
// Capture fidelity: the captured tab's files, page scripts for its sites, following its popups.
watchResources(sessionTab);
watchSessionScripts(sessionTab);
watchPopups();
const VERSION = chrome.runtime.getManifest().version;

const get = async <T>(key: string) => (await chrome.storage.local.get(key))[key] as T | undefined;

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
  const started = Date.now();
  const failed: { url: string; why?: string }[] = [];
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
      const { file, via, why } = await getFile(href, fetchOpts);
      log.add("stylesheet", { href, via });
      if (!file) failed.push({ url: href, why });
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
      if (!f) failed.push({ url, why: r.why });
    }
    if (!f) return void missing++;
    files.set(url, { sha: await sha256(f.buf), mime: f.mime, buf: f.buf });
  });
  const lost = (html.match(/blob:https?:\/\/[^"'\s)<>&]+/g) ?? []).filter((u) => !files.has(u));
  missing += new Set(lost).size;
  log.add("files", { found: files.size, missing });
  // Files that failed because Carmia Capture can't reach their site: the bar offers to ask for it.
  const needAccess = missing ? await originsWithoutAccess(urls.filter((u) => !files.has(u))) : [];
  // For the activity log: what kinds of files didn't come, and why. Grouped, so a page with hundreds stays readable.
  const kinds = new Map<string, number>();
  for (const f of failed) kinds.set(`${tidy(f.url)} (${f.why ?? "failed"})`, (kinds.get(`${tidy(f.url)} (${f.why ?? "failed"})`) ?? 0) + 1);
  for (const [what, n] of [...kinds].slice(0, 12)) note("A file couldn't be copied", { file: what, times: n > 1 ? n : undefined }, "warn");
  if (frames.timedOut.length) note("Some frames didn't answer", { frames: frames.timedOut.length }, "warn");
  const facts = { site: new URL(raw.url).origin, elements: raw.elements, size: `${raw.viewport.width}x${raw.viewport.height}`, files: files.size, missing };
  const shas = [...new Set([...files.values()].map((f) => f.sha))];
  let sent: WaitingCapture | null = null;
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
    const zipped = await gzip(JSON.stringify(body));
    sent = { body: zipped, headers: { "content-type": "application/json", "content-encoding-cf": "gzip" }, shown: { ref: raw.ref, url: raw.url, title: raw.title } };
    const up = await uploadCapture(conn, session, { method: "POST", headers: sent.headers, body: zipped });
    if (settings.verbose) await writeDebugBundle(tabId, rawHtml, log).catch((e) => console.warn("Carmia Capture: debug bundle", e));
    if (up.kind === "recapture") {
      log.add("recaptured", up.recaptured);
      note("Screen recaptured", { ...facts, ms: Date.now() - started, edits: `${up.recaptured.carried} of ${up.recaptured.total}` });
      return { ok: true, missingAssets: missing, needAccess, session: up.session ?? undefined, recaptured: up.recaptured };
    }
    const after = await recordCapture(session, up.r, raw);
    log.add("saved", { count: up.r.count });
    note("Screen captured", { ...facts, ms: Date.now() - started });
    return { ok: true, count: up.r.count, missingAssets: missing, needAccess, session: after ?? undefined };
  } catch (e) {
    log.add("failed", String(e));
    note("A capture didn't save", { ...facts, ms: Date.now() - started, error: errorText(e) }, "error");
    if (settings.verbose) await writeDebugBundle(tabId, rawHtml, log).catch(() => {});
    return notSaved(e, session, sent, "That capture didn't save.");
  }
}

async function inject(tabId: number) {
  await injectFidelity(tabId);
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] }).catch((e) => note("The capture bar couldn't be added to the page", { error: errorText(e) }, "error"));
}

configureSession({ inject });

/** The bridge runs only on the connected Carmia's pages (re-registered whenever the connection changes); it acts only on the start page. */
async function syncBridge() {
  const conn = await get<Connection>("connection");
  await chrome.scripting.unregisterContentScripts({ ids: ["carmia-bridge"] }).catch(() => {});
  if (!conn) return;
  await chrome.scripting
    .registerContentScripts([{ id: "carmia-bridge", matches: [`${conn.server}/*`], js: ["bridge.js"], runAt: "document_idle", allFrames: false, persistAcrossSessions: true }])
    .catch((e) => (console.warn("Carmia Capture: couldn't watch for start pages", e), note("Couldn't watch for Carmia's start pages", { error: errorText(e) }, "error")));
}
chrome.runtime.onInstalled.addListener((d) => {
  void syncBridge();
  if (d.reason === "install" || d.reason === "update") note(d.reason === "install" ? "Installed" : "Updated", { version: VERSION, from: d.previousVersion });
  // After an update (unzip + Reload), the popup says so once.
  if (d.reason === "update" && d.previousVersion !== chrome.runtime.getManifest().version) void chrome.storage.local.set({ justUpdated: chrome.runtime.getManifest().version });
});
chrome.runtime.onStartup.addListener(() => void syncBridge());
// Self-hosted Carmia: its site is granted when connecting (popup), after which the bridge can be registered.
chrome.permissions.onAdded.addListener(() => void syncBridge());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local" || !("connection" in changes)) return;
  void syncBridge();
  const now = changes.connection!.newValue as Connection | undefined, was = changes.connection!.oldValue as Connection | undefined;
  if (!now !== !was || now?.server !== was?.server || now?.token !== was?.token) note(now ? "Connected to Carmia" : "Disconnected from Carmia", { server: now?.server, with: now && (now.token ? "a personal token" : "the browser's sign-in") });
});

chrome.runtime.onMessage.addListener((m: ToWorker, sender, reply) => {
  const fid = onFidelityMessage(m, sender, sessionTab);
  if (fid !== undefined) return fid;
  if ((m as { target?: string }).target === "carmia-offscreen") return false;
  const l = m as unknown as LogMessage;
  if (l.type === "log") {
    if (typeof l.event === "string") note(l.event, l.detail && typeof l.detail === "object" ? l.detail : undefined, l.level);
    return false;
  }
  if ((m as { type: string }).type === "open-sign-in") return void get<Connection>("connection").then((c) => c && chrome.tabs.create({ url: `${c.server}/login` }));
  if (m.type === "open-help" || m.type === "open-settings") return void openSettings(m.type === "open-help" ? "help" : "capturing");
  (async () => {
    if (m.type === "capture") {
      const session = await readSession();
      return sender.tab?.id === session?.tabId ? save(m.capture, sender.tab!.id!) : { ok: false, error: "This tab isn't being captured." };
    }
    // Sessions: start, mode, pause, screenshots, resize, Finish and Cancel (session.ts).
    return (await handleSessionMessage(m, sender)) ?? null;
  })().then(
    (r) => {
      // Whatever went wrong, people saw this message: it's the first thing to look for. (Thumbnails fail quietly.)
      const no = r as { ok?: boolean; error?: string } | null;
      if (no?.ok === false && !(m.type === "grab" && !m.full)) note("Couldn't do that", { action: m.type, message: no.error }, "error");
      reply(r);
    },
    (e) => (note("Something broke", { action: m.type, error: errorText(e) }, "error"), reply({ ok: false, error: String(e) })),
  );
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
  if (session?.tabId === tabId) (note("The captured tab was closed"), await dropSession(session));
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  const session = await get<Session>("session");
  // Pressed in another tab: that's the one they want. Capturing moves there; the next press captures. (It used to
  // capture the other tab, out of sight.)
  if (command === "capture" && session && tab?.id !== undefined && tab.id !== session.tabId) return void (await moveToTab(tab.id));
  if (command === "capture" && session) await chrome.tabs.sendMessage(session.tabId, { type: "capture-now" } satisfies ToBar).catch(() => {});
});

// Anything nothing else caught.
self.addEventListener("error", (e) => note("Unexpected error", { error: errorText((e as ErrorEvent).error ?? (e as ErrorEvent).message) }, "error"));
self.addEventListener("unhandledrejection", (e) => note("Unexpected error", { error: errorText((e as PromiseRejectionEvent).reason) }, "error"));
