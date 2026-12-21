import type { BlockOf } from "./blocks.ts";
import { interpolate } from "./scenario.ts";

/**
 * Custom canvas logic shared by the player, the validator and the studio's
 * canvas editor: what triggers do, in what order elements are read, and what
 * can go wrong (references to elements or variables that don't exist, hidden
 * elements nothing ever shows).
 */
export type CanvasContent = BlockOf<"canvas">["content"];
export type CanvasElement = CanvasContent["elements"][number];
export type CanvasTrigger = CanvasContent["triggers"][number];
export type CanvasActionT = CanvasTrigger["actions"][number];
export type CanvasConditionT = CanvasTrigger["when"][number];

export interface CanvasState {
  visible: Record<string, boolean>;
  selected: Record<string, boolean>;
  visited: Record<string, boolean>;
  values: Record<string, number>;
}

/** Things a trigger asks the player to do outside the canvas. */
export type CanvasEffect =
  | { kind: "go-to-lesson"; lessonId: string }
  | { kind: "next-lesson" }
  | { kind: "open-url"; url: string }
  | { kind: "complete" }
  | { kind: "replay" };

export function initialCanvasState(c: Pick<CanvasContent, "elements" | "variables">): CanvasState {
  return {
    visible: Object.fromEntries(c.elements.map((e) => [e.id, !e.hidden])),
    selected: {},
    visited: {},
    values: Object.fromEntries(c.variables.map((v) => [v.id, v.initial])),
  };
}

const test = (a: number, op: CanvasConditionT["op"], b: number) =>
  op === "gte" ? a >= b : op === "gt" ? a > b : op === "lte" ? a <= b : op === "lt" ? a < b : op === "neq" ? a !== b : a === b;

export const conditionsHold = (when: readonly CanvasConditionT[], values: Record<string, number>) => when.every((w) => test(values[w.variableId] ?? 0, w.op, w.value));

function apply(s: CanvasState, a: CanvasActionT, effects: CanvasEffect[]) {
  const t = a.target;
  switch (a.do) {
    case "show":
    case "hide":
    case "toggle":
      if (t) s.visible[t] = a.do === "show" ? true : a.do === "hide" ? false : !s.visible[t];
      break;
    case "set-state":
      if (!t) break;
      if (a.state === "normal") (s.selected[t] = false), (s.visited[t] = false);
      else if (a.state === "selected") s.selected[t] = true;
      else if (a.state === "visited") s.visited[t] = true;
      break;
    case "toggle-selected":
      if (t) s.selected[t] = !s.selected[t];
      break;
    case "set-variable":
    case "add-variable":
      if (a.variableId) s.values[a.variableId] = a.do === "set-variable" ? (a.value ?? 0) : (s.values[a.variableId] ?? 0) + (a.value ?? 0);
      break;
    case "go-to-lesson":
      if (a.lessonId) effects.push({ kind: "go-to-lesson", lessonId: a.lessonId });
      break;
    case "next-lesson":
      effects.push({ kind: "next-lesson" });
      break;
    case "open-url":
      if (a.url && /^https?:\/\//i.test(a.url)) effects.push({ kind: "open-url", url: a.url });
      break;
    case "complete":
      effects.push({ kind: "complete" });
      break;
    case "replay":
      effects.push({ kind: "replay" });
      break;
  }
}

const clone = (s: CanvasState): CanvasState => ({ visible: { ...s.visible }, selected: { ...s.selected }, visited: { ...s.visited }, values: { ...s.values } });

/**
 * Run the triggers that match (each only if its conditions hold), then any
 * 'variable' triggers whose conditions have just become true, repeating while
 * values keep changing (at most 8 rounds, so a loop can't hang the page).
 */
export function runTriggers(c: Pick<CanvasContent, "triggers">, state: CanvasState, match: (t: CanvasTrigger) => boolean, extra?: (s: CanvasState) => void): { state: CanvasState; effects: CanvasEffect[] } {
  const s = clone(state);
  const effects: CanvasEffect[] = [];
  extra?.(s);
  let before = state.values;
  // Conditions are checked against the values at the moment of the event, so two triggers can act as "if" and "otherwise".
  const at = { ...s.values };
  for (const t of c.triggers) if (t.on !== "variable" && match(t) && conditionsHold(t.when, at)) for (const a of t.actions) apply(s, a, effects);
  for (let round = 0; round < 8; round++) {
    const now = { ...s.values };
    const due = c.triggers.filter((t) => t.on === "variable" && t.when.length > 0 && conditionsHold(t.when, now) && !conditionsHold(t.when, before));
    if (!due.length) break;
    for (const t of due) for (const a of t.actions) apply(s, a, effects);
    before = now;
  }
  return { state: s, effects };
}

/** A click on an element: its click triggers run, and it counts as visited. */
export const clickElement = (c: CanvasContent, state: CanvasState, id: string) =>
  runTriggers(c, state, (t) => t.on === "click" && t.element === id, (s) => void (s.visited[id] = true));

/** Elements that respond to the learner (rendered as buttons). */
export function interactiveIds(c: Pick<CanvasContent, "elements" | "triggers">): Set<string> {
  const out = new Set<string>();
  for (const t of c.triggers) if ((t.on === "click" || t.on === "hover") && t.element) out.add(t.element);
  for (const e of c.elements) if (e.kind === "button") out.add(e.id);
  return out;
}

/** How the block completes: by a 'complete' action, by visiting every clickable element, or on view. */
export function completionRule(c: Pick<CanvasContent, "elements" | "triggers">): "action" | "visit-all" | "view" {
  if (c.triggers.some((t) => t.actions.some((a) => a.do === "complete"))) return "action";
  return c.triggers.some((t) => t.on === "click" && t.element) ? "visit-all" : "view";
}

export type CanvasDevice = "desktop" | "tablet" | "phone";
export const CANVAS_RATIOS: Record<string, number> = { "16:9": 16 / 9, "3:2": 3 / 2, "4:3": 4 / 3, "1:1": 1, "4:5": 4 / 5, "3:4": 3 / 4, "2:3": 2 / 3, "9:16": 9 / 16 };

/** The canvas's shape on a device (its desktop shape when it has no layout for that device). */
export const canvasRatio = (c: Pick<CanvasContent, "aspect" | "devices">, d: CanvasDevice) => CANVAS_RATIOS[(d !== "desktop" && c.devices?.[d]?.aspect) || c.aspect]!;

/** Where an element sits on a device: its own frame there, else (phones) its tablet frame, else its desktop frame. */
export function frameOn(e: Pick<CanvasElement, "frame" | "devices">, c: Pick<CanvasContent, "devices">, d: CanvasDevice): CanvasElement["frame"] {
  if (d === "desktop" || !c.devices?.[d]) return e.frame;
  return e.devices?.[d]?.frame ?? (d === "phone" && c.devices.tablet ? e.devices?.tablet?.frame : undefined) ?? e.frame;
}

/** Hidden on a device that has its own layout. */
export const hiddenOn = (e: Pick<CanvasElement, "devices">, c: Pick<CanvasContent, "devices">, d: CanvasDevice) => d !== "desktop" && !!c.devices?.[d] && !!e.devices?.[d]?.hide;

const PHONE_SHAPES = ["1:1", "4:5", "3:4", "2:3", "9:16"] as const;
/**
 * A starting phone layout: the elements in reading order, one under another in
 * a single column, each about as tall as its content needs at phone text sizes.
 * Decorative lines are hidden. Picks the squarest phone shape that fits.
 */
export function stackedPhoneLayout(c: Pick<CanvasContent, "aspect" | "elements"> & Partial<Pick<CanvasContent, "triggers" | "focusOrder">>): { aspect: (typeof PHONE_SHAPES)[number]; frames: Record<string, { frame?: CanvasElement["frame"]; hide?: boolean }> } {
  const ratio = CANVAS_RATIOS[c.aspect]!;
  const margin = 0.05;
  const gap = 0.03;
  const col = 1 - margin * 2;
  // Heights in canvas widths. Phone text is about 4.55% of the canvas width with 1.35 line height.
  const fs = 0.0455;
  const sizes: Record<string, number> = { s: 0.8, m: 1, l: 1.3, xl: 1.8, display: 2.6 };
  const heightOf = (e: CanvasElement) => {
    const boxAspect = (e.frame.w / e.frame.h) * ratio;
    if (e.kind === "image" || e.kind === "video") return Math.min(col / boxAspect, 0.9);
    if (e.kind === "icon") return 0.16;
    if (e.kind === "audio") return 0.13;
    const k = sizes[e.textSize] ?? 1;
    const width = col - (e.kind === "text" ? 0 : 0.1);
    // Each paragraph wraps on its own; characters average about half the font size.
    const paras = e.text.split(/<\/p>|<br\s*\/?>|<\/li>/i).map(plain).filter(Boolean);
    const lines = paras.reduce((n, t) => n + Math.max(1, Math.ceil((t.length * fs * k * 0.52) / width)), 0) || 1;
    const text = lines * fs * k * 1.35 + Math.max(0, paras.length - 1) * fs * k * 0.45;
    const pad = e.kind === "text" ? 0.015 : 0.085;
    return Math.max(text + pad, e.kind === "button" ? 0.14 : 0.06);
  };
  const frames: Record<string, { frame?: CanvasElement["frame"]; hide?: boolean }> = {};
  const placed: { id: string; y: number; h: number }[] = [];
  let y = margin;
  const order = canvasReadingOrder(c);
  for (const e of order) {
    if (e.kind === "line") frames[e.id] = { hide: true };
    if (e.kind === "line" || e.hidden) continue;
    const h = heightOf(e);
    placed.push({ id: e.id, y, h });
    y += h + gap;
  }
  // Elements a trigger reveals go after the rest. Ones that overlap on the desktop (cards shown one at a
  // time in the same spot) share a slot, so the column doesn't fill with empty space.
  const slots: { members: CanvasElement[] }[] = [];
  for (const e of order) {
    if (e.kind === "line" || !e.hidden) continue;
    const slot = slots.find((s) => s.members.some((m) => overlap(m.frame, e.frame)));
    if (slot) slot.members.push(e);
    else slots.push({ members: [e] });
  }
  for (const slot of slots) {
    const h = Math.max(...slot.members.map(heightOf));
    for (const m of slot.members) placed.push({ id: m.id, y, h });
    y += h + gap;
  }
  const total = Math.max(y - gap + margin, 0.5);
  const aspect = PHONE_SHAPES.find((a) => 1 / CANVAS_RATIOS[a]! >= total) ?? "9:16";
  const height = 1 / CANVAS_RATIOS[aspect]!;
  // Too tall even for 9:16: everything shrinks to fit.
  const k = Math.min(1, height / total);
  const pct = (n: number) => Math.round((n / height) * 1000) / 10;
  for (const p of placed) frames[p.id] = { frame: { x: margin * 100, y: Math.min(pct(p.y * k), 99), w: col * 100, h: Math.max(1, Math.min(pct(p.h * k), 100 - Math.min(pct(p.y * k), 99))) } };
  return { aspect, frames };
}

/** The clickable elements a learner has to visit for 'visit-all' completion. */
export const clickTargets = (c: Pick<CanvasContent, "triggers">) => [...new Set(c.triggers.filter((t) => t.on === "click" && t.element).map((t) => t.element!))];

/** Visual (positional) reading order: top to bottom, then left to right (elements within 3% of each other's top count as one row). */
export function readingOrder<E extends Pick<CanvasElement, "frame">>(elements: readonly E[]): E[] {
  return [...elements].sort((a, b) => (Math.abs(a.frame.y - b.frame.y) < 3 ? a.frame.x - b.frame.x : a.frame.y - b.frame.y));
}

type OrderSource = Pick<CanvasContent, "elements"> & Partial<Pick<CanvasContent, "triggers" | "focusOrder">>;

/**
 * Decorative: nothing for a screen reader to read (unlabeled lines and icons,
 * decorative or missing pictures, shapes and text boxes without text, media
 * without a file). Clickable elements never are. Decorative elements stay out
 * of the reading order list and keep their place next to their neighbors.
 */
export function isDecorative(e: CanvasElement, interactive: boolean): boolean {
  if (interactive) return false;
  switch (e.kind) {
    case "line":
    case "icon":
      return !e.label?.trim();
    case "image":
      return !e.image || e.image.decorative;
    case "shape":
    case "text":
      return !plain(e.text) && !Object.values(e.states ?? {}).some((l) => !!l?.text && !!plain(l.text));
    case "audio":
      return !e.audio;
    case "video":
      return !e.video;
    default:
      return false;
  }
}

/**
 * The order screen readers read the canvas and Tab moves through it (the DOM
 * order; layers and positions don't change). Without a focusOrder it's the
 * visual order. With one: the listed elements in that order (unknown and
 * repeated ids are ignored), then elements it doesn't list yet (new ones) in
 * visual order. Unlisted decorative elements stay right after the element
 * that comes before them visually, so phone stacking keeps them in place.
 */
export function canvasReadingOrder<C extends OrderSource>(c: C): C["elements"][number][] {
  const pos = readingOrder(c.elements);
  if (!c.focusOrder?.length) return pos;
  const rank = new Map<string, number>();
  const ids = new Set(c.elements.map((e) => e.id));
  for (const id of c.focusOrder) if (ids.has(id) && !rank.has(id)) rank.set(id, rank.size);
  const interactive = interactiveIds({ elements: c.elements, triggers: c.triggers ?? [] });
  const deco = (e: CanvasElement) => isDecorative(e, interactive.has(e.id));
  const out = [...pos.filter((e) => rank.has(e.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!), ...pos.filter((e) => !rank.has(e.id) && !deco(e))];
  pos.forEach((e, i) => {
    if (rank.has(e.id) || !deco(e)) return;
    out.splice(i ? out.indexOf(pos[i - 1]!) + 1 : 0, 0, e);
  });
  return out;
}

export interface ReadingOrderInfo {
  /** The author set an order (focusOrder has at least one id). */
  custom: boolean;
  /** The elements screen readers reach, in reading order (decorative ones left out). */
  items: { element: CanvasElement; layer: number; fresh: boolean }[];
  /** Ids of readable elements a custom order doesn't list yet (added since): they come last. */
  fresh: string[];
  /** Ids the order lists that aren't on the canvas any more (or are repeated). */
  stale: string[];
  /** The custom order is the same as the visual one. */
  matchesVisual: boolean;
}

/** What the editor's Reading order panel and the MCP tools show. */
export function readingOrderInfo(c: OrderSource): ReadingOrderInfo {
  const interactive = interactiveIds({ elements: c.elements, triggers: c.triggers ?? [] });
  const layer = new Map(c.elements.map((e, i) => [e.id, i]));
  const listed = new Set<string>();
  const stale: string[] = [];
  for (const id of c.focusOrder ?? []) (layer.has(id) && !listed.has(id) ? listed.add(id) : stale.push(id));
  const custom = !!c.focusOrder?.length;
  const readable = (list: readonly CanvasElement[]) => list.filter((e) => !isDecorative(e, interactive.has(e.id)) || listed.has(e.id));
  const items = readable(canvasReadingOrder(c)).map((e) => ({ element: e, layer: layer.get(e.id)!, fresh: custom && !listed.has(e.id) }));
  const visual = readable(readingOrder(c.elements)).map((e) => e.id);
  return { custom, items, fresh: items.filter((x) => x.fresh).map((x) => x.element.id), stale, matchesVisual: items.every((x, i) => x.element.id === visual[i]) };
}

/** A clean focusOrder: known ids only, each once. Undefined when nothing is left (the visual order). */
export function cleanFocusOrder(order: readonly string[] | undefined, elements: readonly Pick<CanvasElement, "id">[]): string[] | undefined {
  if (!order) return undefined;
  const ids = new Set(elements.map((e) => e.id));
  const out = [...new Set(order.filter((id) => ids.has(id)))];
  return out.length ? out : undefined;
}

/** The focusOrder after moving an element to a 0-based place in the reading order list (every readable element gets listed). */
export function moveInReadingOrder(c: OrderSource, id: string, to: number): string[] {
  const ids = readingOrderInfo(c).items.map((x) => x.element.id);
  const from = ids.indexOf(id);
  if (from < 0) return ids;
  ids.splice(from, 1);
  ids.splice(Math.max(0, Math.min(to, ids.length)), 0, id);
  return ids;
}

/** {{Variable name}} → its current value. */
export const canvasText = (html: string, c: Pick<CanvasContent, "variables">, values: Record<string, number>) => interpolate(html, c.variables, values);

const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
/** What an element is called: its layer name, label, text or kind. */
export const elementName = (e: Pick<CanvasElement, "name" | "label" | "text" | "kind">, i?: number) =>
  e.name?.trim() || e.label?.trim() || plain(e.text).slice(0, 40) || `${e.kind[0]!.toUpperCase()}${e.kind.slice(1)}${i === undefined ? "" : ` ${i + 1}`}`;

/** Accessible name of an interactive element. */
export const accessibleName = (e: Pick<CanvasElement, "label" | "text" | "image">) => e.label?.trim() || plain(e.text) || e.image?.alt?.trim() || "";

const overlap = (a: CanvasElement["frame"], b: CanvasElement["frame"]) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export interface CanvasProblem {
  severity: "error" | "warning";
  code: string;
  /** The device layout the problem is in (desktop when left out). */
  device?: "tablet" | "phone";
  message: string;
  /** Element or trigger the problem is about. */
  element?: string;
  trigger?: string;
}

/** Everything the validator and the editor warn about. */
export function analyzeCanvas(c: CanvasContent): CanvasProblem[] {
  const out: CanvasProblem[] = [];
  const els = new Map(c.elements.map((e, i) => [e.id, { e, i }]));
  const vars = new Set(c.variables.map((v) => v.id));
  const interactive = interactiveIds(c);
  const ids = new Set<string>();
  for (const e of c.elements) {
    if (ids.has(e.id)) out.push({ severity: "error", code: "canvas-duplicate-id", message: `Two canvas elements share the id ${e.id}.`, element: e.id });
    ids.add(e.id);
  }
  c.triggers.forEach((t, ti) => {
    const label = `Trigger ${ti + 1}`;
    if ((t.on === "click" || t.on === "hover") && !t.element) out.push({ severity: "error", code: "canvas-trigger-element", message: `${label} (${t.on}) has no element to ${t.on}.`, trigger: t.id });
    if (t.element && !els.has(t.element)) out.push({ severity: "error", code: "canvas-unknown-element", message: `${label} listens to an element that doesn't exist.`, trigger: t.id });
    if (t.on === "time" && t.at === undefined) out.push({ severity: "error", code: "canvas-trigger-time", message: `${label} runs at a time, but no time is set.`, trigger: t.id });
    if (t.on === "variable" && t.when.length === 0) out.push({ severity: "error", code: "canvas-trigger-condition", message: `${label} runs when a variable changes, but has no condition.`, trigger: t.id });
    for (const w of t.when) if (!vars.has(w.variableId)) out.push({ severity: "error", code: "canvas-unknown-variable", message: `${label} tests a variable that doesn't exist.`, trigger: t.id });
    for (const a of t.actions) {
      if (["show", "hide", "toggle", "set-state", "toggle-selected"].includes(a.do) && (!a.target || !els.has(a.target))) out.push({ severity: "error", code: "canvas-unknown-target", message: `${label} changes an element that doesn't exist.`, trigger: t.id });
      if (a.do === "set-state" && !a.state) out.push({ severity: "error", code: "canvas-action-state", message: `${label} sets a state but doesn't say which.`, trigger: t.id });
      if ((a.do === "set-variable" || a.do === "add-variable") && (!a.variableId || !vars.has(a.variableId))) out.push({ severity: "error", code: "canvas-unknown-variable", message: `${label} changes a variable that doesn't exist.`, trigger: t.id });
      if (a.do === "open-url" && !/^https?:\/\//i.test(a.url ?? "")) out.push({ severity: "error", code: "canvas-action-url", message: `${label} opens a web page without a valid address.`, trigger: t.id });
    }
  });
  if (c.focusOrder?.length)
    for (const id of readingOrderInfo(c).fresh) {
      const i = els.get(id)!.i;
      out.push({ severity: "warning", code: "canvas-reading-order-new", message: `"${elementName(c.elements[i]!, i)}" isn't in the custom reading order yet, so screen readers reach it last. Place it in the reading order (or reset to the visual order).`, element: id });
    }
  const shown = new Set(c.triggers.flatMap((t) => t.actions.filter((a) => a.do === "show" || a.do === "toggle").map((a) => a.target)));
  for (const [id, { e, i }] of els) {
    const n = `"${elementName(e, i)}"`;
    if (e.hidden && !shown.has(id)) out.push({ severity: "warning", code: "canvas-never-shown", message: `${n} starts hidden and no trigger shows it.`, element: id });
    if (e.kind === "image" && !e.image) out.push({ severity: "error", code: "canvas-image-missing", message: `Image ${n} has no picture.`, element: id });
    if (e.kind === "image" && e.image && !e.image.decorative && !e.image.alt.trim()) out.push({ severity: "error", code: "canvas-alt", message: `Image ${n} needs alt text (or mark it decorative).`, element: id });
    if (interactive.has(id) && !accessibleName(e)) out.push({ severity: "error", code: "canvas-name", message: `Clickable element ${n} needs a label for screen readers.`, element: id });
    if (e.kind === "button" && !c.triggers.some((t) => t.element === id)) out.push({ severity: "warning", code: "canvas-button-inert", message: `Button ${n} doesn't do anything yet: add a click trigger.`, element: id });
    if (e.kind === "audio" && !e.audio) out.push({ severity: "error", code: "canvas-media-missing", message: `Audio ${n} has no file.`, element: id });
    if (e.kind === "video" && !e.video) out.push({ severity: "error", code: "canvas-media-missing", message: `Video ${n} has no file.`, element: id });
    if (e.kind === "video" && e.video && !e.captionsSrc) out.push({ severity: "warning", code: "canvas-captions", message: `Video ${n} has no captions.`, element: id });
    if (e.kind === "shape" && e.gradient && plain(e.text)) out.push({ severity: "warning", code: "canvas-gradient-text", message: `${n} has text, so its gradient is replaced by its surface (text contrast must be solvable).`, element: id });
    for (const d of ["desktop", "tablet", "phone"] as const) {
      if (d !== "desktop" && (!c.devices?.[d] || hiddenOn(e, c, d))) continue;
      const f = frameOn(e, c, d);
      const where = d === "desktop" ? "" : ` in the ${d} layout`;
      if (f.x + f.w > 100.5 || f.y + f.h > 100.5) out.push({ severity: "warning", code: "canvas-outside", message: `${n} sticks out of the canvas${where} and will be cut off.`, element: id, ...(d !== "desktop" && { device: d }) });
    }
    // Text with no background over a picture: its contrast depends on the picture, so it can't be guaranteed.
    if (e.kind === "text" && e.surface === "none" && plain(e.text)) {
      const on = (["desktop", "tablet", "phone"] as const).find(
        (d) => (d === "desktop" || (c.devices?.[d] && !hiddenOn(e, c, d))) && c.elements.slice(0, i).some((u) => u.kind === "image" && !hiddenOn(u, c, d) && overlap(frameOn(u, c, d), frameOn(e, c, d))),
      );
      if (on)
        out.push({ severity: "warning", code: "canvas-text-on-image", message: `${n} sits on a picture with no background${on === "desktop" ? "" : ` in the ${on} layout`}, so its contrast can't be checked. Give it a surface.`, element: id, ...(on !== "desktop" && { device: on }) });
    }
  }
  return out;
}
