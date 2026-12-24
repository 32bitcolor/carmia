/**
 * Moving the capture bar: drag it by any part (its buttons still work as buttons), or with the arrow keys on its handle.
 * Where it was left is remembered in this browser as a share of the free space, so it lands in the same place on other
 * pages and window sizes, and never off the screen.
 */
export interface BarPlace {
  /** 0 is the left or top edge, 1 the right or bottom. */
  x: number;
  y: number;
}
const KEY = "barPlace";
const EDGE = 8;
/** A press that moves less than this is a click. */
const SLOP = 5;
const STEP = 24;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

export class BarMover {
  /** Null: its usual place, bottom center. */
  place: BarPlace | null = null;

  constructor(private host: HTMLElement, private wrap: HTMLElement, private bar: HTMLElement) {
    bar.addEventListener("pointerdown", (e) => this.press(e));
    bar.addEventListener("dblclick", (e) => (e.target as Element).closest('[data-k="move"]') && this.set(null));
    // The bar grows and shrinks (a notice, a longer mode name, a narrow window): keep it on the screen.
    new ResizeObserver(() => this.apply()).observe(bar);
    addEventListener("resize", () => this.apply());
    // Moved in another tab, or remembered from before.
    void chrome.storage.local.get(KEY).then((s) => this.read(s[KEY]), () => {});
    chrome.storage.onChanged.addListener((c, area) => area === "local" && c[KEY] && !this.dragging && this.read(c[KEY].newValue));
  }

  private dragging = false;
  private read(v: unknown) {
    const p = v as Partial<BarPlace> | undefined;
    this.place = typeof p?.x === "number" && typeof p.y === "number" && Number.isFinite(p.x + p.y) ? { x: clamp(p.x), y: clamp(p.y) } : null;
    this.apply();
  }

  private free() {
    const r = this.bar.getBoundingClientRect();
    return { w: Math.max(0, innerWidth - r.width - EDGE * 2), h: Math.max(0, innerHeight - r.height - EDGE * 2), r };
  }

  apply() {
    const { style } = this.host;
    const p = this.place;
    if (!p) for (const k of ["left", "right", "top", "bottom"]) style.removeProperty(k);
    else {
      const { w, h } = this.free();
      style.left = `${EDGE + Math.round(p.x * w)}px`;
      style.top = `${EDGE + Math.round(p.y * h)}px`;
      style.right = style.bottom = "auto";
    }
    this.wrap.classList.toggle("moved", !!p);
    // Notices and panels open on the side with more room, and no taller than it.
    const r = this.bar.getBoundingClientRect();
    const above = r.top, under = innerHeight - r.bottom;
    this.wrap.classList.toggle("below", under > above);
    this.wrap.style.setProperty("--room", `${Math.max(120, Math.round(Math.max(above, under)) - 16)}px`);
  }

  set(p: BarPlace | null) {
    this.place = p && { x: clamp(p.x), y: clamp(p.y) };
    this.apply();
    void (p ? chrome.storage.local.set({ [KEY]: this.place }) : chrome.storage.local.remove(KEY)).catch(() => {});
  }

  /** To the top or bottom edge, keeping its side: for people who can't drag. */
  toEdge(edge: "top" | "bottom") {
    if (edge === "bottom" && (this.place?.x ?? 0.5) === 0.5) return this.set(null);
    this.set({ x: this.place?.x ?? 0.5, y: edge === "top" ? 0 : 1 });
  }
  get atTop() {
    const r = this.bar.getBoundingClientRect();
    return r.top + r.height / 2 < innerHeight / 2;
  }

  /** Arrow keys on the handle; Home puts it back. */
  key(e: KeyboardEvent) {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === "Home") return e.preventDefault(), this.set(null);
    if (!by) return;
    e.preventDefault();
    const { w, h, r } = this.free();
    const step = e.shiftKey ? STEP * 4 : STEP;
    this.set({ x: w ? (r.left - EDGE + by[0]! * step) / w : 0.5, y: h ? (r.top - EDGE + by[1]! * step) / h : 1 });
  }

  private press(e: PointerEvent) {
    // A menu of the browser's own opens from the mode list: it isn't part of a drag.
    if (e.button !== 0 || (e.target as Element).closest("select")) return;
    const { r } = this.free();
    const from = { x: e.clientX, y: e.clientY };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      if (!this.dragging) {
        if (Math.hypot(m.clientX - from.x, m.clientY - from.y) < SLOP) return;
        this.dragging = true;
        // Every move comes here now, also over the page's frames.
        this.bar.setPointerCapture(e.pointerId);
        this.wrap.classList.add("dragging");
      }
      m.preventDefault();
      const { w, h } = this.free();
      this.place = { x: w ? clamp((r.left + m.clientX - from.x - EDGE) / w) : 0.5, y: h ? clamp((r.top + m.clientY - from.y - EDGE) / h) : 1 };
      this.apply();
    };
    const done = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return;
      removeEventListener("pointermove", move, true);
      for (const t of ["pointerup", "pointercancel"] as const) removeEventListener(t, done, true);
      if (!this.dragging) return;
      this.dragging = false;
      this.wrap.classList.remove("dragging");
      this.set(this.place);
      // Letting go over a button isn't pressing it.
      const eat = (c: Event) => (c.stopPropagation(), c.preventDefault());
      this.wrap.addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => this.wrap.removeEventListener("click", eat, { capture: true }), 50);
    };
    // Hold the pointer from the start, so a quick drag over one of the page's frames isn't lost. Not on a button: its
    // click would then go to the bar.
    if (!(e.target as Element).closest("button")) this.bar.setPointerCapture(e.pointerId);
    addEventListener("pointermove", move, true);
    for (const t of ["pointerup", "pointercancel"] as const) addEventListener(t, done, true);
  }
}
