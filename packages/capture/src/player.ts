/**
 * The capture player: what a rendered capture needs at view time that CSS can't do. It runs in the PARENT
 * page (the editor, the course player) and reaches into the capture's same-origin iframe; the capture
 * itself stays script-free (sandboxed without allow-scripts, but with allow-same-origin).
 *
 *   - scroll offsets set by SCROLL ops (climbing to the nearest scrollable ancestor),
 *   - TETHER: floating elements follow what they're pinned to as it scrolls,
 *   - SCROLL_SYNC: two regions scroll together,
 *   - ANIMATE_TEXT: typewriter text when it comes into view (instant with reduced motion),
 *   - UP_TO_DATE: dates rewritten for the viewer's day,
 *   - EMBED: the real video players laid over their placeholders (players need script, which the frame can't run).
 *
 * Usage: `const p = attachCapturePlayer(iframe); …; p.refresh()` after the document changes; `p.destroy()`.
 */
import { freshenDates } from "./dates";
import { CaptureTree, tagOf } from "./dom";
import { OP_ATTRS } from "./ops";

export interface PlayerOptions {
  /** The viewer's "today" (default: now). */
  now?: Date;
  /** Each feature can be turned off (the editor turns typing off while editing). All on by default. */
  dates?: boolean;
  scroll?: boolean;
  tether?: boolean;
  scrollSync?: boolean;
  typing?: boolean;
  embeds?: boolean;
  /** Show typed text at once (default: the viewer's prefers-reduced-motion). */
  reducedMotion?: boolean;
  /** Typing speed in ms per character (default 45; long texts speed up to finish in about 4 s). */
  typingMs?: number;
}

export interface CapturePlayer {
  /** Re-read the document (after edits) and re-apply everything. */
  refresh(): void;
  /** Stop, and restore what the player changed (typed text, tether offsets, embeds). */
  destroy(): void;
}

type Cleanup = () => void;

/** Scroll offsets from SCROLL ops: el → the element that really scrolls. */
export function applyScrollOffsets(elements: Iterable<Element>) {
  for (const el of elements) {
    for (const axis of ["x", "y"] as const) {
      const raw = el.getAttribute(axis === "x" ? OP_ATTRS.scrollX : OP_ATTRS.scrollY);
      if (!raw) continue;
      const offset = Number(raw.split(";")[0]) || 0;
      const target = scrollerFor(el, axis);
      if (!target) continue;
      if (axis === "x") target.scrollLeft = offset;
      else target.scrollTop = offset;
    }
  }
}

/** The element itself if it scrolls on that axis, else its nearest scrolling ancestor, else the page. */
export function scrollerFor(el: Element, axis: "x" | "y"): Element | null {
  const doc = el.ownerDocument;
  const page = doc.scrollingElement ?? doc.documentElement;
  for (let e: Element | null = el; e; e = e.parentElement) {
    const t = tagOf(e);
    if (t === "html" || t === "body") return page;
    const scrolls = axis === "x" ? e.scrollWidth > e.clientWidth : e.scrollHeight > e.clientHeight;
    if (scrolls) return e;
  }
  return page;
}

export function attachCapturePlayer(frame: HTMLIFrameElement, opts: PlayerOptions = {}): CapturePlayer {
  const on = (k: keyof PlayerOptions) => opts[k] !== false;
  const host = frame.ownerDocument;
  const win = host.defaultView!;
  let cleanups: Cleanup[] = [];
  let destroyed = false;

  const run = () => {
    const doc = frame.contentDocument;
    if (!doc?.documentElement) return;
    const tree = new CaptureTree(doc);
    const els = tree.elements();
    if (on("dates")) freshenDates(els, opts.now ?? new Date());
    if (on("scroll")) applyScrollOffsets(els);
    if (on("scrollSync")) cleanups.push(scrollSync(tree, els));
    if (on("tether")) cleanups.push(tether(tree, els));
    if (on("typing")) cleanups.push(typing(els, opts, win));
    if (on("embeds")) cleanups.push(embeds(frame, els, host));
  };
  const stop = () => {
    for (const c of cleanups.reverse()) c();
    cleanups = [];
  };
  const onLoad = () => {
    stop();
    if (!destroyed) run();
  };
  frame.addEventListener("load", onLoad);
  if (frame.contentDocument?.readyState === "complete") run();

  return {
    refresh() {
      stop();
      run();
    },
    destroy() {
      destroyed = true;
      frame.removeEventListener("load", onLoad);
      stop();
    },
  };
}

/* ------------------------------------------------------------------ features */

/** Listen to scrolling anywhere in the capture (every document of it), throttled to animation frames. */
function onAnyScroll(elements: Element[], fn: () => void): Cleanup {
  const docs = new Set<Document>(elements.map((e) => e.ownerDocument));
  const win = [...docs][0]?.defaultView;
  let queued = false;
  const tick = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => ((queued = false), fn()));
  };
  for (const d of docs) d.addEventListener("scroll", tick, { capture: true, passive: true });
  // Shadow roots don't pass scroll events of their inner scrollers to the document (they don't bubble).
  const roots = new Set<ShadowRoot>();
  for (const e of elements) {
    const r = e.getRootNode();
    if (r && r.nodeType === 11 && (r as ShadowRoot).host) roots.add(r as ShadowRoot);
  }
  for (const r of roots) r.addEventListener("scroll", tick, { capture: true, passive: true });
  win?.addEventListener("resize", tick);
  return () => {
    for (const d of docs) d.removeEventListener("scroll", tick, { capture: true });
    for (const r of roots) r.removeEventListener("scroll", tick, { capture: true });
    win?.removeEventListener("resize", tick);
  };
}

function scrollSync(tree: CaptureTree, els: Element[]): Cleanup {
  const pairs: [Element, Element][] = [];
  for (const el of els) {
    const other = el.getAttribute(OP_ATTRS.scrollSync);
    const o = other && tree.get(other);
    if (o) pairs.push([scrollerFor(el, "y") ?? el, scrollerFor(o, "y") ?? o]);
  }
  if (!pairs.length) return () => {};
  let busy = false;
  const handler = (ev: Event) => {
    if (busy) return;
    const t = ev.target as Node;
    const src = t.nodeType === 9 ? (t as Document).scrollingElement : (t as Element);
    busy = true;
    for (const [a, b] of pairs) {
      if (src === a) (b.scrollTop = a.scrollTop), (b.scrollLeft = a.scrollLeft);
      else if (src === b) (a.scrollTop = b.scrollTop), (a.scrollLeft = b.scrollLeft);
    }
    requestAnimationFrame(() => (busy = false));
  };
  const docs = new Set(pairs.flat().map((e) => e.ownerDocument));
  const roots = new Set(pairs.flat().map((e) => e.getRootNode()).filter((r): r is ShadowRoot => r.nodeType === 11));
  for (const d of docs) d.addEventListener("scroll", handler, { capture: true, passive: true });
  for (const r of roots) r.addEventListener("scroll", handler, { capture: true, passive: true });
  return () => {
    for (const d of docs) d.removeEventListener("scroll", handler, { capture: true });
    for (const r of roots) r.removeEventListener("scroll", handler, { capture: true });
  };
}

function tether(tree: CaptureTree, els: Element[]): Cleanup {
  type T = { el: HTMLElement; to: Element; dx: number; dy: number; r0: DOMRect; e0: DOMRect; prev: string };
  const list: T[] = [];
  for (const el of els) {
    const raw = el.getAttribute(OP_ATTRS.tether);
    if (!raw) continue;
    const [toId, dx, dy] = raw.split(";");
    const to = toId && tree.get(toId);
    if (!to) continue;
    const h = el as HTMLElement;
    list.push({ el: h, to, dx: Number(dx) || 0, dy: Number(dy) || 0, r0: to.getBoundingClientRect(), e0: h.getBoundingClientRect(), prev: h.style.translate });
  }
  if (!list.length) return () => {};
  const update = () => {
    for (const t of list) {
      const r = t.to.getBoundingClientRect();
      const [cx, cy] = (t.el.style.translate || "0px 0px").split(" ").map((v) => parseFloat(v) || 0);
      const e = t.el.getBoundingClientRect();
      // Where the element is without our translate, then move it by however far its anchor moved.
      const ex = e.left - (cx ?? 0) - t.e0.left, ey = e.top - (cy ?? 0) - t.e0.top;
      t.el.style.translate = `${r.left - t.r0.left - ex + t.dx}px ${r.top - t.r0.top - ey + t.dy}px`;
    }
  };
  update();
  const off = onAnyScroll([...els.slice(0, 1), ...list.flatMap((t) => [t.el, t.to])], update);
  return () => {
    off();
    for (const t of list) t.el.style.translate = t.prev;
  };
}

function typing(els: Element[], opts: PlayerOptions, win: Window): Cleanup {
  const targets = els.filter((e) => e.hasAttribute(OP_ATTRS.animate));
  if (!targets.length) return () => {};
  const reduced = opts.reducedMotion ?? !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return () => {};
  const timers: number[] = [];
  const restore: Cleanup[] = [];
  const IO = (win as unknown as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver;
  const observers: IntersectionObserver[] = [];
  for (const el of targets) {
    const delay = Math.max(0, Math.min(60, Number(el.getAttribute(OP_ATTRS.animate)) || 0)) * 1000;
    const field = tagOf(el) === "input" ? (el as HTMLInputElement) : null;
    // Text nodes under the element, in order, with their full text.
    const nodes: [Text, string][] = [];
    if (!field) {
      const walker = el.ownerDocument.createTreeWalker(el, 4 /* SHOW_TEXT */);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n as Text).data.trim()) nodes.push([n as Text, (n as Text).data]);
    }
    const full = field ? field.value : nodes.map(([, s]) => s).join("");
    if (!full) continue;
    const set = (k: number) => {
      if (field) return void (field.value = full.slice(0, k));
      let left = k;
      for (const [n, s] of nodes) {
        n.data = s.slice(0, Math.max(0, left));
        left -= s.length;
      }
    };
    set(0);
    restore.push(() => set(full.length));
    const step = Math.min(opts.typingMs ?? 45, 4000 / full.length);
    const start = () => {
      let k = 0;
      const tick = () => {
        k++;
        set(k);
        if (k < full.length) timers.push(win.setTimeout(tick, step));
      };
      timers.push(win.setTimeout(tick, delay));
    };
    if (IO) {
      const io = new IO((entries) => {
        if (entries.some((e) => e.isIntersecting)) io.disconnect(), start();
      });
      io.observe(el);
      observers.push(io);
    } else start();
  }
  return () => {
    for (const t of timers) win.clearTimeout(t);
    for (const o of observers) o.disconnect();
    for (const r of restore) r();
  };
}

/** The real video players, laid over their placeholders in the parent page and kept in place as things scroll. */
function embeds(frame: HTMLIFrameElement, els: Element[], host: Document): Cleanup {
  const boxes = els.filter((e) => e.hasAttribute(OP_ATTRS.embed));
  if (!boxes.length) return () => {};
  const layer = host.createElement("div");
  layer.setAttribute("data-cf-embeds", "");
  layer.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:1;pointer-events:none";
  frame.insertAdjacentElement("afterend", layer);
  const players = boxes.map((b) => {
    const f = host.createElement("iframe");
    f.src = b.getAttribute(OP_ATTRS.embed)!;
    f.title = b.getAttribute("aria-label") || "Video";
    f.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media";
    f.allowFullscreen = true;
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.style.cssText = "position:absolute;border:0;pointer-events:auto;border-radius:8px";
    layer.appendChild(f);
    return [b, f] as const;
  });
  const place = () => {
    const fr = frame.getBoundingClientRect();
    const scale = frame.clientWidth ? fr.width / frame.clientWidth : 1;
    const base = layer.getBoundingClientRect(); // a transformed ancestor moves "fixed": measure where 0,0 really is
    for (const [b, f] of players) {
      const r = b.getBoundingClientRect();
      const left = fr.left + frame.clientLeft * scale + r.left * scale - base.left;
      const top = fr.top + frame.clientTop * scale + r.top * scale - base.top;
      Object.assign(f.style, { left: `${left}px`, top: `${top}px`, width: `${r.width * scale}px`, height: `${r.height * scale}px` });
      // Clip to the frame, so a video scrolled out of the capture doesn't hang over the page.
      const ct = Math.max(0, fr.top - (top + base.top)), cl = Math.max(0, fr.left - (left + base.left));
      const cb = Math.max(0, top + base.top + r.height * scale - fr.bottom), cr = Math.max(0, left + base.left + r.width * scale - fr.right);
      f.style.clipPath = `inset(${ct}px ${cr}px ${cb}px ${cl}px)`;
      f.style.visibility = b.getAttribute(OP_ATTRS.hidden) !== null || r.width === 0 ? "hidden" : "visible";
    }
  };
  place();
  const offInner = onAnyScroll(els.slice(0, 1).concat(boxes), place);
  const win = host.defaultView!;
  let queued = false;
  const outer = () => {
    if (queued) return;
    queued = true;
    win.requestAnimationFrame(() => ((queued = false), place()));
  };
  win.addEventListener("scroll", outer, { capture: true, passive: true });
  win.addEventListener("resize", outer);
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(outer) : null;
  ro?.observe(frame);
  return () => {
    offInner();
    win.removeEventListener("scroll", outer, { capture: true });
    win.removeEventListener("resize", outer);
    ro?.disconnect();
    layer.remove();
  };
}
