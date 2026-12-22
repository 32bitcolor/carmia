/**
 * Which recorded clicks Carmia's server may repeat in someone's real app (server recapture): only ones that open
 * something. A click is refused unless there's a reason to think it's safe, so a button nobody foresaw is left alone.
 *
 * Runs on the live page, on the element about to be clicked. apps/renderer also refuses requests that would change
 * something while clicks are repeated, in case a button does more than it says.
 */
import { tagOf } from "./dom";

export type Verdict = { safe: true } | { safe: false; why: string };

/** The control a click lands on: what was clicked is often the icon or label inside it. */
export const CONTROL = 'a[href], button, summary, input, select, textarea, label, option, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="option"], [role="checkbox"], [role="switch"], [role="radio"], [role="treeitem"], [contenteditable=""], [contenteditable="true"]';

/** Words on a control that does something. Anywhere in a short label ("Yes, delete it"). */
const DOES =
  /\b(save|submit|send|delete|remove|discard|confirm|apply|update|publish|unpublish|approve|reject|accept|decline|deny|pay|buy|purchase|checkout|subscribe|unsubscribe|yes|ok|okay|agree|finish|complete|activate|deactivate|enable|disable|suspend|unsuspend|revoke|reset|restore|archive|unarchive|lock|unlock|erase|wipe|clear|reboot|restart|shut ?down|power off|run|execute|start|stop|launch|deploy|install|uninstall|import|export|download|upload|sync|refresh|invite|post|reply|transfer|merge|assign|unassign|grant|register|sign ?up|sign ?out|log ?out|sign ?in|log ?in|generate|regenerate|rotate|duplicate|clone|rename|mark|unlink|disconnect|connect|bind|unbind|force|expire|resend|renew|upgrade|downgrade|cancel plan|terminate|impersonate)\b/i;
/** Words on a control that opens something. At the start of its label ("Add user", "More actions"). */
const OPENS = /^(\+\s*)?(add|new|create|edit|view|show|open|more|options?|actions?|settings?|preferences|filters?|sort|columns?|details?|menu|expand|collapse|help|manage|configure|customi[sz]e|see|browse|explore|search|select|choose|account|profile|notifications?|about|learn|info(rmation)?|advanced|next|previous|back|close|show more|toggle (menu|navigation|sidebar|side ?bar))\b/i;

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
export const labelOf = (el: Element): string => clean(el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || el.querySelector("img[alt], svg title")?.getAttribute("alt") || el.querySelector("svg title")?.textContent).slice(0, 120);

const no = (why: string): Verdict => ({ safe: false, why });
const yes: Verdict = { safe: true };

export function clickVerdict(target: Element): Verdict {
  const el = target.closest(CONTROL) ?? target;
  const tag = tagOf(el);
  const role = (el.getAttribute("role") ?? "").toLowerCase();
  const label = labelOf(el);
  const named = label ? `“${label.slice(0, 60)}”` : "this button";
  const short = label.length <= 60;

  if (["input", "select", "textarea", "option", "label"].includes(tag) || ["checkbox", "switch", "radio", "option", "menuitemcheckbox", "menuitemradio"].includes(role) || el.hasAttribute("contenteditable")) {
    // Putting the cursor in a search box changes nothing; every other field might.
    const type = (el.getAttribute("type") ?? "text").toLowerCase();
    return tag === "input" && ["search", "text"].includes(type) && /search|filter|find/i.test(`${label} ${el.getAttribute("placeholder") ?? ""} ${el.getAttribute("name") ?? ""}`) ? yes : no(`${named} is a field or a switch, so clicking it could change a setting`);
  }
  // What it says it does comes first, whatever else is true of it. "Add" and "Create" open a form on a page, and finish one inside it.
  if (short && DOES.test(label)) return no(`${named} looks like it changes something`);
  const inForm = el.closest('form, dialog, [role="dialog"], [role="alertdialog"]');
  const opener = el.hasAttribute("aria-haspopup") || el.hasAttribute("aria-expanded") || tag === "summary" || role === "tab" || role === "treeitem" || el.hasAttribute("popovertarget");
  if (inForm && !opener && role !== "link" && tag !== "a") {
    const type = (el.getAttribute("type") ?? (tag === "button" ? "submit" : "")).toLowerCase();
    if (type === "submit" && el.closest("form")) return no(`${named} sends a form`);
    return /^(close|back|previous|show|view|more|help|details?|expand|collapse|advanced)\b/i.test(label) ? yes : no(`${named} is inside a form or dialog, where a button usually finishes something`);
  }
  // A link that goes nowhere is a button in disguise: judged as one, below.
  const href = el.getAttribute("href") ?? "";
  if (tag === "a" && href && !/^(#!?|javascript:(void\b.*|;)?)$/i.test(href)) {
    if (/^(mailto|tel|javascript|data|blob):/i.test(href)) return no(`${named} opens another program`);
    if (el.hasAttribute("download")) return no(`${named} downloads a file`);
    let path = href;
    try {
      const u = new URL(href, "https://x.invalid/");
      path = u.pathname + u.search;
    } catch {
      // judged as it is
    }
    return /(^|[/_\-?&=])(log-?out|sign-?out|delete|remove|destroy|revoke|unsubscribe|disable|cancel)([/_\-?&=]|$)/i.test(path) ? no(`${named} goes to an address that looks like it changes something`) : yes;
  }
  if (opener) return yes;
  if (OPENS.test(label)) return yes;
  // A row or card that opens when it's clicked: long text, in a list or table.
  if (tag !== "button" && tag !== "a" && role !== "button" && role !== "menuitem" && el.closest('table, ul, ol, [role="table"], [role="grid"], [role="list"], [role="listbox"], [role="row"], nav')) return yes;
  return no(label ? `Carmia can't tell what ${named} does` : "Carmia can't tell what this button does (it has no name)");
}
