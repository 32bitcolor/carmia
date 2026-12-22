/**
 * Whether a screen taken again is the same as before (server recapture runs): the same elements with the same words,
 * pictures and styles. Strict on purpose. Anything different counts as changed and goes to a person to compare, so a
 * real change is never skipped; at worst someone looks at a screen that only moved a clock.
 */
import { createHash } from "node:crypto";
import "@carmia/capture/server";
import { parseHtml } from "@carmia/capture";

/** Attributes that differ between two captures of the very same page. */
const NOISE = /^(data-cf.*|id|for|name|nonce|style-id|aria-(controls|labelledby|describedby|owns|activedescendant|flowto|details)|data-(reactid|react-.*|radix-.*|headlessui-.*|v-.*|emotion|styled.*|n-.*)|integrity|crossorigin)$/i;
/** Class names made up at build time or per render. */
const made = (c: string) => /\d{3,}|^(css|sc|jsx|emotion|jss)-|[a-z]\d+[a-z]+\d/i.test(c);

export function fingerprint(html: string): string {
  const doc = parseHtml(html);
  const h = createHash("sha256");
  const walk = (n: Node) => {
    if (n.nodeType === 3) {
      const t = (n.nodeValue ?? "").replace(/\s+/g, " ").trim();
      if (t) h.update(`t:${t}\n`);
      return;
    }
    if (n.nodeType !== 1 && n.nodeType !== 11) return;
    if (n.nodeType === 1) {
      const el = n as Element;
      h.update(`<${el.localName}\n`);
      for (const a of [...Array.from(el.attributes)].sort((x, y) => (x.name < y.name ? -1 : 1))) {
        if (NOISE.test(a.name)) continue;
        const v = a.name === "class" ? a.value.split(/\s+/).filter((c) => c && !made(c)).join(" ") : a.value.trim();
        if (v) h.update(`${a.name}=${v}\n`);
      }
      const inner = (el as HTMLTemplateElement).content;
      if (el.localName === "template" && inner) for (const k of Array.from(inner.childNodes)) walk(k);
    }
    for (const k of Array.from(n.childNodes)) walk(k);
    h.update(">\n");
  };
  if (doc.documentElement) walk(doc.documentElement);
  return h.digest("hex");
}

export const sameScreen = (a: string, b: string) => a === b || fingerprint(a) === fingerprint(b);
