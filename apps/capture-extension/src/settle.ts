/**
 * Is the page still loading? Click to capture holds a click on a busy page until it settles, so the capture shows
 * the loaded screen and not a half-drawn one. Busy means any of: the document is still loading, elements were just
 * added or removed, a file just arrived, a spinner or skeleton is on screen, or an image on screen hasn't loaded.
 * Text and attribute changes don't count (clocks, animations and tickers change those all the time).
 */

const QUIET_DOM = 500; // ms without elements added or removed
const QUIET_NET = 300; // ms since the last file finished
const POLL = 100;
export const SETTLE_MAX = 5000;

const INDICATORS = [
  '[aria-busy="true"]',
  '[role="progressbar"]:not([aria-valuenow])',
  "progress:not([value])",
  '[class*="spinner" i]',
  '[class*="skeleton" i]',
  '[class*="shimmer" i]',
  '[class*="loader" i]',
  '[class*="loading" i]',
  '[data-loading="true"]',
].join(",");

export interface Settle {
  /** Why the page counts as busy right now, or null when it's settled. */
  busy(): string | null;
  /** Wait for the page to settle, up to max ms. True if it settled, false if it timed out. */
  wait(max?: number): Promise<boolean>;
}

export function watchSettle(ignore: (n: Node) => boolean): Settle {
  let lastDom = 0;
  let lastNet = 0;
  const isElement = (n: Node) => n.nodeType === 1 && !ignore(n);
  new MutationObserver((records) => {
    for (const r of records) {
      if (ignore(r.target)) continue;
      if ([...r.addedNodes].some(isElement) || [...r.removedNodes].some(isElement)) {
        lastDom = performance.now();
        return;
      }
    }
  }).observe(document, { childList: true, subtree: true });
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) lastNet = Math.max(lastNet, (e as PerformanceResourceTiming).responseEnd || performance.now());
    }).observe({ type: "resource" });
  } catch {
    // No resource timing here: the other signals still apply.
  }

  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };

  // What kept a wait from ever settling, ignored from then on so it doesn't delay every click: an indicator or
  // image that stays on screen, or a page (address) whose elements or requests never stop.
  const stuck = new WeakSet<Element>();
  const noisy = new Set<string>();
  let culprit: Element | null = null;
  let kind: "dom" | "net" | null = null;

  const check = (): string | null => {
    culprit = null;
    kind = null;
    if (document.readyState !== "complete") return "the page is loading";
    const now = performance.now();
    if (!noisy.has(`dom ${location.href}`) && now - lastDom < QUIET_DOM) return (kind = "dom"), "the page is still changing";
    if (!noisy.has(`net ${location.href}`) && now - lastNet < QUIET_NET) return (kind = "net"), "files are still arriving";
    for (const el of document.querySelectorAll(INDICATORS))
      if (!stuck.has(el) && !ignore(el) && onScreen(el)) return (culprit = el), "a loading indicator is showing";
    for (const img of document.images)
      if (!img.complete && img.loading !== "lazy" && !stuck.has(img) && !ignore(img) && onScreen(img)) return (culprit = img), "images are still loading";
    return null;
  };
  const busy = check;

  const wait = (max = SETTLE_MAX) =>
    new Promise<boolean>((resolve) => {
      const until = performance.now() + max;
      const tick = () => {
        if (!busy()) return resolve(true);
        if (performance.now() >= until) {
          if (culprit) stuck.add(culprit);
          if (kind) noisy.add(`${kind} ${location.href}`);
          return resolve(false);
        }
        setTimeout(tick, POLL);
      };
      tick();
    });

  return { busy, wait };
}
