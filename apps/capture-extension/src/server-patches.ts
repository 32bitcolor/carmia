/**
 * Server recapture (apps/renderer/recapture.mjs): the page patches, installed before the app's code in Carmia's
 * server browser, as the extension installs them at document_start. Plus one the extension doesn't need: closed
 * shadow roots kept where server-capture.ts can read them (the extension uses chrome.dom for that).
 */
import "./patches/blobs";
import "./patches/fonts";
import "./patches/cssom";
import "./patches/shadow";
import "./patches/webgl";

{
  const closed = new WeakMap<Element, ShadowRoot>();
  const attach = Element.prototype.attachShadow;
  const desc = Object.getOwnPropertyDescriptor(Element.prototype, "attachShadow")!;
  // The shadow patch already wraps attachShadow invisibly; this wraps that, and keeps closed roots by element.
  Object.defineProperty(Element.prototype, "attachShadow", {
    ...desc,
    value: new Proxy(attach, {
      apply(target, self, args: [ShadowRootInit]) {
        const root = Reflect.apply(target, self, args) as ShadowRoot;
        if (args[0]?.mode === "closed") closed.set(self as Element, root);
        return root;
      },
    }),
  });
  Object.defineProperty(globalThis, Symbol.for("carmia.closedRoots"), { value: closed });
}
