/**
 * attachShadow. The extension reads closed shadow roots with chrome.dom.openOrClosedShadowRoot in each
 * frame; this patch keeps every closed root reachable from the page's side too (a WeakMap, so it never
 * keeps a removed element alive) and counts them for the debug log.
 */
import { safely, serve, wrapMethod } from "./lib";

const closed = new WeakMap<Element, ShadowRoot>();
let count = 0;
wrapMethod<Element["attachShadow"]>(Element.prototype, "attachShadow", (orig, self, args) => {
  const root = Reflect.apply(orig, self, args);
  safely(() => {
    if (args[0]?.mode === "closed") closed.set(self as Element, root), count++;
  });
  return root;
});
serve("stats", (_a, respond) => respond({ patch: "shadow", closedRoots: count }));
