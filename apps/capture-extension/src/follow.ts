/**
 * Following new tabs and popup windows the app opens (window.open, target=_blank links): the session
 * moves to the new tab, so the capture bar continues there. When that tab closes, the session moves
 * back to the tab that opened it instead of ending.
 */
import type { Session, ToBar } from "./protocol";
import { addSessionOrigin } from "./session-scripts";

const STACK = "followStack";

async function getSession() {
  return (await chrome.storage.local.get("session")).session as Session | undefined;
}

async function stack(): Promise<number[]> {
  return ((await chrome.storage.local.get(STACK))[STACK] as number[] | undefined) ?? [];
}

/** Start following (call once at worker start). */
export function watchPopups() {
  chrome.webNavigation.onCreatedNavigationTarget.addListener(async (d) => {
    const session = await getSession();
    if (!session || d.sourceTabId !== session.tabId) return;
    await addSessionOrigin(d.url);
    const s = await stack();
    s.push(session.tabId);
    await chrome.storage.local.set({ [STACK]: s, session: { ...session, tabId: d.tabId } satisfies Session });
    // The opener's bar steps aside; the new tab gets one when its page has loaded (background.ts).
    await chrome.tabs.sendMessage(session.tabId, { type: "status", session: null } satisfies ToBar).catch(() => {});
  });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === "local" && "session" in c && !c.session!.newValue) void chrome.storage.local.remove(STACK);
  });
}

/** Capturing moved to another tab on purpose: closing that tab comes back to this one. */
export async function rememberTab(from: number, to: number) {
  const s = (await stack()).filter((t) => t !== from && t !== to);
  await chrome.storage.local.set({ [STACK]: [...s, from] });
}

/**
 * The session's tab closed. Returns true when the session moved back to the tab that opened it
 * (so it must not end).
 */
export async function returnFromPopup(closedTabId: number): Promise<boolean> {
  const session = await getSession();
  if (!session || session.tabId !== closedTabId) return false;
  const s = await stack();
  while (s.length) {
    const back = s.pop()!;
    const tab = await chrome.tabs.get(back).catch(() => null);
    if (!tab) continue;
    await chrome.storage.local.set({ [STACK]: s, session: { ...session, tabId: back } satisfies Session });
    await chrome.scripting.executeScript({ target: { tabId: back }, files: ["content.js"] }).catch(() => {});
    await chrome.tabs.sendMessage(back, { type: "status", session: { ...session, tabId: back } } satisfies ToBar).catch(() => {});
    return true;
  }
  await chrome.storage.local.remove(STACK);
  return false;
}
