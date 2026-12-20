/**
 * The capture bar's interface: the bar itself, notices and hints above it, the capture list (grouped by simulation,
 * with each capture's step), the screen-size panel, and the Cancel, New simulation and Finish dialogs.
 *
 * It lives in a closed shadow root (content.ts makes the host). Capturing itself happens in content.ts, which calls
 * `capture` here for the Capture button; everything else the bar does through the service worker (`send`).
 */
import { aspectRatio, RECOMMENDED_VIEWPORT, STEP_TYPE_LABELS, STEP_TYPES, VIEWPORT_LIMITS, captureBlockedReason, type StepType } from "@carmia/capture";
import { CAPTURE_MODES, isClickMode, isScreenshotMode, type CaptureMode, type Session, type SessionCapture, type SessionMessage, type Settings, type SimGroup } from "../protocol";
import { BAR_CSS } from "./styles";

type Child = Node | string | null | undefined | false | 0;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k in el && typeof v !== "string") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c) el.append(c);
  return el;
}

const ICON: Record<string, string> = {
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>',
  list: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
};
function icon(name: keyof typeof ICON) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICON[name]!;
  return s;
}

const mac = /Mac/i.test(navigator.platform);
export const CAPTURE_KEY = mac ? "Cmd+Shift+C" : "Ctrl+Shift+C";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** After this many captures in one simulation, suggest starting another. */
export const LONG_SIMULATION = 15;

interface Notice {
  id: string;
  kind: "info" | "err" | "hint" | "note";
  title?: string;
  text: string;
  actions?: { label: string; primary?: boolean; run: () => void }[];
  /** Dismissible (×); `onClose` runs when dismissed. */
  close?: boolean;
  onClose?: () => void;
  /** Disappears after this many ms. */
  ttl?: number;
}

export interface BarDeps {
  send: <R>(m: SessionMessage | { type: "finish" }) => Promise<R>;
  /** The Capture button (content.ts captures in the session's mode). */
  capture: () => void;
  /** The bar was closed (session over). */
  closed: () => void;
}

export class Bar {
  readonly host: HTMLElement;
  private root: ShadowRoot;
  private wrap!: HTMLDivElement;
  private notesEl!: HTMLDivElement;
  private barEl!: HTMLDivElement;
  private panelEl: HTMLDivElement | null = null;
  private dialogEl: HTMLDivElement | null = null;
  private flashEl!: HTMLDivElement;
  session: Session | null = null;
  settings: Settings = {};
  busy = 0;
  private notices = new Map<string, Notice>();
  private timers = new Map<string, number>();
  private panel: "list" | "viewport" | null = null;
  private detail: string | null = null;
  private thumbs = new Map<string, ImageBitmap | null>();
  private returnFocus: HTMLElement | null = null;

  constructor(private deps: BarDeps) {
    this.host = document.createElement("carmia-capture-bar");
    this.host.setAttribute("data-cf-ignore", "");
    this.root = this.host.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = BAR_CSS;
    this.flashEl = h("div", { class: "flash" });
    this.wrap = h("div", { class: "wrap" });
    this.notesEl = h("div", { class: "notes", "aria-live": "polite" });
    this.barEl = h("div", { class: "bar", role: "toolbar", "aria-label": "Carmia capture" });
    this.wrap.append(this.notesEl, this.barEl);
    this.root.append(style, this.wrap, this.flashEl);
    // Keys typed in the bar are the bar's: the app's own shortcuts never see them.
    for (const t of ["keydown", "keyup", "keypress"]) this.root.addEventListener(t, (e) => {
      if ((e as KeyboardEvent).key === "Escape") this.escape();
      e.stopPropagation();
    });
    // So that a window resize updates the size shown and the "larger than recommended" notice.
    addEventListener("resize", () => {
      this.checkSize();
      if (this.panel === "viewport") this.renderPanel();
      else this.renderBar();
    });
  }

  /* ------------------------------------------------------------------ state */

  mount(session: Session) {
    (document.body ?? document.documentElement).appendChild(this.host);
    this.setSession(session);
    this.renderNotes();
    this.offerResize();
    this.checkSize();
  }

  unmount() {
    this.host.remove();
    this.deps.closed();
  }

  setSession(s: Session | null) {
    const prev = this.session;
    this.session = s;
    if (!s) return this.unmount();
    // A simulation that just got long: suggest a new one (once per simulation).
    const n = s.captures.filter((c) => c.groupKey === s.activeGroup).length;
    if (n >= LONG_SIMULATION && !(s.nudged ?? []).includes(s.activeGroup) && prev) {
      void this.deps.send({ type: "session-flag", flag: "nudged", value: s.activeGroup });
      this.info("long", "Many captures in this simulation", "Concise simulations (8–15 steps) work best. Start a new one for the next task.", [{ label: "New simulation", primary: true, run: () => this.openNewGroup() }]);
    }
    this.renderBar();
    this.renderNotes();
    if (this.panel) this.renderPanel();
  }

  setSettings(s: Settings) {
    this.settings = s;
    this.renderNotes();
  }

  private get mode(): CaptureMode {
    return this.session?.mode ?? "click";
  }
  private get group(): SimGroup | undefined {
    return this.session?.groups.find((g) => g.key === this.session!.activeGroup);
  }
  /** Why this page can't be captured (the organization's policy), or null. */
  get blocked(): string | null {
    return captureBlockedReason(location.href, this.session?.policy);
  }

  /* ------------------------------------------------------------------ notices */

  /** A short message on the bar ("Captured"). Errors stay longer. */
  say(text: string, error = false, title?: string) {
    this.notify({ id: error ? "error" : "say", kind: error ? "err" : "note", text, title, ttl: error ? 8000 : 1800, close: error });
  }
  /** An informational notice (hidden by the "Hide info hints" setting); dismissed ones stay dismissed this session. */
  info(id: string, title: string, text: string, actions?: Notice["actions"]) {
    if (this.settings.hideInfoHints || this.session?.dismissed?.includes(id)) return;
    this.notify({ id, kind: "info", title, text, actions, close: true, onClose: () => void this.deps.send({ type: "session-flag", flag: "dismissed", value: id }) });
  }
  notify(n: Notice) {
    this.notices.set(n.id, n);
    clearTimeout(this.timers.get(n.id));
    if (n.ttl) this.timers.set(n.id, window.setTimeout(() => this.dismiss(n.id), n.ttl));
    this.renderNotes();
  }
  dismiss(id: string) {
    this.notices.delete(id);
    this.renderNotes();
  }

  private renderNotes() {
    const s = this.session;
    if (!s) return;
    const list: Notice[] = [];
    const blocked = this.blocked;
    if (blocked) list.push({ id: "blocked", kind: "err", title: "Capturing is off on this site", text: blocked });
    else if (isClickMode(s.mode) && s.paused) list.push({ id: "paused", kind: "note", text: `${s.mode === "click" ? "Click to capture" : "Click to screenshot"} paused. Click ▶ to resume capturing.` });
    else if (!this.settings.hideHotkeyHints && !s.hintDismissed) {
      const what = isScreenshotMode(s.mode) ? "screenshot" : "capture";
      const text = isClickMode(s.mode) ? `Each click captures. Shift+click or ${CAPTURE_KEY} to ${what} without clicking through` : `Shift+click or ${CAPTURE_KEY} to ${what}`;
      list.push({ id: "hint", kind: "hint", text, close: true, onClose: () => void this.deps.send({ type: "session-flag", flag: "hintDismissed" }) });
    }
    list.push(...this.notices.values());
    this.notesEl.replaceChildren(
      ...list.map((n) =>
        h(
          "div",
          { class: `note ${n.kind}`, role: n.kind === "err" ? "alert" : "status", "data-note": n.id },
          h("div", { class: "body" }, n.title && h("span", { class: "title" }, n.title), n.text),
          (n.actions?.length || n.close) &&
            h(
              "div",
              { class: "acts" },
              ...(n.actions ?? []).map((a) => h("button", { type: "button", class: `act${a.primary ? " primary" : ""}`, onclick: () => (this.dismiss(n.id), a.run()) }, a.label)),
              n.close && h("button", { type: "button", class: "close", "aria-label": "Dismiss", title: "Dismiss", onclick: () => (this.dismiss(n.id), n.onClose?.()) }, icon("x")),
            ),
        ),
      ),
    );
  }

  /* ------------------------------------------------------------------ the bar */

  renderBar() {
    const s = this.session;
    if (!s) return;
    const focused = this.root.activeElement?.getAttribute("data-k");
    const g = this.group;
    const inGroup = s.captures.filter((c) => c.groupKey === s.activeGroup).length;
    const blocked = !!this.blocked;
    const shot = isScreenshotMode(s.mode);
    const modeSel = h("select", { class: "mode", "aria-label": "Capture mode", "data-k": "mode", title: "Capture mode" });
    for (const grp of ["Web capture", "Media capture"] as const) {
      const og = h("optgroup", { label: grp });
      for (const m of CAPTURE_MODES.filter((x) => x.group === grp)) og.append(h("option", { value: m.id, selected: m.id === s.mode }, m.label));
      if (grp === "Media capture") og.append(h("option", { value: "video", disabled: true }, "Video (coming later)"));
      modeSel.append(og);
    }
    modeSel.value = s.mode;
    modeSel.addEventListener("change", async () => {
      const r = await this.deps.send<Session | { ok: false; error: string }>({ type: "set-mode", mode: modeSel.value as CaptureMode });
      if (r && "tabId" in r) this.setSession(r);
    });
    const clickMode = isClickMode(s.mode);
    this.barEl.replaceChildren(
      ...([
      h("span", { class: "brand" }, h("span", { class: `dot${blocked ? " blocked" : clickMode && s.paused ? " paused" : ""}`, "aria-hidden": "true" }), "Carmia"),
      h(
        "button",
        { type: "button", class: "sim", "data-k": "sim", title: "Active simulation: open the captures", "aria-label": `Active simulation: ${g?.name || "Simulation"}, ${plural(inGroup, "capture")}`, onclick: () => this.togglePanel("list") },
        h("span", { class: "name" }, g?.name || "Simulation"),
        h("span", { class: "n" }, String(inGroup)),
      ),
      modeSel,
      clickMode &&
        h(
          "button",
          { type: "button", class: "tb pause", "data-k": "pause", "aria-label": s.paused ? "Resume click to capture" : "Pause click to capture", title: s.paused ? "Resume" : "Pause", onclick: () => this.setPaused(!s.paused) },
          icon(s.paused ? "play" : "pause"),
        ),
      h(
        "button",
        { type: "button", class: "snap", "data-k": "snap", disabled: blocked, title: `${shot ? "Take a screenshot" : "Capture this screen"} (${CAPTURE_KEY})`, onclick: () => this.deps.capture() },
        icon("camera"),
        shot ? "Screenshot" : "Capture",
      ),
      h("span", { class: "sep", "aria-hidden": "true" }),
      h(
        "button",
        { type: "button", class: "tb count", "data-k": "list", "aria-expanded": String(this.panel === "list"), "aria-label": `Captures in this session: ${s.captures.length}`, title: "Captures in this session", onclick: () => this.togglePanel("list") },
        icon("list"),
        `${s.captures.length}${this.busy ? ` · saving ${this.busy}…` : ""}`,
      ),
      h(
        "button",
        { type: "button", class: "tb vpbtn", "data-k": "viewport", "aria-expanded": String(this.panel === "viewport"), "aria-label": `Screen size: ${innerWidth} by ${innerHeight}`, title: "Screen size", onclick: () => this.togglePanel("viewport") },
        icon("screen"),
        `${innerWidth} × ${innerHeight}`,
      ),
      h("button", { type: "button", class: "tb newsim", "data-k": "newsim", title: "Start a new simulation", onclick: () => this.openNewGroup() }, icon("plus"), "New simulation"),
      h("button", { type: "button", class: "done", "data-k": "finish", onclick: () => this.finish() }, "Finish"),
      h("button", { type: "button", class: "x cancel", "data-k": "cancel", "aria-label": "Cancel session", title: "Cancel session", onclick: () => this.openCancel() }, icon("x")),
      ].filter(Boolean) as Node[]),
    );
    if (focused) this.root.querySelector<HTMLElement>(`[data-k="${focused}"]`)?.focus();
  }

  /** The white flash that says "captured". */
  flash() {
    this.flashEl.classList.add("on");
    requestAnimationFrame(() => requestAnimationFrame(() => this.flashEl.classList.remove("on")));
  }

  /** Hide the bar while Chrome takes a picture of the tab, then show it again. */
  async hiddenWhile<T>(fn: () => Promise<T>): Promise<T> {
    this.host.classList.add("hidden");
    this.host.style.setProperty("visibility", "hidden", "important");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    try {
      return await fn();
    } finally {
      this.host.classList.remove("hidden");
      this.host.style.removeProperty("visibility");
    }
  }

  private async setPaused(paused: boolean) {
    const r = await this.deps.send<Session>({ type: "pause", paused });
    if (r && "tabId" in r) this.setSession(r);
  }

  /* ------------------------------------------------------------------ panels */

  private togglePanel(p: "list" | "viewport") {
    this.panel = this.panel === p ? null : p;
    this.detail = null;
    this.renderPanel();
    this.renderBar();
  }

  private closePanel() {
    const was = this.panel;
    this.panel = null;
    this.detail = null;
    this.renderPanel();
    this.renderBar();
    if (was) this.root.querySelector<HTMLElement>(`[data-k="${was === "list" ? "list" : "viewport"}"]`)?.focus();
  }

  private renderPanel() {
    this.panelEl?.remove();
    this.panelEl = null;
    if (!this.panel || !this.session) return;
    const el = this.panel === "list" ? (this.detail ? this.captureDetail(this.detail) : this.captureList()) : this.viewportPanel();
    if (!el) return;
    this.panelEl = el;
    this.wrap.append(el);
  }

  private captureList() {
    const s = this.session!;
    const groups = s.groups.filter((g) => g.key === s.activeGroup || s.captures.some((c) => c.groupKey === g.key));
    const el = h(
      "div",
      { class: "panel list", role: "region", "aria-label": "Captures in this session" },
      h("header", {}, h("span", { class: "grow" }, "Captures ", h("span", { class: "muted" }, `· ${s.captures.length}`)), h("button", { type: "button", class: "ib", "aria-label": "Close captures", onclick: () => this.closePanel() }, icon("x"))),
    );
    for (const g of groups) {
      const caps = s.captures.filter((c) => c.groupKey === g.key);
      const sec = h("section", { class: "group", "data-group": g.name }, h("h3", {}, g.name || "Simulation", g.key === s.activeGroup && h("span", { class: "badge" }, "Active")));
      if (!caps.length) sec.append(h("p", { class: "empty" }, "Capture a step to start this simulation."));
      else
        sec.append(
          h(
            "ol",
            { class: "items" },
            ...caps.map((c) =>
              h(
                "li",
                {},
                h(
                  "button",
                  { type: "button", class: "item", "data-capture": c.id, "aria-label": `Screen ${c.position}: ${c.title || "Untitled"}. ${c.stepText ? `Step: ${c.stepText}` : "No step text yet"}`, onclick: () => this.openDetail(c.id) },
                  this.thumb(c),
                  h("span", { class: "meta" }, h("span", { class: "t" }, `${c.position}. ${c.title || "Untitled"}`), h("span", { class: "s" }, c.stepText || (c.kind === "image" ? "Screenshot · no step text" : "No step text"))),
                ),
              ),
            ),
          ),
        );
      el.append(sec);
    }
    void this.loadThumbs(s.captures);
    return el;
  }

  private openDetail(id: string) {
    this.detail = id;
    this.renderPanel();
    this.panelEl?.querySelector<HTMLElement>("textarea")?.focus();
  }

  private captureDetail(id: string) {
    const c = this.session!.captures.find((x) => x.id === id);
    if (!c) {
      this.detail = null;
      return this.captureList();
    }
    const area = h("textarea", { id: "cf-step", placeholder: c.clicked ? `e.g. Select the ${c.clicked}` : "What should the learner do or notice here?" });
    area.value = c.stepText;
    const seg = h("div", { class: "seg", role: "radiogroup", "aria-label": "Step type" });
    for (const t of STEP_TYPES) seg.append(h("label", {}, h("input", { type: "radio", name: "cf-step-type", value: t, checked: c.stepType === t }), STEP_TYPE_LABELS[t]));
    const save = async () => {
      const stepType = (seg.querySelector<HTMLInputElement>("input:checked")?.value ?? "tooltip") as StepType;
      const r = await this.deps.send<Session | { ok: false; error: string }>({ type: "update-capture", id, stepText: area.value, stepType });
      if (r && "tabId" in r) {
        this.closePanel();
        this.setSession(r);
        this.say("Step saved");
      } else this.say((r as { error?: string })?.error ?? "That step didn't save.", true);
    };
    const del = async () => {
      const r = await this.deps.send<Session | { ok: false; error: string }>({ type: "delete-capture", id });
      if (r && "tabId" in r) {
        this.detail = null;
        this.setSession(r);
        this.say("Capture deleted");
      } else this.say((r as { error?: string })?.error ?? "That capture wasn't deleted.", true);
    };
    const big = this.thumb(c, true);
    return h(
      "div",
      { class: "panel list detail-panel", role: "region", "aria-label": `Screen ${c.position}` },
      h(
        "header",
        {},
        h("button", { type: "button", class: "ib", "aria-label": "Back to captures", onclick: () => ((this.detail = null), this.renderPanel()) }, icon("back")),
        h("span", { class: "grow" }, `Screen ${c.position}`, h("span", { class: "muted" }, ` · ${c.title || "Untitled"}`)),
        h("button", { type: "button", class: "ib", "aria-label": "Close captures", onclick: () => this.closePanel() }, icon("x")),
      ),
      h(
        "div",
        { class: "detail" },
        big,
        h("fieldset", {}, h("legend", {}, "Step type"), seg),
        h("div", { style: "display:grid;gap:4px" }, h("label", { class: "lbl", for: "cf-step" }, "Step text"), area),
        h("div", { class: "row" }, h("button", { type: "button", class: "btn danger del", onclick: del }, "Delete capture"), h("span", { class: "spacer" }), h("button", { type: "button", class: "btn primary save", onclick: save }, "Save and continue")),
      ),
    );
  }

  /** A capture's thumbnail (a canvas: page CSP can't block it), or its step number when there's none. */
  private thumb(c: SessionCapture, big = false) {
    const bmp = this.thumbs.get(c.ref);
    if (!bmp) return h("span", { class: `thumb ph${big ? " big" : ""}`, "data-ref": c.ref, "aria-hidden": "true" }, String(c.position));
    const cv = h("canvas", { class: `thumb${big ? " big" : ""}`, width: bmp.width, height: bmp.height, "aria-hidden": "true" });
    cv.getContext("2d")!.drawImage(bmp, 0, 0);
    return cv;
  }

  private async loadThumbs(caps: SessionCapture[]) {
    const want = caps.map((c) => c.ref).filter((r) => !this.thumbs.has(r));
    if (!want.length) return;
    for (const r of want) this.thumbs.set(r, null);
    const got = await this.deps.send<Record<string, string>>({ type: "thumbs", refs: want }).catch(() => ({}) as Record<string, string>);
    let any = false;
    for (const [ref, b64] of Object.entries(got ?? {})) {
      try {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
        this.thumbs.set(ref, await createImageBitmap(new Blob([bytes], { type: "image/jpeg" })));
        any = true;
      } catch {
        /* no thumbnail */
      }
    }
    for (const r of want) if (!this.thumbs.get(r)) this.thumbs.delete(r);
    if (any && this.panel === "list") this.renderPanel();
  }

  private viewportPanel() {
    const s = this.session!;
    const L = VIEWPORT_LIMITS;
    const col = s.collectionViewport;
    const w = h("input", { type: "number", min: L.minWidth, max: L.maxWidth, value: String(innerWidth), "aria-label": "Width", id: "cf-vw" });
    const hh = h("input", { type: "number", min: L.minHeight, max: L.maxHeight, value: String(innerHeight), "aria-label": "Height", id: "cf-vh" });
    const ratio = h("span", { class: "ratio", "aria-live": "polite" });
    const upd = () => (ratio.textContent = aspectRatio(Number(w.value), Number(hh.value)));
    w.addEventListener("input", upd);
    hh.addEventListener("input", upd);
    upd();
    const presets: { label: string; w: number; h: number }[] = [];
    if (col.width && col.height) presets.push({ label: `Collection (${col.width} × ${col.height})`, w: col.width, h: col.height });
    for (const [pw, ph] of [[1280, 720], [1280, 800], [1440, 900]] as const) if (pw !== col.width || ph !== col.height) presets.push({ label: `${pw} × ${ph}`, w: pw, h: ph });
    return h(
      "div",
      { class: "panel vp-panel", role: "region", "aria-label": "Screen size" },
      h("header", {}, h("span", { class: "grow" }, "Screen size"), h("button", { type: "button", class: "ib", "aria-label": "Close screen size", onclick: () => this.closePanel() }, icon("x"))),
      h(
        "div",
        { class: "vp" },
        h("div", { class: "dims" }, h("label", { for: "cf-vw" }, "Width", w), h("span", { class: "times" }, "×"), h("label", { for: "cf-vh" }, "Height", hh), ratio),
        h(
          "div",
          { class: "chips" },
          ...presets.map((p) => h("button", { type: "button", class: "chip", "data-preset": p.label.startsWith("Collection") ? "collection" : `${p.w}x${p.h}`, "aria-pressed": String(p.w === innerWidth && p.h === innerHeight), onclick: () => ((w.value = String(p.w)), (hh.value = String(p.h)), upd()) }, p.label)),
        ),
        h("p", { class: "muted", style: "margin:0;font-size:12.5px" }, `This tab is ${innerWidth} × ${innerHeight}. Sizes from ${L.minWidth} × ${L.minHeight} to ${L.maxWidth} × ${L.maxHeight}; up to ${RECOMMENDED_VIEWPORT.width} × ${RECOMMENDED_VIEWPORT.height} is recommended.`),
        h("div", { class: "row end" }, h("button", { type: "button", class: "btn primary resize", onclick: () => void this.resizeTo(Number(w.value), Number(hh.value)) }, "Resize")),
      ),
    );
  }

  /** Resize the window so this tab's page is width × height (measured, and tried again if Chrome's chrome got in the way). */
  async resizeTo(width: number, height: number) {
    const L = VIEWPORT_LIMITS;
    if (!(width >= L.minWidth && width <= L.maxWidth && height >= L.minHeight && height <= L.maxHeight)) return this.say(`Choose a size from ${L.minWidth} × ${L.minHeight} to ${L.maxWidth} × ${L.maxHeight}.`, true);
    for (let i = 0; i < 3 && (innerWidth !== width || innerHeight !== height); i++) {
      const r = await this.deps.send<{ ok: boolean; error?: string }>({ type: "resize", width, height, inner: { width: innerWidth, height: innerHeight }, screen: { left: (screen as Screen & { availLeft?: number }).availLeft ?? 0, top: (screen as Screen & { availTop?: number }).availTop ?? 0, width: screen.availWidth, height: screen.availHeight } });
      if (!r?.ok) return this.say(r?.error ?? "Chrome couldn't resize the window.", true);
      await new Promise<void>((res) => {
        const t = setTimeout(res, 800);
        addEventListener("resize", () => (clearTimeout(t), setTimeout(res, 120)), { once: true });
      });
    }
    this.renderBar();
    if (this.panel === "viewport") this.renderPanel();
    if (innerWidth === width && innerHeight === height) this.say(`Resized to ${width} × ${height}`);
    else this.say(`Chrome made the page ${innerWidth} × ${innerHeight}, not ${width} × ${height}. The screen may be too small, or the page zoomed.`, true);
  }

  /** "Resize to match collection?" once per session, when this tab's size differs from the collection's. */
  private offerResize() {
    const s = this.session;
    const col = s?.collectionViewport;
    if (!s || s.resizeOffered || !col?.width || !col.height || (col.width === innerWidth && col.height === innerHeight)) return;
    void this.deps.send({ type: "session-flag", flag: "resizeOffered" });
    this.notify({
      id: "match",
      kind: "info",
      title: "Resize to match collection?",
      text: `This tab is ${innerWidth} × ${innerHeight}; the collection's screens are ${col.width} × ${col.height}.`,
      actions: [{ label: "Resize", primary: true, run: () => void this.resizeTo(col.width, col.height) }],
      close: true,
    });
  }

  private checkSize() {
    if (innerWidth > RECOMMENDED_VIEWPORT.width || innerHeight > RECOMMENDED_VIEWPORT.height)
      this.info("large", "Screen size larger than recommended", `Screens over ${RECOMMENDED_VIEWPORT.width} × ${RECOMMENDED_VIEWPORT.height} look small in a course.`, [{ label: "Screen size", run: () => this.panel !== "viewport" && this.togglePanel("viewport") }]);
    else if (this.notices.has("large")) this.dismiss("large");
  }

  /* ------------------------------------------------------------------ dialogs */

  private openDialog(content: HTMLElement, label: string, focus?: HTMLElement) {
    this.closeDialog();
    this.returnFocus = this.root.activeElement as HTMLElement | null;
    content.classList.add("dialog");
    content.setAttribute("role", "dialog");
    content.setAttribute("aria-modal", "true");
    content.setAttribute("aria-label", label);
    this.dialogEl = h("div", { class: "scrim", onclick: (e: Event) => e.target === this.dialogEl && this.closeDialog() }, content);
    this.root.append(this.dialogEl);
    (focus ?? content.querySelector<HTMLElement>("input, button"))?.focus();
  }
  private closeDialog() {
    if (!this.dialogEl) return;
    this.dialogEl.remove();
    this.dialogEl = null;
    this.returnFocus?.focus();
  }
  private escape() {
    if (this.dialogEl) this.closeDialog();
    else if (this.panel) this.closePanel();
  }

  openCancel() {
    const keep = h("button", { type: "button", class: "btn primary keep", onclick: () => this.closeDialog() }, "Continue capturing");
    this.openDialog(
      h(
        "div",
        { class: "cancel-dialog" },
        h("h2", {}, "Cancel session?"),
        h("p", {}, "We've saved the captures you've taken so far."),
        h(
          "div",
          { class: "row end" },
          h("button", { type: "button", class: "btn danger stop", onclick: async () => (this.closeDialog(), await this.deps.send({ type: "cancel" }), this.unmount()) }, "Cancel capturing"),
          keep,
        ),
      ),
      "Cancel session?",
      keep,
    );
  }

  openNewGroup() {
    const s = this.session!;
    const input = h("input", { type: "text", id: "cf-sim-name", maxlength: 120, value: `Simulation ${s.groups.filter((g) => s.captures.some((c) => c.groupKey === g.key)).length + 1}` });
    const start = async (e?: Event) => {
      e?.preventDefault();
      const r = await this.deps.send<Session>({ type: "new-group", name: input.value });
      this.closeDialog();
      if (r && "tabId" in r) {
        this.setSession(r);
        this.notify({ id: "say", kind: "note", title: "New simulation started", text: `Captures now go into “${this.group?.name}”.`, ttl: 3500 });
      }
    };
    this.openDialog(
      h(
        "form",
        { class: "newsim-dialog", onsubmit: start },
        h("h2", {}, "New simulation"),
        h("p", {}, "Captures from now on go into a new simulation. Concise simulations (8–15 steps) work best."),
        h("div", { style: "display:grid;gap:4px" }, h("label", { class: "lbl", for: "cf-sim-name" }, "Name"), input),
        h("div", { class: "row end" }, h("button", { type: "button", class: "btn", onclick: () => this.closeDialog() }, "Cancel"), h("button", { type: "submit", class: "btn primary" }, "Start simulation")),
      ),
      "New simulation",
      input,
    );
    input.select();
  }

  /** Finish: with captures, review the simulations (rename them), then Create; with none, just end. */
  async finish() {
    const s = this.session!;
    const groups = s.groups.filter((g) => s.captures.some((c) => c.groupKey === g.key));
    if (!groups.length) {
      await this.deps.send({ type: "finish" });
      return this.unmount();
    }
    const inputs = groups.map((g, i) => h("input", { type: "text", maxlength: 120, value: g.name || `Simulation ${i + 1}`, "aria-label": `Name of simulation ${i + 1}`, "data-key": g.key }));
    const create = async (e?: Event) => {
      e?.preventDefault();
      const named = groups.map((g, i) => ({ key: g.key, name: inputs[i]!.value.trim() || g.name || `Simulation ${i + 1}` }));
      const btn = this.dialogEl?.querySelector<HTMLButtonElement>(".create");
      if (btn) btn.disabled = true;
      const r = await this.deps.send<Session | { ok: false; error: string }>({ type: "rename-groups", groups: named });
      if (r && !("tabId" in r)) {
        if (btn) btn.disabled = false;
        return this.say(r.error, true);
      }
      this.closeDialog();
      await this.deps.send({ type: "finish" });
      this.unmount();
    };
    this.openDialog(
      h(
        "form",
        { class: "review-dialog", onsubmit: create },
        h("h2", {}, groups.length > 1 ? "Review your simulations" : "Review your simulation"),
        h("p", {}, `${plural(s.captures.length, "capture")} in ${plural(groups.length, "simulation")}. Name ${groups.length > 1 ? "each one" : "it"}, then create. You can change everything in Carmia later.`),
        h("ol", { class: "sims" }, ...groups.map((g, i) => h("li", {}, inputs[i]!, h("span", { class: "n" }, plural(s.captures.filter((c) => c.groupKey === g.key).length, "screen"))))),
        h("div", { class: "row end" }, h("button", { type: "button", class: "btn", onclick: () => this.closeDialog() }, "Back to capturing"), h("button", { type: "submit", class: "btn primary create" }, "Create")),
      ),
      "Review simulations",
      inputs[0],
    );
  }
}
