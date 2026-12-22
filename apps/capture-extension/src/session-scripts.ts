/**
 * What runs in the captured tab besides the capture bar, set up only while a session runs:
 *
 * - "carmia-patches": the page patches (patches/*), in the page's own world at document_start, in
 *   every frame, so they're in place before the app's code runs;
 * - "carmia-frames": frames.ts, in the extension's isolated world in every frame;
 * - the session's header rules (netrules.ts).
 *
 * Content scripts can't be registered for one tab, so they're registered for the sites the captured
 * tab visits during the session (its pages and frames), added as it navigates, and removed when the
 * session ends. Pages already open when the session starts get them injected instead.
 */
import { errorText, note } from "./activity-log";
import { applyNetRules } from "./netrules";
import { PATCHES } from "./patches";
import type { Session } from "./protocol";
import { getSettings, patchFiles, type Settings } from "./settings";

const IDS = ["carmia-patches", "carmia-frames"];
const ORIGINS = "sessionOrigins";

const patternOf = (url: string): string | null => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : null;
  } catch {
    return null;
  }
};

async function origins(): Promise<string[]> {
  return ((await chrome.storage.session.get(ORIGINS))[ORIGINS] as string[] | undefined) ?? [];
}

let syncing: Promise<void> = Promise.resolve();
/** Bring registrations and header rules in line with the session and settings (serialized). */
export function syncSessionScripts(): Promise<void> {
  syncing = syncing.then(doSync, doSync);
  return syncing;
}

async function doSync() {
  const session = (await chrome.storage.local.get("session")).session as Session | undefined;
  const settings = await getSettings();
  // Only the ones there are: Chrome refuses the whole list if one isn't registered (page patches turned off, say),
  // and registering again would then fail as a duplicate.
  const ids = (await chrome.scripting.getRegisteredContentScripts({ ids: IDS }).catch(() => [])).map((s) => s.id);
  if (ids.length) await chrome.scripting.unregisterContentScripts({ ids }).catch((e) => note("Couldn't remove the page helpers", { error: errorText(e) }, "warn"));
  if (!session) {
    await chrome.storage.session.remove(ORIGINS).catch(() => {});
    await applyNetRules(null, settings_(settings));
    return;
  }
  let matches = await origins();
  if (!matches.length) {
    const tab = await chrome.tabs.get(session.tabId).catch(() => null);
    const conn = (await chrome.storage.local.get("connection")).connection as { server?: string } | undefined;
    // Started from Carmia's start page: the app's site is added when the tab navigates there.
    const p = tab?.url && !(conn?.server && tab.url.startsWith(conn.server + "/")) ? patternOf(tab.url) : null;
    if (p) await chrome.storage.session.set({ [ORIGINS]: (matches = [p]) });
  }
  const tab = await chrome.tabs.get(session.tabId).catch(() => null);
  const appOrigin = tab?.url && /^https?:/.test(tab.url) ? new URL(tab.url).origin : undefined;
  await applyNetRules({ tabId: session.tabId, appOrigin }, settings_(settings));
  if (!matches.length) return;
  const scripts: chrome.scripting.RegisteredContentScript[] = [
    { id: "carmia-frames", matches, js: ["frames.js"], runAt: "document_start", allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: false },
  ];
  const files = patchFiles(settings, PATCHES);
  if (files.length)
    scripts.unshift({ id: "carmia-patches", matches, js: files, runAt: "document_start", allFrames: true, matchOriginAsFallback: true, world: "MAIN" as chrome.scripting.ExecutionWorld, persistAcrossSessions: false });
  await chrome.scripting.registerContentScripts(scripts).catch((e) => (console.warn("Carmia Capture: couldn't register page scripts", e), note("Couldn't register the page helpers", { error: errorText(e) }, "error")));
}

const settings_ = (s: Settings) => ({ corsCompat: s.corsRedirectCompat });

/** Add a site the captured tab is going to (before its page starts, so the scripts are in place). */
export async function addSessionOrigin(url: string) {
  const p = patternOf(url);
  if (!p) return;
  const list = await origins();
  if (list.includes(p)) return;
  list.push(p);
  await chrome.storage.session.set({ [ORIGINS]: list });
  await syncSessionScripts();
}

/** Whether the page patches already answer in a frame (the probe runs in the page's world). */
function probe(req: string, res: string) {
  let n = 0;
  const on = () => n++;
  document.addEventListener(res, on);
  document.dispatchEvent(new CustomEvent(req, { detail: JSON.stringify({ id: -1, kind: "stats" }) }));
  document.removeEventListener(res, on);
  return n;
}

/**
 * Put frames.ts and the page patches into a page that's already loaded (where the registered scripts
 * didn't run: the page the session started on). Frames that have them already are skipped.
 */
export async function injectFidelity(tabId: number) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["frames.js"] }).catch(() => {});
  const files = patchFiles(await getSettings(), PATCHES);
  if (!files.length) return;
  const found = await chrome.scripting
    .executeScript({ target: { tabId, allFrames: true }, world: "MAIN" as chrome.scripting.ExecutionWorld, func: probe, args: ["__cf_capture_req", "__cf_capture_res"] })
    .catch(() => []);
  const frameIds = found.filter((r) => r.result === 0).map((r) => r.frameId);
  if (frameIds.length) await chrome.scripting.executeScript({ target: { tabId, frameIds }, world: "MAIN" as chrome.scripting.ExecutionWorld, files }).catch(() => {});
}

/** Start watching navigations of the captured tab (call once at worker start). */
export function watchSessionScripts(current: () => Promise<number | undefined>) {
  chrome.webNavigation.onBeforeNavigate.addListener(async (d) => {
    if (d.tabId >= 0 && d.tabId === (await current())) await addSessionOrigin(d.url);
  });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local") return;
    const s = c.session;
    // A new session, a session ending, or the session moving to another tab; and settings changes.
    if (s && (s.oldValue as Session | undefined)?.tabId !== (s.newValue as Session | undefined)?.tabId) {
      if (!s.newValue) void chrome.storage.session.remove(ORIGINS).then(syncSessionScripts);
      else void syncSessionScripts();
    } else if ("settings" in c) void syncSessionScripts();
  });
  chrome.runtime.onStartup.addListener(() => void syncSessionScripts());
}
