/**
 * The capture bar's interface: the bar itself, notices and hints above it, the capture list (each capture with its
 * preview), the screen-size and tabs panels, the menu, and the Cancel dialog.
 *
 * It lives in a closed shadow root (content.ts makes the host). Capturing itself happens in content.ts, which calls
 * `capture` here for the Capture button; everything else the bar does through the service worker (`send`).
 */
import { aspectRatio, RECOMMENDED_VIEWPORT, VIEWPORT_LIMITS, captureBlockedReason } from "@carmia/capture";
import { CAPTURE_MODES, isClickMode, isScreenshotMode, type CaptureMode, type OpenTab, type Session, type SessionCapture, type SessionMessage, type Settings } from "../protocol";
import { menuItems, menuKeys } from "../menu";
import { BarMover } from "./move";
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
  tabs: '<path d="M4 9h13M13.5 5.5L17 9l-3.5 3.5"/><path d="M20 15H7M10.5 11.5L7 15l3.5 3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5M12 16.5h.01"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  grip: '<circle cx="9" cy="6" r="1.5" fill="currentColor"/><circle cx="15" cy="6" r="1.5" fill="currentColor"/><circle cx="9" cy="12" r="1.5" fill="currentColor"/><circle cx="15" cy="12" r="1.5" fill="currentColor"/><circle cx="9" cy="18" r="1.5" fill="currentColor"/><circle cx="15" cy="18" r="1.5" fill="currentColor"/>',
  move: '<path d="M12 3v18M8.5 6.5L12 3l3.5 3.5M8.5 17.5L12 21l3.5-3.5"/>',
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
/** The capture shortcut shown on the bar: Chrome's, as set at chrome://extensions/shortcuts (setCaptureKey). */
let CAPTURE_KEY = mac ? "Option+Shift+C" : "Alt+Shift+C";
export const setCaptureKey = (k: string) => void (CAPTURE_KEY = k);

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

interface BarDeps {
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
  private mover!: BarMover;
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
  private panel: "list" | "viewport" | "tabs" | "menu" | null = null;
  private tabs: OpenTab[] | null = null;
  private detail: string | null = null;
  private thumbs = new Map<string, ImageBitmap | null>();
  private large: { ref: string; bmp: ImageBitmap | null } | null = null;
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
    this.mover = new BarMover(this.host, this.wrap, this.barEl);
    this.root.append(style, this.wrap, this.flashEl);
    // Keys typed in the bar are the bar's: the app's own shortcuts never see them.
    for (const t of ["keydown", "keyup", "keypress"]) this.root.addEventListener(t, (e) => {
      if ((e as KeyboardEvent).key === "Escape") this.escape();
      e.stopPropagation();
    });
    // A press anywhere but the menu closes it.
    addEventListener("pointerdown", (e) => this.panel === "menu" && !e.composedPath().includes(this.host) && this.closePanel(), true);
    this.root.addEventListener("pointerdown", (e) => this.panel === "menu" && !(e.target as Element).closest('.menu, [data-k="menu"]') && this.closePanel());
    // So that a window resize updates the size shown and the "larger than recommended" notice.
    addEventListener("resize", () => {
      this.checkSize();
      if (this.panel === "viewport" || this.panel === "menu") this.renderPanel();
      else this.renderBar();
    });
  }

  /* ------------------------------------------------------------------ state */

  mount(session: Session) {
    (document.body ?? document.documentElement).appendChild(this.host);
    this.setSession(session);
    this.renderNotes();
    this.recaptureIntro();
    this.collectionGone();
    this.offerResize();
    this.checkSize();
  }

  unmount() {
    this.host.remove();
    this.deps.closed();
  }

  /* ------------------------------------------------------------------ recapture */

  /** The screen the next capture replaces, or null (not recapturing, or all done). */
  private get recaptureItem() {
    const r = this.session?.recapture;
    return r ? (r.items[r.index] ?? null) : null;
  }

  /** On each page of a recapture session: which screen this is, and what to do. */
  private recaptureIntro() {
    const r = this.session?.recapture;
    if (!r) return;
    const item = this.recaptureItem;
    if (!item) return this.recaptureDone();
    this.notify({
      id: "recapture",
      kind: "info",
      title: `Recapturing screen ${item.position}${r.items.length > 1 ? ` (${r.index + 1} of ${r.items.length})` : ""}`,
      text: `“${item.name}”. Make the page look the way it did (open the same menu, select the same row), then select Recapture. Its edits carry over.`,
      actions: [
        ...(location.href !== item.url ? [{ label: "Go to its page", run: () => void this.deps.send({ type: "recapture-goto" }) }] : []),
        ...(r.items.length > 1 ? [{ label: "Skip", run: () => void this.skipRecapture() }] : []),
      ],
      close: true,
    });
  }

  private recaptureDone() {
    const r = this.session?.recapture;
    if (!r) return;
    const n = r.done.length;
    this.notify({
      id: "recapture",
      kind: "info",
      title: n ? `${n === 1 ? "Screen" : `${n} screens`} recaptured` : "Nothing recaptured",
      text: n ? `Select Finish to compare ${n === 1 ? "it" : "them"} with the old ${n === 1 ? "screen" : "screens"} in Carmia, then keep or discard each.` : "Select Finish to go back to Carmia.",
      actions: [{ label: "Finish", primary: true, run: () => void this.finish() }],
      close: true,
    });
  }

  private async skipRecapture() {
    const r = await this.deps.send<Session | { ok: false; error: string }>({ type: "recapture-skip" });
    if (r && "tabId" in r) {
      this.setSession(r);
      this.recaptureIntro();
    }
  }

  /** The collection was deleted in Carmia while capturing: nothing is lost, but it needs somewhere to go. */
  collectionGone(finishing = false) {
    const s = this.session;
    if (!s?.gone) return;
    const n = s.gone.waiting;
    const leave = finishing ? [{ label: "Finish without saving", run: () => void this.finish(true) }] : [];
    if (s.gone.to)
      return this.notify({
        id: "gone",
        kind: "err",
        title: "Not everything is saved yet",
        text: `${n} capture${n === 1 ? "" : "s"} still ${n === 1 ? "waits" : "wait"} to go to “${s.collectionName}”.`,
        actions: [{ label: "Try again", primary: true, run: () => void this.moveTo(null) }, ...leave],
      });
    this.notify({
      id: "gone",
      kind: "err",
      title: `“${s.collectionName}” was deleted in Carmia`,
      text: n ? `${n === 1 ? "Your capture is" : `Your ${n} captures are`} kept here for now. Choose where ${n === 1 ? "it goes" : "they go"}, and capturing goes on there.` : "Choose where capturing goes on.",
      actions: [
        { label: "New collection", primary: true, run: () => void this.moveTo(null) },
        { label: "Choose another", run: () => void this.chooseCollection() },
        ...leave,
      ],
    });
  }

  private async chooseCollection() {
    const list = await this.deps.send<{ id: string; name: string }[]>({ type: "collections" }).catch(() => []);
    if (!Array.isArray(list) || !list.length) return this.collectionGone(), this.say("There are no other collections yet. Choose New collection.");
    this.notify({
      id: "gone",
      kind: "err",
      title: "Go on in which collection?",
      text: "The ones used most recently:",
      actions: [...list.map((c) => ({ label: c.name.length > 32 ? `${c.name.slice(0, 31)}…` : c.name, run: () => void this.moveTo(c.id) })), { label: "Back", run: () => this.collectionGone() }],
    });
  }

  private async moveTo(id: string | null) {
    const r = await this.deps.send<{ ok: boolean; error?: string; saved?: number; session?: Session }>({ type: "move-to-collection", id }).catch(() => null);
    if (r?.ok && r.session) {
      this.setSession(r.session);
      return this.say(`${r.saved ? `${r.saved === 1 ? "Capture" : `${r.saved} captures`} saved. ` : ""}Now capturing to “${r.session.collectionName}”.`);
    }
    this.collectionGone();
    this.say(r?.error ?? "Carmia Capture didn't answer. Try again.", true);
  }

  /** A recapture saved: how its edits fared, then the next screen (or Finish). */
  recaptured(x: { position: number; carried: number; total: number; lost: number }, missingFiles: number) {
    const edits = x.total ? `${x.carried} of ${x.total} edit${x.total === 1 ? "" : "s"} carried over${x.lost ? `; ${x.lost} couldn't be (you'll see which in Carmia)` : ""}.` : "It had no edits to carry over.";
    const files = missingFiles ? ` ${missingFiles} file${missingFiles === 1 ? "" : "s"} couldn't be copied.` : "";
    this.notify({ id: "say", kind: "note", title: `Screen ${x.position} recaptured`, text: edits + files, ttl: 5000 });
    this.recaptureIntro();
  }

  setSession(s: Session | null) {
    this.session = s;
    if (!s) return this.unmount();
    this.renderBar();
    this.renderNotes();
    if (this.panel) this.renderPanel();
  }

  setSettings(s: Settings) {
    this.settings = s;
    this.renderNotes();
  }

  /** Why this page can't be captured (the organization's policy), or null. */
  get blocked(): string | null {
    return captureBlockedReason(location.href, this.session?.policy);
  }

  /* ------------------------------------------------------------------ notices */

  /** A short message on the bar ("Captured"). Errors stay longer. */
  say(text: string, error = false, title?: string) {
    this.notify({ id: error ? "error" : "say", kind: error ? "err" : "note", text, title, ttl: error ? 8000 : 1800, close: error, actions: error ? [{ label: "Get help", run: () => void this.deps.send({ type: "open-help" }) }] : undefined });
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
    // Newest three notices; the shortcut hint goes last, as a quiet footer.
    list.push(...[...this.notices.values()].slice(-3));
    if (!blocked && !(isClickMode(s.mode) && s.paused) && !this.settings.hideHotkeyHints && !s.hintDismissed) {
      const what = isScreenshotMode(s.mode) ? "screenshot" : "capture";
      const keys = CAPTURE_KEY ? `Shift+click or ${CAPTURE_KEY}` : "Shift+click";
      const text = isClickMode(s.mode) ? `Each click captures. ${keys} to ${what} without clicking through` : `${keys} to ${what}`;
      list.push({ id: "hint", kind: "hint", text, close: true, onClose: () => void this.deps.send({ type: "session-flag", flag: "hintDismissed" }) });
    }
    this.notesEl.replaceChildren(
      ...list.map((n) =>
        h(
          "div",
          { class: `note k-${n.kind}`, role: n.kind === "err" ? "alert" : "status", "data-note": n.id },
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
    const blocked = !!this.blocked;
    const shot = isScreenshotMode(s.mode);
    const modeSel = h("select", { class: "mode", "aria-label": "Capture mode", "data-k": "mode", title: "Capture mode" });
    for (const grp of ["Web capture", "Media capture"] as const) {
      const og = h("optgroup", { label: grp });
      for (const m of CAPTURE_MODES.filter((x) => x.group === grp)) og.append(h("option", { value: m.id, selected: m.id === s.mode }, m.label));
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
      h("button", { type: "button", class: "grip", "data-k": "move", "aria-label": "Move the bar: arrow keys, or drag it. Home puts it back.", title: "Drag to move. Double-click to put it back.", onkeydown: (e: KeyboardEvent) => this.mover.key(e) }, icon("grip")),
      h("span", { class: "brand" }, h("span", { class: `dot${blocked ? " blocked" : clickMode && s.paused ? " paused" : ""}`, "aria-hidden": "true" }), "Carmia"),
      s.recapture &&
        h(
          "span",
          { class: "recap", "data-k": "recap", title: "Recapturing" },
          this.recaptureItem ? `Screen ${this.recaptureItem.position}${s.recapture.items.length > 1 ? ` · ${s.recapture.index + 1} of ${s.recapture.items.length}` : ""}` : "All done",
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
        { type: "button", class: "snap", "data-k": "snap", disabled: blocked, title: `${shot ? "Take a screenshot" : "Capture this screen"}${CAPTURE_KEY ? ` (${CAPTURE_KEY})` : ""}`, onclick: () => this.deps.capture() },
        icon("camera"),
        s.recapture ? "Recapture" : shot ? "Screenshot" : "Capture",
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
        { type: "button", class: "tb", "data-k": "tabs", "aria-expanded": String(this.panel === "tabs"), "aria-label": "Capture in another tab", title: "Capture in another tab", onclick: () => this.togglePanel("tabs") },
        icon("tabs"),
        "Tabs",
      ),
      h(
        "button",
        { type: "button", class: "tb more", "data-k": "menu", "aria-haspopup": "menu", "aria-expanded": String(this.panel === "menu"), "aria-label": "Menu", title: "Menu", onclick: () => this.togglePanel("menu") },
        icon("more"),
      ),
      h("button", { type: "button", class: "done", "data-k": "finish", onclick: () => this.finish() }, "Finish"),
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

  private togglePanel(p: "list" | "viewport" | "tabs" | "menu") {
    this.panel = this.panel === p ? null : p;
    if (this.panel === "tabs") void this.loadTabs();
    this.detail = null;
    this.renderPanel();
    this.renderBar();
    if (this.panel === "menu") menuItems(this.panelEl!)[0]?.focus();
  }

  private closePanel() {
    const was = this.panel;
    this.panel = null;
    this.detail = null;
    this.renderPanel();
    this.renderBar();
    if (was) this.root.querySelector<HTMLElement>(`[data-k="${was === "viewport" ? "menu" : was}"]`)?.focus();
  }

  private renderPanel() {
    this.panelEl?.remove();
    this.panelEl = null;
    // An open panel takes the space above the bar: the notices step aside until it closes.
    this.notesEl.hidden = !!this.panel && !!this.session;
    if (!this.panel || !this.session) return;
    const el = this.panel === "list" ? (this.detail ? this.captureDetail(this.detail) : this.captureList()) : this.panel === "tabs" ? this.tabsPanel() : this.panel === "menu" ? this.menuPanel() : this.viewportPanel();
    if (!el) return;
    this.panelEl = el;
    this.wrap.append(el);
  }

  /** What isn't needed for every capture: the screen's size, settings, help and leaving. */
  private menuPanel() {
    const item = (k: string, i: keyof typeof ICON, label: string, run: () => void, more: { hint?: string; danger?: boolean } = {}) =>
      h("button", { type: "button", role: "menuitem", tabindex: "-1", class: `mi${more.danger ? " danger" : ""}`, "data-k": k, onclick: run }, icon(i), label, more.hint && h("span", { class: "hint" }, more.hint));
    const el = h(
      "div",
      { class: "panel menu", role: "menu", "aria-label": "Menu" },
      item("viewport", "screen", "Screen size", () => (this.togglePanel("viewport"), this.panelEl?.querySelector<HTMLElement>("input")?.focus()), { hint: `${innerWidth} × ${innerHeight}` }),
      item("move-bar", "move", this.mover.atTop ? "Move bar to the bottom" : "Move bar to the top", () => (this.mover.toEdge(this.mover.atTop ? "bottom" : "top"), this.closePanel())),
      item("settings", "settings", "Settings", () => (this.closePanel(), void this.deps.send({ type: "open-settings" }))),
      item("help", "help", "Get help", () => (this.closePanel(), void this.deps.send({ type: "open-help" }))),
      h("div", { role: "separator" }),
      item("cancel", "x", "Cancel session…", () => (this.closePanel(), this.openCancel()), { danger: true }),
    );
    menuKeys(el, () => this.closePanel());
    return el;
  }

  private async loadTabs() {
    this.tabs = null;
    this.tabs = await this.deps.send<OpenTab[]>({ type: "tabs" }).catch(() => []);
    if (this.panel !== "tabs") return;
    this.renderPanel();
    this.panelEl?.querySelector<HTMLElement>("button.item:not(:disabled)")?.focus();
  }

  /** The other open tabs: choosing one goes on capturing there. */
  private tabsPanel() {
    const others = (this.tabs ?? []).filter((t) => !t.current);
    const go = async (t: OpenTab) => {
      const r = await this.deps.send<{ ok: boolean; error?: string }>({ type: "use-tab", tabId: t.id }).catch(() => null);
      if (!r?.ok) {
        this.closePanel();
        this.say(r?.error ?? "Couldn't switch to that tab.", true, "Still capturing this tab");
      }
    };
    return h(
      "div",
      { class: "panel list", role: "region", "aria-label": "Capture in another tab" },
      h("header", {}, h("span", { class: "grow" }, "Capture in another tab"), h("button", { type: "button", class: "ib", "aria-label": "Close", onclick: () => this.closePanel() }, icon("x"))),
      h(
        "section",
        { class: "group" },
        this.tabs === null
          ? h("p", { class: "empty" }, "Looking at your tabs…")
          : !others.length
            ? h("p", { class: "empty" }, "No other tabs are open. Open the site you want in a new tab, then come back here.")
            : h(
                "ol",
                { class: "items" },
                ...others.map((t) =>
                  h("li", {}, h("button", { type: "button", class: "item tab", "data-tab": t.id, disabled: !!t.why, onclick: () => void go(t) }, h("span", { class: "meta" }, h("span", { class: "t" }, t.title), h("span", { class: "s" }, t.why ?? t.host)))),
                ),
              ),
      ),
    );
  }

  private captureList() {
    const s = this.session!;
    const el = h(
      "div",
      { class: "panel list", role: "region", "aria-label": "Captures in this session" },
      h("header", {}, h("span", { class: "grow" }, "Captures ", h("span", { class: "muted" }, `· ${s.captures.length}`)), h("button", { type: "button", class: "ib", "aria-label": "Close captures", onclick: () => this.closePanel() }, icon("x"))),
    );
    {
      const caps = s.captures;
      const sec = h("section", { class: "group" });
      if (!caps.length) sec.append(h("p", { class: "empty" }, "Nothing captured yet."));
      else
        sec.append(
          h(
            "ol",
            { class: "items" },
            ...caps.map((c) =>
              h(
                "li",
                { class: "cap" },
                h(
                  "button",
                  { type: "button", class: "item", "data-capture": c.id, "aria-label": `Screen ${c.position}: ${c.title || "Untitled"}`, onclick: () => this.openDetail(c.id) },
                  this.thumb(c),
                  h("span", { class: "meta" }, h("span", { class: "t" }, `${c.position}. ${c.title || "Untitled"}`), h("span", { class: "s" }, c.kind === "image" ? "Screenshot" : c.clicked ? `Clicked ${c.clicked}` : "Web capture")),
                ),
                h("button", { type: "button", class: "ib open", "aria-label": `Open screen ${c.position} in a new tab`, title: "Open in a new tab", onclick: () => void this.openCapture(c.id) }, icon("open")),
              ),
            ),
          ),
        );
      el.append(sec);
    }
    void this.loadThumbs(s.captures);
    return el;
  }

  /** The capture itself, in Carmia: every pixel, and its text and menus alive. */
  private async openCapture(id: string) {
    const r = await this.deps.send<{ ok: boolean; error?: string }>({ type: "open-capture", id }).catch(() => null);
    if (!r?.ok) this.say(r?.error ?? "Couldn't open that capture.", true, "Not opened");
  }

  private async loadLarge(ref: string) {
    const b64 = await this.deps.send<string | null>({ type: "preview", ref }).catch(() => null);
    if (!b64) return;
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))], { type: "image/jpeg" })).catch(() => null);
    this.large?.bmp?.close();
    this.large = { ref, bmp };
    const at = this.session?.captures.find((c) => c.id === this.detail);
    if (at?.ref !== ref || this.panel !== "list") return;
    // Swapped in place, so the keyboard stays where it was.
    this.panelEl?.querySelector(".detail .big")?.replaceWith(this.thumb(at, true));
  }

  private openDetail(id: string) {
    this.detail = id;
    const c = this.session?.captures.find((x) => x.id === id);
    if (c && this.large?.ref !== c.ref) void this.loadLarge(c.ref);
    this.renderPanel();
    this.panelEl?.querySelector<HTMLElement>(".back")?.focus();
  }

  private captureDetail(id: string) {
    const c = this.session!.captures.find((x) => x.id === id);
    if (!c) {
      this.detail = null;
      return this.captureList();
    }
    const del = async () => {
      const r = await this.deps.send<Session | { ok: false; error: string }>({ type: "delete-capture", id });
      if (r && "tabId" in r) {
        this.detail = null;
        this.setSession(r);
        this.say("Capture deleted");
      } else this.say((r as { error?: string })?.error ?? "That capture wasn't deleted.", true);
    };
    const back = () => ((this.detail = null), this.renderPanel());
    const big = this.thumb(c, true);
    return h(
      "div",
      { class: "panel list detail-panel", role: "region", "aria-label": `Screen ${c.position}` },
      h(
        "header",
        {},
        h("button", { type: "button", class: "ib", "aria-label": "Back to captures", onclick: back }, icon("back")),
        h("span", { class: "grow" }, `Screen ${c.position}`, h("span", { class: "muted" }, ` · ${c.title || "Untitled"}`)),
        h("button", { type: "button", class: "ib", "aria-label": "Close captures", onclick: () => this.closePanel() }, icon("x")),
      ),
      h(
        "div",
        { class: "detail" },
        big,
        h("p", { class: "facts" }, c.kind === "image" ? "Screenshot" : "Web capture", c.clicked ? ` · clicked ${c.clicked}` : ""),
        h("div", { class: "row" }, h("button", { type: "button", class: "btn danger del", onclick: del }, "Delete capture"), h("span", { class: "spacer" }), h("button", { type: "button", class: "btn back", onclick: back }, "Back to captures"), h("button", { type: "button", class: "btn primary open", onclick: () => void this.openCapture(id) }, icon("open"), "Open in a new tab")),
      ),
    );
  }


  /** A capture's thumbnail (a canvas: page CSP can't block it), or its screen number when there's none. */
  private thumb(c: SessionCapture, big = false) {
    const bmp = (big && this.large?.ref === c.ref ? this.large.bmp : null) ?? this.thumbs.get(c.ref);
    if (!bmp) return h("span", { class: `thumb ph${big ? " big" : ""}`, "data-ref": c.ref, "aria-hidden": "true" }, String(c.position));
    const cv = h("canvas", { class: `thumb${big ? " big" : ""}`, width: bmp.width, height: bmp.height, "aria-hidden": "true" });
    cv.getContext("2d")!.drawImage(bmp, 0, 0);
    return cv;
  }

  /** A preview was just taken: show it, if the list was opened before it was ready. */
  async previewReady() {
    await this.loading;
    if (this.panel === "list" && this.session) await this.loadThumbs(this.session.captures);
  }

  private loading: Promise<void> = Promise.resolve();
  private loadThumbs(caps: SessionCapture[]) {
    return (this.loading = this.fetchThumbs(caps));
  }

  private async fetchThumbs(caps: SessionCapture[]) {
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
      title: this.recaptureItem ? "Resize to match the screen?" : "Resize to match collection?",
      text: this.recaptureItem
        ? `This tab is ${innerWidth} × ${innerHeight}; screen ${this.recaptureItem.position} was taken at ${col.width} × ${col.height}.`
        : `This tab is ${innerWidth} × ${innerHeight}; the collection's screens are ${col.width} × ${col.height}.`,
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

  /** Finish: end the session; the captures are already saved in the collection. */
  async finish(anyway = false) {
    if (this.session?.gone?.waiting && !anyway) return this.collectionGone(true);
    await this.deps.send({ type: "finish" });
    this.unmount();
  }
}
