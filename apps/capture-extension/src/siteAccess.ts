/**
 * Site access (service worker side). Carmia Capture asks for no sites at install (`<all_urls>` is optional): each
 * site is asked for when a session first needs it, on the site-access page (static/site-access.html), where the
 * person grants it to Chrome with a click. Granting "all sites" also lets screenshots work in any tab (Chrome only
 * takes pictures of a tab for extensions with all-sites access, or right after their toolbar button is used).
 */

export const ALL = "<all_urls>";
export const pattern = (origin: string) => `${origin}/*`;

export function originOf(url: string | undefined | null): string | null {
  try {
    const u = new URL(url ?? "");
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
}

/**
 * Why Chrome keeps every extension off a page, or null. Starting there would leave someone waiting for a bar that
 * can't appear.
 */
export function offLimits(url: string | undefined | null): string | null {
  let u: URL;
  try {
    u = new URL(url ?? "");
  } catch {
    return "This tab has no page to capture yet.";
  }
  if (u.hostname === "chromewebstore.google.com" || (u.hostname === "chrome.google.com" && u.pathname.startsWith("/webstore"))) return "Chrome doesn't let any extension work on the Chrome Web Store.";
  if (u.hostname === "microsoftedge.microsoft.com" && u.pathname.startsWith("/addons")) return "Edge doesn't let any extension work on its add-ons site.";
  if (!/^https?:$/.test(u.protocol)) return u.protocol === "file:" ? "Carmia Capture captures web pages, not files on this computer." : "This is one of the browser's own pages, and extensions can't work on those.";
  return null;
}

export const hasAccess = (origin: string) => chrome.permissions.contains({ origins: [pattern(origin)] }).catch(() => false);
export const hasAllSites = () => chrome.permissions.contains({ origins: [ALL] }).catch(() => false);

/** The distinct http(s) origins of these URLs that Carmia Capture can't reach (for files it couldn't copy). */
export async function originsWithoutAccess(urls: Iterable<string>): Promise<string[]> {
  const origins = new Set<string>();
  for (const u of urls) {
    const o = originOf(u);
    if (o) origins.add(o);
  }
  const out: string[] = [];
  for (const o of origins) if (!(await hasAccess(o))) out.push(o);
  return out;
}

interface Pending {
  /** The tab being captured, to come back to. */
  tabId: number;
  origins: string[];
  /** The site-access page's own tab (closed once access is granted). */
  pageTabId?: number;
}

const KEY = "siteAccessPending";

/**
 * Open the site-access page next to the captured tab, asking for these origins (or all sites). One page at a time:
 * asking again while it's open just updates and focuses it.
 */
export async function requestAccess(tabId: number, origins: string[], opts: { all?: boolean; reason?: "start" | "files" | "screenshots" } = {}) {
  const q = new URLSearchParams({ tab: String(tabId), reason: opts.reason ?? "start" });
  for (const o of origins) q.append("origin", o);
  if (opts.all) q.set("all", "1");
  const url = chrome.runtime.getURL(`site-access.html?${q}`);
  const prev = (await chrome.storage.session.get(KEY))[KEY] as Pending | undefined;
  let pageTabId: number | undefined;
  if (prev?.pageTabId !== undefined) {
    const t = await chrome.tabs.update(prev.pageTabId, { url, active: true }).catch(() => null);
    pageTabId = t?.id;
  }
  if (pageTabId === undefined) {
    const from = await chrome.tabs.get(tabId).catch(() => null);
    const t = await chrome.tabs.create({ url, index: from ? from.index + 1 : undefined, openerTabId: from?.id, windowId: from?.windowId });
    pageTabId = t.id;
  }
  await chrome.storage.session.set({ [KEY]: { tabId, origins, pageTabId } satisfies Pending });
}

/** Access was granted: close the site-access page and bring the captured tab back. Returns the tab to re-inject, if any. */
export async function accessGranted(): Promise<number | null> {
  const p = (await chrome.storage.session.get(KEY))[KEY] as Pending | undefined;
  if (!p) return null;
  const all = await hasAllSites();
  const ok = all || (await Promise.all(p.origins.map(hasAccess))).every(Boolean);
  if (!ok) return null;
  await chrome.storage.session.remove(KEY);
  if (p.pageTabId !== undefined) await chrome.tabs.remove(p.pageTabId).catch(() => {});
  await chrome.tabs.update(p.tabId, { active: true }).catch(() => {});
  return p.tabId;
}

/** The toolbar badge says when the captured tab is on a site Carmia Capture can't reach yet. */
export async function badge(tabId: number, needsAccess: boolean) {
  await chrome.action.setBadgeText({ tabId, text: needsAccess ? "!" : "" }).catch(() => {});
  if (needsAccess) await chrome.action.setBadgeBackgroundColor({ tabId, color: "#b3261e" }).catch(() => {});
  await chrome.action.setTitle({ tabId, title: needsAccess ? "Carmia Capture: grant site access to capture this site" : "Carmia Capture" }).catch(() => {});
}
