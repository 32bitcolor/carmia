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

/** The clickable elements a learner has to visit for 'visit-all' completion. */
export const clickTargets = (c: Pick<CanvasContent, "triggers">) => [...new Set(c.triggers.filter((t) => t.on === "click" && t.element).map((t) => t.element!))];

/** Reading order: top to bottom, then left to right (elements within 3% of each other's top count as one row). */
export function readingOrder<E extends Pick<CanvasElement, "frame">>(elements: readonly E[]): E[] {
  return [...elements].sort((a, b) => (Math.abs(a.frame.y - b.frame.y) < 3 ? a.frame.x - b.frame.x : a.frame.y - b.frame.y));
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
    if (e.frame.x + e.frame.w > 100.5 || e.frame.y + e.frame.h > 100.5) out.push({ severity: "warning", code: "canvas-outside", message: `${n} sticks out of the canvas and will be cut off.`, element: id });
    // Text with no background over a picture: its contrast depends on the picture, so it can't be guaranteed.
    if (e.kind === "text" && e.surface === "none" && plain(e.text) && c.elements.slice(0, i).some((u) => u.kind === "image" && overlap(u.frame, e.frame)))
      out.push({ severity: "warning", code: "canvas-text-on-image", message: `${n} sits on a picture with no background, so its contrast can't be checked. Give it a surface.`, element: id });
  }
  return out;
}
