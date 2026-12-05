import type { Action, Condition, Layer, Project, SlideObject, Trigger, VarValue, When } from "../schema.ts";
import { SETTABLE_BUILTINS, SETTABLE_DEFAULTS, builtinValue, type BuiltinContext } from "./builtins.ts";
import { ProjectIndex, isInteractive, type SlideEntry } from "./project-index.ts";
import { compare, formatValue, interpolate, joinConditions, normalizeKey, operandValue } from "./values.ts";

/**
 * The headless Storyline runtime. It owns every runtime rule (timeline clock,
 * layer stack, states, trigger dispatch, variables, navigation, revisiting)
 * and knows nothing about the DOM: the renderer reads `view()` and reports
 * input through click/hover/key/tick. Rules come from the spec
 * (docs/research/storyline-research.md); guesses are tagged SPEC-U.
 */

/** Things the host must do: the engine never touches the window itself. */
export type Effect =
  | { type: "openUrl"; url: string; window: "new" | "current" }
  | { type: "sendEmail"; to: string }
  | { type: "executeJavaScript"; code: string }
  | { type: "sendXapi"; statement: Record<string, unknown> }
  | { type: "setFocus"; object: string }
  | { type: "printSlide" }
  | { type: "exitCourse" }
  | { type: "restartCourse" }
  | { type: "completeCourse"; status: "completed" | "passed" | "failed" }
  | { type: "media"; object: string; op: "play" | "pause" | "stop" }
  | { type: "backgroundAudio"; op: "play" | "pause" | "stop" }
  | { type: "quiz"; op: "submitInteraction" | "submitResults" | "reviewResults" | "resetResults" | "printResults"; target?: string; incorrectOnly?: boolean }
  | { type: "move"; object: string; path: string };

interface LayerRun {
  time: number;
  playing: boolean;
  /** Paused by a Pause timeline trigger (not by another layer). */
  userPaused: boolean;
  started: boolean;
  ended: boolean;
}

interface SlideRun {
  slideId: string;
  layers: Map<string, LayerRun>;
  /** Open non-base layers, in opening order. */
  open: string[];
  /** Persistent object states (Normal / Selected / Visited / Disabled / Hidden / custom). */
  states: Map<string, string>;
  visited: Set<string>;
}

interface Frame {
  run: SlideRun;
  lightbox: boolean;
}

export interface ObjectView {
  obj: SlideObject;
  layerId: string;
  /** The state drawn now, after Hover/Down resolution. */
  state: string;
  visible: boolean;
  /** Clickable: visible, not Disabled, not blocked by a layer that prevents clicks. */
  interactive: boolean;
}

export interface LayerView {
  layer: Layer;
  time: number;
  playing: boolean;
  base: boolean;
}

export interface FrameView {
  slide: SlideEntry;
  lightbox: boolean;
  layers: LayerView[];
}

export interface RuntimeOptions {
  /** Viewport for Window conditions. */
  viewport?: () => { width: number; height: number };
  random?: () => number;
  /** Safety valve against triggers that set variables in a loop. */
  maxChainedEvents?: number;
}

export interface Snapshot {
  slide: string;
  vars: Record<string, VarValue>;
  viewed: string[];
  scenes: string[];
  elapsed: number;
}

type Owner = { layerId: string; master: boolean };
type Ev = When extends infer W ? (W extends { on: infer O } ? { on: O } & Partial<Omit<W, "on">> : never) : never;

export class StoryRuntime {
  readonly index: ProjectIndex;
  private vars = new Map<string, VarValue>();
  private frames: Frame[] = [];
  private saved = new Map<string, SlideRun>();
  private history: string[] = [];
  private viewedSlides = new Set<string>();
  private viewedScenes = new Set<string>();
  private slideElapsed = new Map<string, number>();
  private sceneElapsed = new Map<string, number>();
  private projectElapsed = 0;
  private hover: string | null = null;
  private down: string | null = null;
  private hoverUndo: Array<() => void> = [];
  private effects: Effect[] = [];
  private listeners = new Set<() => void>();
  private pendingVarEvents: string[] = [];
  private depth = 0;
  /** Bumped on every navigation: a trigger list stops when it changes (jump ends the list, SPEC-U §16 #4). */
  private gen = 0;
  private version = 0;
  private opts: Required<RuntimeOptions>;
  readonly project: Project;

  constructor(project: Project, opts: RuntimeOptions = {}) {
    this.project = project;
    this.index = new ProjectIndex(project);
    this.opts = {
      viewport: opts.viewport ?? (() => ({ width: 1920, height: 1080 })),
      random: opts.random ?? Math.random,
      maxChainedEvents: opts.maxChainedEvents ?? 500,
    };
    this.resetVariables();
  }

  /* ------------------------------------------------------------ lifecycle */

  start(slideId?: string) {
    const entry = (slideId && this.index.slide(slideId)) || this.index.startSlide;
    if (!entry) return;
    this.batch(() => this.enterSlide(entry, false));
  }

  private resetVariables() {
    this.vars.clear();
    for (const [k, v] of Object.entries(SETTABLE_DEFAULTS)) this.vars.set(k, v);
    for (const v of this.project.variables) {
      if (v.type === "number" && v.random) this.vars.set(v.name, this.randomInt(v.random.min, v.random.max));
      else this.vars.set(v.name, v.initial);
    }
  }

  /** Restart course: everything back to a first launch. */
  restart() {
    this.frames = [];
    this.saved.clear();
    this.history = [];
    this.viewedSlides.clear();
    this.viewedScenes.clear();
    this.slideElapsed.clear();
    this.sceneElapsed.clear();
    this.projectElapsed = 0;
    this.resetVariables();
    this.start();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Changes on every visible change; use with useSyncExternalStore. */
  getVersion() {
    return this.version;
  }

  private changed() {
    this.version++;
    for (const l of this.listeners) l();
  }

  /** Take the effects the host must perform. */
  drainEffects(): Effect[] {
    const e = this.effects;
    this.effects = [];
    return e;
  }

  /* ---------------------------------------------------------------- reads */

  private get frame(): Frame | undefined {
    return this.frames[this.frames.length - 1];
  }

  /** Frames bottom-up: the slide, then a lightbox if one is open. */
  view(): FrameView[] {
    return this.frames.map((f) => {
      const slide = this.index.slide(f.run.slideId)!;
      const layers = [slide.slide.base.id, ...f.run.open].map((id) => {
        const layer = slide.layers.get(id)!;
        const r = f.run.layers.get(id)!;
        return { layer, time: r.time, playing: r.playing, base: id === slide.slide.base.id };
      });
      return { slide, lightbox: f.lightbox, layers };
    });
  }

  get currentSlide(): SlideEntry | undefined {
    const f = this.frames[0];
    return f && this.index.slide(f.run.slideId);
  }

  getVar(name: string): VarValue | undefined {
    if (this.vars.has(name)) return this.vars.get(name);
    return builtinValue(name, this.builtinContext());
  }

  /** Set a user variable from outside (JavaScript SetVar). Fires "variable changes" (SPEC-U §16 #26). */
  setVar(name: string, value: VarValue) {
    this.batch(() => this.assign(name, value));
  }

  text(raw: string): string {
    return interpolate(raw, (n) => this.getVar(n));
  }

  /** Object view on the top frame (or a given frame). */
  object(id: string, frameIndex = this.frames.length - 1): ObjectView | undefined {
    const f = this.frames[frameIndex];
    if (!f) return undefined;
    const slide = this.index.slide(f.run.slideId)!;
    const e = slide.objects.get(id);
    if (!e) return undefined;
    const visible = this.isVisible(f, slide, id);
    const persistent = this.persistentState(f.run, e.obj);
    let state = persistent;
    if (visible && persistent !== "Disabled") {
      const has = (s: string) => e.obj.states.some((x) => x.name === s);
      // SPEC-U §16 #10: Down beats Hover, Hover beats Selected/Visited; Disabled/Hidden win.
      if (this.down === id && has("Down")) state = "Down";
      else if (this.hover === id && has("Hover")) state = "Hover";
    }
    const interactive = visible && persistent !== "Disabled" && frameIndex === this.frames.length - 1 && !this.isBlocked(f, slide, e.layerId);
    return { obj: e.obj, layerId: e.layerId, state, visible, interactive };
  }

  stateOf(id: string): string | undefined {
    const f = this.frame;
    const e = f && this.index.slide(f.run.slideId)?.objects.get(id);
    return e && f ? this.persistentState(f.run, e.obj) : undefined;
  }

  isLayerOpen(layerId: string): boolean {
    const f = this.frame;
    if (!f) return false;
    return this.index.slide(f.run.slideId)?.slide.base.id === layerId || f.run.open.includes(layerId);
  }

  layerTime(layerId: string): number | undefined {
    return this.frame?.run.layers.get(layerId)?.time;
  }

  get lightboxOpen() {
    return this.frames.length > 1;
  }

  /** The lightbox's close (×) button. */
  dismissLightbox() {
    this.batch(() => this.closeLightbox());
  }

  hasViewed(slideId: string) {
    return this.viewedSlides.has(slideId);
  }

  /** The base layer of the main slide has finished (for "Allow drag after completion"). */
  baseEnded(): boolean {
    const f = this.frames[0];
    const entry = f && this.index.slide(f.run.slideId);
    return !!entry && !!f.run.layers.get(entry.slide.base.id)?.ended;
  }

  /** Objects on the current top frame a learner can act on: interactive kinds or objects with pointer triggers. */
  actionable(): Set<string> {
    const f = this.frame;
    const out = new Set<string>();
    if (!f) return out;
    const entry = this.index.slide(f.run.slideId)!;
    for (const [id, e] of entry.objects) if (e.obj.kind === "button" || e.obj.kind === "hotspot") out.add(id);
    for (const l of entry.layers.values())
      for (const t of l.triggers) {
        const w = t.when;
        if ((w.on === "click" || w.on === "doubleClick" || w.on === "rightClick" || w.on === "hover") && entry.objects.has(w.object)) out.add(w.object);
      }
    for (const t of entry.masterTriggers) if (t.when.on === "click" && entry.objects.has(t.when.object)) out.add(t.when.object);
    return out;
  }

  /** What resume needs: where the learner was, their variables and viewed slides. */
  snapshot(): Snapshot {
    const userVars: Record<string, VarValue> = {};
    for (const v of this.project.variables) userVars[v.name] = this.vars.get(v.name)!;
    return { slide: this.frames[0]?.run.slideId ?? "", vars: userVars, viewed: [...this.viewedSlides], scenes: [...this.viewedScenes], elapsed: this.projectElapsed };
  }

  /** Resume from a snapshot (replaces start()). */
  restore(s: Snapshot) {
    for (const [k, v] of Object.entries(s.vars)) if (this.vars.has(k)) this.vars.set(k, v);
    for (const id of s.viewed) if (this.index.slide(id)) this.viewedSlides.add(id);
    for (const id of s.scenes) this.viewedScenes.add(id);
    this.projectElapsed = s.elapsed;
    this.start(this.index.slide(s.slide) ? s.slide : undefined);
  }

  /* -------------------------------------------------------------- inputs */

  /** Advance every playing timeline by dt ms, firing timeline and object events in time order. */
  tick(dt: number) {
    if (dt <= 0 || !this.frame) return;
    this.batch(() => {
      this.projectElapsed += dt;
      const slide = this.currentSlide;
      if (slide) {
        add(this.slideElapsed, slide.slide.id, dt);
        add(this.sceneElapsed, slide.scene.id, dt);
      }
      const f = this.frame!;
      const entry = this.index.slide(f.run.slideId)!;
      const gen = this.gen;
      for (const layerId of [entry.slide.base.id, ...f.run.open]) {
        if (this.gen !== gen || !this.isOpen(f, entry, layerId)) break;
        const r = f.run.layers.get(layerId)!;
        if (!r.playing) continue;
        this.advanceLayer(f, entry, layerId, r, Math.min(r.time + dt, entry.layers.get(layerId)!.duration));
      }
    });
  }

  private advanceLayer(f: Frame, entry: SlideEntry, layerId: string, r: LayerRun, to: number) {
    const layer = entry.layers.get(layerId)!;
    const from = r.time;
    type Mark = { at: number; ev: Ev };
    const marks: Mark[] = [];
    for (const [id, e] of entry.objects) {
      if (e.layerId !== layerId || e.obj.timing.showAlways) continue;
      const { start, duration } = e.obj.timing;
      if (start > from && start <= to) marks.push({ at: start, ev: { on: "entersSlide", object: id } });
      const end = duration === null ? Infinity : start + duration;
      if (end > from && end <= to && end < layer.duration) marks.push({ at: end, ev: { on: "leavesSlide", object: id } });
    }
    for (const t of this.allTriggers(f, entry)) {
      const w = t.trigger.when;
      if (w.on !== "timelineReaches" || w.timeline !== layerId) continue;
      const at = "ms" in w.at ? w.at.ms : layer.cuePoints.find((c) => c.id === (w.at as { cue: string }).cue)?.ms;
      if (at !== undefined && at > from && at <= to) marks.push({ at, ev: { on: "timelineReaches", timeline: layerId, at: w.at } as Ev });
    }
    marks.sort((a, b) => a.at - b.at);
    const gen = this.gen;
    for (const m of marks) {
      r.time = m.at;
      this.fire(m.ev);
      if (this.gen !== gen || !r.playing) return;
    }
    r.time = to;
    if (to >= layer.duration && !r.ended) this.finishLayer(f, entry, layerId, r);
  }

  private finishLayer(f: Frame, entry: SlideEntry, layerId: string, r: LayerRun) {
    r.ended = true;
    r.playing = false;
    const gen = this.gen;
    this.fire({ on: "timelineEnds", timeline: layerId });
    if (this.gen !== gen) return;
    if (layerId === entry.slide.base.id) {
      // "Slide advances: Automatically" (spec §1). Not from a lightbox (SPEC-U).
      if (entry.slide.props.advance === "auto" && !f.lightbox) this.goNext();
    } else if (entry.layers.get(layerId)!.props.hideWhenTimelineFinishes) this.hideLayer(f, entry, layerId);
  }

  /** A click (or Enter/Space) on an object or a player button. */
  click(id: string) {
    this.batch(() => this.pointerAction("click", id));
  }

  doubleClick(id: string) {
    this.batch(() => this.pointerAction("doubleClick", id));
  }

  rightClick(id: string) {
    this.batch(() => this.pointerAction("rightClick", id));
  }

  private pointerAction(kind: "click" | "doubleClick" | "rightClick", id: string) {
    const f = this.frame;
    if (!f) return;
    const entry = this.index.slide(f.run.slideId)!;
    const isPlayer = id.startsWith("player:");
    if (!isPlayer) {
      const v = this.object(id);
      if (!v || !v.interactive) return;
      if (kind === "click") this.autoClickState(f, entry, v.obj);
    }
    const gen = this.gen;
    this.fire({ on: kind, object: id } as Ev);
    if (kind !== "click" || this.gen !== gen) return;
    // "User clicks outside": every other visible object with such a trigger.
    for (const t of this.allTriggers(f, entry)) {
      if (this.gen !== gen) return;
      const w = t.trigger.when;
      if (w.on === "clickOutside" && w.object !== id && this.object(w.object)?.visible) this.runTrigger(t.trigger, t.owner, gen);
    }
  }

  /** Built-in Selected / Visited behaviour on click, before triggers run (spec §2). */
  private autoClickState(f: Frame, entry: SlideEntry, obj: SlideObject) {
    const has = (s: string) => obj.states.some((x) => x.name === s);
    const cur = this.persistentState(f.run, obj);
    if (has("Visited")) f.run.visited.add(obj.id);
    if (has("Selected")) {
      const set = obj.kind === "button" ? obj.buttonSet : undefined;
      // SPEC-U §16 #10: a Selected object outside a button set toggles; in a set it stays selected.
      if (cur === "Selected" && !set) this.setState(f, entry, obj, has("Visited") ? "Visited" : "Normal");
      else this.setState(f, entry, obj, "Selected");
    } else if (has("Visited") && cur === "Normal") this.setState(f, entry, obj, "Visited");
  }

  hoverStart(id: string) {
    if (this.hover === id) return;
    this.batch(() => {
      if (this.hover) this.endHover();
      const v = this.object(id);
      if (!v?.interactive) return;
      this.hover = id;
      this.fire({ on: "hover", object: id });
    });
  }

  hoverEnd(id: string) {
    if (this.hover !== id) return;
    this.batch(() => this.endHover());
  }

  private endHover() {
    this.hover = null;
    this.down = null;
    const undo = this.hoverUndo.reverse();
    this.hoverUndo = [];
    for (const u of undo) u();
  }

  pointerDown(id: string) {
    this.down = id;
    this.changed();
  }

  pointerUp() {
    this.down = null;
    this.changed();
  }

  /** A key press. `focused` is the object that has focus, if any. */
  key(combo: string, focused?: string) {
    const k = normalizeKey(combo);
    this.batch(() => {
      const f = this.frame;
      if (!f) return;
      const entry = this.index.slide(f.run.slideId)!;
      const gen = this.gen;
      for (const t of this.allTriggers(f, entry)) {
        if (this.gen !== gen) return;
        const w = t.trigger.when;
        if (w.on === "keyPress" && normalizeKey(w.key) === k && (!w.object || w.object === focused)) this.runTrigger(t.trigger, t.owner, gen);
      }
    });
  }

  blur(id: string) {
    this.batch(() => this.fire({ on: "losesFocus", object: id }));
  }

  /** Report events the engine can't see itself (media completes, animation completes, drag/drop, intersections). */
  event(ev: Ev) {
    this.batch(() => this.fire(ev));
  }

  /** Seekbar drag on the base layer. Doesn't fire timeline events (SPEC-U §16 #13). */
  seek(ms: number) {
    const f = this.frame;
    if (!f) return;
    const entry = this.index.slide(f.run.slideId)!;
    const r = f.run.layers.get(entry.slide.base.id)!;
    r.time = Math.max(0, Math.min(ms, entry.slide.base.duration));
    if (r.time < entry.slide.base.duration && r.ended) {
      r.ended = false;
      r.playing = !r.userPaused;
    }
    this.changed();
  }

  /** The player's play/pause button: the base layer (or the open layer that takes seeking). */
  togglePlay() {
    const f = this.frame;
    if (!f) return;
    const entry = this.index.slide(f.run.slideId)!;
    const r = f.run.layers.get(entry.slide.base.id)!;
    if (r.ended) return;
    r.userPaused = r.playing;
    r.playing = !r.playing;
    this.changed();
  }

  /* ------------------------------------------------------------ triggers */

  private allTriggers(f: Frame, entry: SlideEntry): Array<{ trigger: Trigger; owner: Owner }> {
    const out: Array<{ trigger: Trigger; owner: Owner }> = [];
    const base = entry.slide.base.id;
    for (const t of entry.masterTriggers) out.push({ trigger: t, owner: { layerId: base, master: true } });
    for (const id of [base, ...f.run.open]) for (const t of entry.layers.get(id)!.triggers) out.push({ trigger: t, owner: { layerId: id, master: false } });
    return out;
  }

  private matches(w: When, ev: Ev): boolean {
    if (w.on !== ev.on) return false;
    const e = ev as Record<string, unknown>;
    switch (w.on) {
      case "timelineStarts":
      case "timelineEnds":
        return w.timeline === e.timeline;
      case "timelineReaches":
        return w.timeline === e.timeline && JSON.stringify(w.at) === JSON.stringify(e.at);
      case "variableChanges":
        return w.variable === e.variable;
      case "keyPress":
        return false; // handled by key()
      case "clickOutside":
        return false; // handled by pointerAction()
      case "stateChanges":
        return w.object === e.object && (w.cmp === "to" ? e.state === w.state : e.from === w.state);
      case "animationCompletes":
        return w.object === e.object && w.animation === e.animation;
      case "draggedOver":
      case "droppedOn":
        return w.object === e.object && w.target === e.target;
      case "intersects":
      case "intersectionEnds":
        return (w.object === e.object && w.other === e.other) || (w.object === e.other && w.other === e.object);
      default:
        return "object" in w && w.object === e.object;
    }
  }

  /**
   * Fire one event: master triggers first, then the base layer and open layers
   * in panel order (spec §5). A navigation ends the list.
   */
  private fire(ev: Ev) {
    const f = this.frame;
    if (!f) return;
    const entry = this.index.slide(f.run.slideId)!;
    const gen = this.gen;
    for (const { trigger, owner } of this.allTriggers(f, entry)) {
      if (this.gen !== gen) return;
      if (!this.matches(trigger.when, ev)) continue;
      // A trigger on a layer that closed during this event no longer runs.
      if (!owner.master && !this.isOpen(f, entry, owner.layerId)) continue;
      this.runTrigger(trigger, owner, gen, ev.on === "hover" && (trigger.when as { restore?: boolean }).restore !== false);
    }
  }

  private runTrigger(t: Trigger, owner: Owner, gen: number, recordUndo = false) {
    if (t.disabled || this.gen !== gen) return;
    const ok = t.conditions.length === 0 || joinConditions(t.conditions, (c) => this.test(c));
    const act = ok ? t.action : t.else;
    if (act) this.run(act, owner, recordUndo);
  }

  private test(c: Condition): boolean {
    const get = (n: string) => this.getVar(n);
    switch (c.kind) {
      case "variable":
        return compare(c.op, get(c.variable), operandValue(c.value, get), c.value2 && operandValue(c.value2, get));
      case "object": {
        const s = this.stateOf(c.object);
        const v = this.object(c.object);
        // "is Hidden" is also true for objects out of their timeline window (SPEC-U).
        const is = c.state === "Hidden" ? !v?.visible : s === c.state;
        return c.op === "is" ? is : !is;
      }
      case "window": {
        const vp = this.opts.viewport();
        return compare(c.op, c.dim === "width" ? vp.width : vp.height, c.px);
      }
    }
  }

  /* ------------------------------------------------------------- actions */

  private run(a: Action, owner: Owner, recordUndo: boolean) {
    const f = this.frame!;
    const entry = this.index.slide(f.run.slideId)!;
    const layerOf = (ref: string | undefined) => (!ref || ref === "this" ? owner.layerId : ref);
    switch (a.do) {
      case "changeState": {
        const e = entry.objects.get(a.object);
        if (!e) return;
        if (recordUndo) {
          const prev = this.persistentState(f.run, e.obj);
          this.hoverUndo.push(() => this.setState(f, entry, e.obj, prev));
        }
        this.setState(f, entry, e.obj, a.state);
        return;
      }
      case "toggleState": {
        const e = entry.objects.get(a.object);
        if (!e) return;
        const cur = this.persistentState(f.run, e.obj);
        this.setState(f, entry, e.obj, cur === a.state ? "Normal" : a.state);
        return;
      }
      case "showLayer": {
        const id = layerOf(a.layer);
        const wasOpen = f.run.open.includes(id);
        this.showLayer(f, entry, id);
        if (recordUndo && !wasOpen) this.hoverUndo.push(() => this.hideLayer(f, entry, id));
        return;
      }
      case "hideLayer":
        this.hideLayer(f, entry, layerOf(a.layer));
        return;
      case "jumpToSlide":
        if (a.slide === "next") this.goNext();
        else if (a.slide === "previous") this.goPrevious();
        else this.goTo(a.slide);
        return;
      case "jumpToScene": {
        const s = this.index.firstSlideOf(a.scene);
        if (s) this.goTo(s.slide.id);
        return;
      }
      case "jumpToTime": {
        const id = layerOf(a.layer);
        if (!this.isOpen(f, entry, id)) return; // only visible layers (spec §5)
        const layer = entry.layers.get(id)!;
        const r = f.run.layers.get(id)!;
        const to = a.to;
        const ms =
          to.kind === "time" ? to.ms : to.kind === "cue" ? layer.cuePoints.find((c) => c.id === to.cue)?.ms : to.kind === "offset" ? r.time + to.ms : to.kind === "start" ? 0 : layer.duration;
        if (ms === undefined) return;
        r.time = Math.max(0, Math.min(ms, layer.duration));
        r.ended = r.time >= layer.duration;
        if (a.then === "play") r.userPaused = false;
        if (a.then === "pause") r.userPaused = true;
        r.playing = !r.ended && !r.userPaused && !this.pausedByLayer(f, entry, id);
        return;
      }
      case "lightboxSlide":
        this.openLightbox(a.slide);
        return;
      case "closeLightbox":
        this.closeLightbox();
        return;
      case "pauseTimeline":
      case "resumeTimeline": {
        const r = f.run.layers.get(layerOf(a.layer));
        if (!r) return;
        r.userPaused = a.do === "pauseTimeline";
        r.playing = !r.ended && !r.userPaused && !this.pausedByLayer(f, entry, layerOf(a.layer));
        return;
      }
      case "adjustVariable":
        this.adjust(a);
        return;
      case "restartCourse":
        this.gen++;
        this.effects.push({ type: "restartCourse" });
        this.restart();
        return;
      case "exitCourse":
        this.gen++;
        this.effects.push({ type: "exitCourse" });
        return;
      case "completeCourse":
        this.effects.push({ type: "completeCourse", status: a.status });
        return;
      case "openUrl":
        this.effects.push({ type: "openUrl", url: this.text(a.url), window: a.window });
        return;
      case "sendEmail":
        this.effects.push({ type: "sendEmail", to: this.text(a.to) });
        return;
      case "executeJavaScript":
        this.effects.push({ type: "executeJavaScript", code: a.code });
        return;
      case "sendXapi":
        this.effects.push({ type: "sendXapi", statement: a.statement });
        return;
      case "setFocus":
        this.effects.push({ type: "setFocus", object: a.object });
        return;
      case "printSlide":
        this.effects.push({ type: "printSlide" });
        return;
      case "playMedia":
      case "pauseMedia":
      case "stopMedia":
        this.effects.push({ type: "media", object: a.object, op: a.do === "playMedia" ? "play" : a.do === "pauseMedia" ? "pause" : "stop" });
        return;
      case "backgroundAudio":
        this.effects.push({ type: "backgroundAudio", op: a.op });
        return;
      case "move":
        this.effects.push({ type: "move", object: a.object, path: a.path });
        return;
      case "submitInteraction":
        this.effects.push({ type: "quiz", op: a.do, target: a.object });
        return;
      case "resetResults":
        this.effects.push({ type: "quiz", op: a.do, target: a.result, incorrectOnly: a.incorrectOnly });
        return;
      case "submitResults":
      case "reviewResults":
      case "printResults":
        this.effects.push({ type: "quiz", op: a.do, target: a.result });
        return;
    }
  }

  private adjust(a: Extract<Action, { do: "adjustVariable" }>) {
    const def = this.project.variables.find((v) => v.name === a.variable) ?? (SETTABLE_BUILTINS[a.variable] ? { type: SETTABLE_BUILTINS[a.variable]! } : undefined);
    if (!def) return;
    const cur = this.vars.get(a.variable)!;
    const get = (n: string) => this.getVar(n);
    const raw = !a.value ? undefined : "random" in a.value ? this.randomInt(a.value.random.min, a.value.random.max) : operandValue(a.value, get);
    let next: VarValue = cur;
    if (def.type === "boolean") {
      next = a.op === "toggle" ? !cur : typeof raw === "string" ? raw.toLowerCase() === "true" : Boolean(raw);
    } else if (def.type === "number") {
      const n = typeof raw === "number" ? raw : Number(raw ?? 0);
      const c = cur as number;
      if (Number.isNaN(n)) return;
      if (a.op === "set") next = n;
      else if (a.op === "add") next = c + n;
      else if (a.op === "subtract") next = c - n;
      else if (a.op === "multiply") next = c * n;
      else if (a.op === "divide") next = n === 0 ? c : c / n; // SPEC-U: divide by zero leaves the value
    } else {
      next = raw === undefined ? "" : typeof raw === "string" ? raw : formatValue(raw);
    }
    this.assign(a.variable, next);
  }

  private assign(name: string, value: VarValue) {
    if (!this.vars.has(name)) return;
    if (this.vars.get(name) === value) return;
    this.vars.set(name, value);
    this.pendingVarEvents.push(name);
  }

  private setState(f: Frame, entry: SlideEntry, obj: SlideObject, state: string) {
    const valid = state === "Normal" || state === "Hidden" || state === "Disabled" || obj.states.some((s) => s.name === state);
    if (!valid) return;
    const from = this.persistentState(f.run, obj);
    if (from === state) return;
    f.run.states.set(obj.id, state);
    // Button sets: selecting one deselects the others (spec §4).
    if (state === "Selected" && obj.kind === "button" && obj.buttonSet) {
      for (const [id, e] of entry.objects) {
        if (id !== obj.id && e.obj.kind === "button" && e.obj.buttonSet === obj.buttonSet && this.persistentState(f.run, e.obj) === "Selected") {
          this.setState(f, entry, e.obj, f.run.visited.has(id) && e.obj.states.some((s) => s.name === "Visited") ? "Visited" : "Normal");
        }
      }
    }
    this.fire({ on: "stateChanges", object: obj.id, state, from } as Ev);
  }

  /* ---------------------------------------------------------------- layers */

  private isOpen(f: Frame, entry: SlideEntry, layerId: string) {
    return layerId === entry.slide.base.id || f.run.open.includes(layerId);
  }

  private pausedByLayer(f: Frame, entry: SlideEntry, layerId: string) {
    return layerId === entry.slide.base.id && f.run.open.some((id) => entry.layers.get(id)!.props.pauseBaseTimeline);
  }

  private showLayer(f: Frame, entry: SlideEntry, layerId: string) {
    const layer = entry.layers.get(layerId);
    if (!layer || layerId === entry.slide.base.id) return;
    if (f.run.open.includes(layerId)) return; // already visible: no restart (SPEC-U)
    if (layer.props.hideOtherLayers) for (const id of [...f.run.open]) this.hideLayer(f, entry, id);
    const prev = f.run.layers.get(layerId);
    const resume = prev && this.decide(layer.props.revisit, layer.objects);
    let r: LayerRun;
    if (prev && resume) r = prev;
    else {
      if (prev) this.resetStates(f.run, layer.objects);
      r = { time: 0, playing: false, userPaused: false, started: false, ended: false };
      f.run.layers.set(layerId, r);
    }
    f.run.open.push(layerId);
    r.playing = !r.ended && !r.userPaused;
    if (layer.props.pauseBaseTimeline) f.run.layers.get(entry.slide.base.id)!.playing = false;
    if (!r.started) {
      r.started = true;
      this.startTimeline(f, entry, layerId);
    }
  }

  private hideLayer(f: Frame, entry: SlideEntry, layerId: string) {
    const i = f.run.open.indexOf(layerId);
    if (i < 0) return;
    f.run.open.splice(i, 1);
    const r = f.run.layers.get(layerId)!;
    r.playing = false;
    const base = f.run.layers.get(entry.slide.base.id)!;
    if (!this.pausedByLayer(f, entry, entry.slide.base.id) && !base.ended && !base.userPaused) base.playing = true;
  }

  private resetStates(run: SlideRun, objects: readonly SlideObject[]) {
    for (const o of objects) {
      run.states.delete(o.id);
      run.visited.delete(o.id);
      if (o.kind === "group") this.resetStates(run, o.children);
    }
  }

  /** "Timeline starts", then objects at 0 s enter, then "reaches" triggers at 0. */
  private startTimeline(f: Frame, entry: SlideEntry, layerId: string) {
    const gen = this.gen;
    this.fire({ on: "timelineStarts", timeline: layerId });
    if (this.gen !== gen) return;
    for (const [id, e] of entry.objects) {
      if (this.gen !== gen) return;
      if (e.layerId === layerId && e.obj.timing.start === 0) this.fire({ on: "entersSlide", object: id });
    }
    for (const t of this.allTriggers(f, entry)) {
      if (this.gen !== gen) return;
      const w = t.trigger.when;
      if (w.on === "timelineReaches" && w.timeline === layerId && "ms" in w.at && w.at.ms === 0) this.runTrigger(t.trigger, t.owner, gen);
    }
    const layer = entry.layers.get(layerId)!;
    const r = f.run.layers.get(layerId)!;
    if (layer.duration === 0 && !r.ended) this.finishLayer(f, entry, layerId, r);
  }

  /* ------------------------------------------------------------ navigation */

  private decide(mode: "auto" | "resume" | "reset", objects: Iterable<SlideObject>) {
    return mode === "resume" || (mode === "auto" && isInteractive(objects));
  }

  goTo(slideId: string) {
    const entry = this.index.slide(slideId);
    if (!entry) return;
    this.batch(() => {
      if (this.lightboxOpen) this.frames.length = 1; // jumping from a lightbox closes it (SPEC-U)
      const cur = this.frames[0];
      if (cur) {
        this.saved.set(cur.run.slideId, cur.run);
        this.history.push(cur.run.slideId);
      }
      this.enterSlide(entry, false);
    });
  }

  goNext() {
    const cur = this.currentSlide;
    // Last slide of a scene continues into the next scene (SPEC-U).
    const next = cur ? this.index.slides[cur.index + 1] : undefined;
    if (next) this.goTo(next.slide.id);
  }

  goPrevious() {
    // "Previous" is the previously viewed slide (history), else project order.
    const prev = this.history.pop();
    const cur = this.currentSlide;
    const target = prev ?? (cur ? this.index.slides[cur.index - 1]?.slide.id : undefined);
    if (!target) return;
    const entry = this.index.slide(target)!;
    this.batch(() => {
      if (cur) this.saved.set(cur.slide.id, this.frames[0]!.run);
      this.frames.length = 0;
      this.enterSlide(entry, false);
    });
  }

  private enterSlide(entry: SlideEntry, lightbox: boolean) {
    this.gen++;
    this.endHover();
    const prev = this.saved.get(entry.slide.id);
    const all = [...entry.objects.values()].map((e) => e.obj);
    const resume = prev && this.decide(entry.slide.props.revisit, all);
    let run: SlideRun;
    if (prev && resume) {
      run = prev;
      // Layers close when you leave a slide; the base resumes where it was (SPEC-U).
      for (const id of run.open) run.layers.get(id)!.playing = false;
      run.open = [];
      const b = run.layers.get(entry.slide.base.id)!;
      b.playing = !b.ended && !b.userPaused;
    } else {
      run = this.freshRun(entry);
    }
    const frame: Frame = { run, lightbox };
    if (lightbox) this.frames.push(frame);
    else this.frames = [frame];
    if (!lightbox) {
      this.viewedSlides.add(entry.slide.id);
      this.viewedScenes.add(entry.scene.id);
    }
    const base = run.layers.get(entry.slide.base.id)!;
    if (!base.started) {
      base.started = true;
      base.playing = true;
      this.startTimeline(frame, entry, entry.slide.base.id);
    }
  }

  private freshRun(entry: SlideEntry): SlideRun {
    const states = new Map<string, string>();
    for (const [id, e] of entry.objects) if (e.obj.initialState !== "Normal") states.set(id, e.obj.initialState);
    return {
      slideId: entry.slide.id,
      layers: new Map([[entry.slide.base.id, { time: 0, playing: false, userPaused: false, started: false, ended: false }]]),
      open: [],
      states,
      visited: new Set(),
    };
  }

  private openLightbox(slideId: string) {
    const entry = this.index.slide(slideId);
    if (!entry || this.lightboxOpen) return;
    // The slide underneath pauses while the lightbox is open (SPEC-U).
    const under = this.frames[0]!;
    for (const r of under.run.layers.values()) r.playing = false;
    this.enterSlide(entry, true);
  }

  private closeLightbox() {
    if (!this.lightboxOpen) return;
    const lb = this.frames.pop()!;
    this.saved.set(lb.run.slideId, lb.run);
    this.gen++;
    const f = this.frames[0]!;
    const entry = this.index.slide(f.run.slideId)!;
    for (const id of [entry.slide.base.id, ...f.run.open]) {
      const r = f.run.layers.get(id)!;
      r.playing = !r.ended && !r.userPaused && !this.pausedByLayer(f, entry, id);
    }
  }

  /* ---------------------------------------------------------------- helpers */

  private persistentState(run: SlideRun, obj: SlideObject): string {
    return run.states.get(obj.id) ?? "Normal";
  }

  private isVisible(f: Frame, entry: SlideEntry, id: string): boolean {
    const e = entry.objects.get(id);
    if (!e) return false;
    if (!this.isOpen(f, entry, e.layerId)) return false;
    if (this.persistentState(f.run, e.obj) === "Hidden") return false;
    if (e.parent && !this.isVisible(f, entry, e.parent)) return false;
    if (e.layerId === entry.slide.base.id) {
      for (const lid of f.run.open) {
        const p = entry.layers.get(lid)!.props;
        if (p.hideBaseObjects || p.hiddenBaseObjects.includes(id)) return false;
      }
    }
    const { start, duration, showAlways } = e.obj.timing;
    if (showAlways || e.parent) return true;
    const t = f.run.layers.get(e.layerId)?.time ?? 0;
    const layerDur = entry.layers.get(e.layerId)!.duration;
    if (t < start) return false;
    if (duration === null) return true;
    const end = start + duration;
    // Objects that last to the timeline's end stay after it ends.
    return t < end || end >= layerDur;
  }

  /** Clicks are blocked when another open layer prevents clicking on other layers (or is a Dialog). */
  private isBlocked(f: Frame, entry: SlideEntry, layerId: string) {
    return f.run.open.some((id) => {
      if (id === layerId) return false;
      const p = entry.layers.get(id)!.props;
      return p.preventClickOtherLayers || p.behavior === "dialog";
    });
  }

  private randomInt(min: number, max: number) {
    const lo = Math.min(min, max);
    const hi = Math.max(min, max);
    return lo + Math.floor(this.opts.random() * (hi - lo + 1));
  }

  private builtinContext(): BuiltinContext {
    return {
      index: this.index,
      current: this.currentSlide,
      viewedSlides: this.viewedSlides,
      viewedScenes: this.viewedScenes,
      projectElapsed: this.projectElapsed,
      slideElapsed: this.slideElapsed,
      sceneElapsed: this.sceneElapsed,
      activityId: this.project.activityId,
      locale: this.project.locale,
      player: this.vars,
    };
  }

  /** Run a mutation, then drain "variable changes" events breadth-first and notify once. */
  private batch(fn: () => void) {
    this.depth++;
    try {
      fn();
    } finally {
      this.depth--;
    }
    if (this.depth > 0) return;
    let guard = 0;
    while (this.pendingVarEvents.length && guard++ < this.opts.maxChainedEvents) {
      const name = this.pendingVarEvents.shift()!;
      this.depth++;
      try {
        this.fire({ on: "variableChanges", variable: name });
      } finally {
        this.depth--;
      }
    }
    this.pendingVarEvents = [];
    this.changed();
  }
}

function add(m: Map<string, number>, k: string, v: number) {
  m.set(k, (m.get(k) ?? 0) + v);
}
