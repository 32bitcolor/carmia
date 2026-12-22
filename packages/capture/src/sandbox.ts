/**
 * The iframe sandbox a capture is shown in: same origin (so the viewer can scroll, select and edit it), no scripts.
 *
 * Safari's engine then also withholds every event in the frame from the page around it (WebKit bug 218086): no
 * click, key or scroll ever reaches Carmia. Only where that's so does the sandbox allow scripts. The capture's own
 * code still can't run there: the server strips it (sanitize), and the content security policy sent with every
 * capture (cspFor) has "script-src 'none'". apps/studio/tests/capture-frame.spec.ts tries, in every browser.
 */
export const STRICT_SANDBOX = "allow-same-origin";
export const EVENTS_SANDBOX = "allow-same-origin allow-scripts";

/** Does an event in a script-free frame reach a listener this page put there? (Self-contained: tests run it in a page.) */
export function scriptFreeFramesAreSilent(sandbox: string): boolean {
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", sandbox);
  f.style.display = "none";
  document.documentElement.append(f);
  let heard = false;
  const doc = f.contentDocument;
  doc?.addEventListener("cf-probe", () => (heard = true));
  doc?.dispatchEvent(new Event("cf-probe"));
  f.remove();
  return !!doc && !heard;
}

let known: string | undefined;
/** The sandbox to give a capture's iframe in this browser. */
export function captureSandbox(): string {
  if (typeof document === "undefined") return STRICT_SANDBOX;
  return (known ??= scriptFreeFramesAreSilent(STRICT_SANDBOX) ? EVENTS_SANDBOX : STRICT_SANDBOX);
}
