/**
 * Header rules for a capture session (Declarative Net Request session rules, which disappear when the
 * browser closes; removed as soon as a session ends):
 *
 * 1. The extension's own file requests carry the captured app's address as Referer, like the page's
 *    requests do, so CDNs that check it (hotlink protection) hand the files over.
 * 2. Frames inside the captured tab aren't refused by X-Frame-Options (the capture tab only).
 * 3. CORS redirect compatibility (opt-in): the extension's file requests go without an Origin header,
 *    which some servers reject on cross-site redirects.
 *
 * The extension's own fetches don't need CORS headers: its host permission already lets it read
 * responses from any site.
 */
import { errorText, note } from "./activity-log";
const IDS = [7101, 7102, 7103];

export async function applyNetRules(session: { tabId: number; appOrigin?: string } | null, opts: { corsCompat: boolean }) {
  const addRules: chrome.declarativeNetRequest.Rule[] = [];
  if (session) {
    const ext = [chrome.runtime.id];
    if (session.appOrigin)
      addRules.push({
        id: IDS[0]!,
        priority: 1,
        action: { type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType, requestHeaders: [{ header: "referer", operation: "set" as chrome.declarativeNetRequest.HeaderOperation, value: session.appOrigin + "/" }] },
        condition: { initiatorDomains: ext, tabIds: [chrome.tabs.TAB_ID_NONE] },
      });
    addRules.push({
      id: IDS[1]!,
      priority: 1,
      action: { type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType, responseHeaders: [{ header: "x-frame-options", operation: "remove" as chrome.declarativeNetRequest.HeaderOperation }] },
      condition: { tabIds: [session.tabId], resourceTypes: ["sub_frame" as chrome.declarativeNetRequest.ResourceType] },
    });
    if (opts.corsCompat)
      addRules.push({
        id: IDS[2]!,
        priority: 1,
        action: { type: "modifyHeaders" as chrome.declarativeNetRequest.RuleActionType, requestHeaders: [{ header: "origin", operation: "remove" as chrome.declarativeNetRequest.HeaderOperation }] },
        condition: { initiatorDomains: ext, tabIds: [chrome.tabs.TAB_ID_NONE] },
      });
  }
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: IDS, addRules }).catch((e) => (console.warn("Carmia Capture: header rules", e), note("Couldn't set header rules", { error: errorText(e) }, "warn")));
}
