import { PLAYER_TARGETS, type Action, type Condition, type Project, type Trigger, type When } from "./schema.ts";
import { READONLY_BUILTINS, SETTABLE_BUILTINS } from "./engine/builtins.ts";
import { ProjectIndex, type SlideEntry } from "./engine/project-index.ts";

export interface Issue {
  level: "error" | "warning";
  /** Where: slide id, then layer / trigger id when relevant. */
  slide?: string;
  layer?: string;
  trigger?: string;
  message: string;
}

const BUILTIN_STATE_OK = new Set(["Normal", "Hidden", "Disabled"]);

/** Reference checks the editor and MCP run before preview/publish. */
export function validateProject(p: Project): Issue[] {
  const issues: Issue[] = [];
  const idx = new ProjectIndex(p);
  const vars = new Map(p.variables.map((v) => [v.name, v.type]));
  const isVar = (n: string) => vars.has(n) || n in SETTABLE_BUILTINS || (READONLY_BUILTINS as readonly string[]).includes(n);
  const slideIds = new Set(idx.slides.map((s) => s.slide.id));
  const sceneIds = new Set(p.scenes.map((s) => s.id));

  if (!sceneIds.has(p.startScene)) issues.push({ level: "error", message: `Starting scene "${p.startScene}" doesn't exist` });
  if (idx.slides.length === 0) issues.push({ level: "error", message: "The project has no slides" });

  const seen = new Set<string>();
  for (const v of p.variables) {
    if (seen.has(v.name.toLowerCase())) issues.push({ level: "error", message: `Variable "${v.name}" is defined twice` });
    seen.add(v.name.toLowerCase());
  }

  function checkTrigger(t: Trigger, s: SlideEntry, ctx: Omit<Issue, "level" | "message">) {
    const err = (message: string) => issues.push({ ...ctx, level: "error", message });
    checkWhen(t.when, s, err);
    checkAction(t.action, s, err);
    if (t.else) checkAction(t.else, s, err);
    if (t.else && t.conditions.length === 0) issues.push({ ...ctx, level: "warning", message: "An Else action without conditions never runs" });
    for (const c of t.conditions) checkCondition(c, s, err);
  }

  const objOk = (s: SlideEntry, id: string) => s.objects.has(id) || (PLAYER_TARGETS as readonly string[]).includes(id);
  const stateOk = (s: SlideEntry, id: string, state: string) => BUILTIN_STATE_OK.has(state) || !!s.objects.get(id)?.obj.states.some((x) => x.name === state);
  const layerOk = (s: SlideEntry, id: string | undefined) => !id || id === "this" || s.layers.has(id);

  function checkWhen(w: When, s: SlideEntry, err: (m: string) => void) {
    if ("object" in w && w.object && !objOk(s, w.object)) err(`"When" refers to a missing object "${w.object}"`);
    if ("timeline" in w && !s.layers.has(w.timeline) && !s.objects.has(w.timeline)) err(`"When" refers to a missing timeline "${w.timeline}"`);
    if (w.on === "timelineReaches" && "cue" in w.at) {
      const cue = (w.at as { cue: string }).cue;
      if (!s.layers.get(w.timeline)?.cuePoints.some((c) => c.id === cue)) err(`Cue point "${cue}" doesn't exist`);
    }
    if (w.on === "variableChanges" && !isVar(w.variable)) err(`Variable "${w.variable}" doesn't exist`);
    if (w.on === "stateChanges" && !stateOk(s, w.object, w.state)) err(`Object "${w.object}" has no state "${w.state}"`);
    if ((w.on === "draggedOver" || w.on === "droppedOn") && !objOk(s, w.target)) err(`Drop target "${w.target}" doesn't exist`);
    if ((w.on === "intersects" || w.on === "intersectionEnds") && !objOk(s, w.other)) err(`Object "${w.other}" doesn't exist`);
  }

  function checkAction(a: Action, s: SlideEntry, err: (m: string) => void) {
    if ("object" in a && a.object && !s.objects.has(a.object)) err(`${a.do} refers to a missing object "${a.object}"`);
    if (a.do === "changeState" && s.objects.has(a.object) && !stateOk(s, a.object, a.state)) err(`Object "${a.object}" has no state "${a.state}"`);
    if ((a.do === "showLayer" || a.do === "hideLayer") && !layerOk(s, a.layer)) err(`Layer "${a.layer}" isn't on this slide`);
    if ((a.do === "jumpToTime" || a.do === "pauseTimeline" || a.do === "resumeTimeline") && !layerOk(s, a.layer)) err(`Layer "${a.layer}" isn't on this slide`);
    if ((a.do === "jumpToSlide" && a.slide !== "next" && a.slide !== "previous" && !slideIds.has(a.slide)) || (a.do === "lightboxSlide" && !slideIds.has(a.slide))) err(`Slide "${a.slide}" doesn't exist`);
    if (a.do === "jumpToScene" && !sceneIds.has(a.scene)) err(`Scene "${a.scene}" doesn't exist`);
    if (a.do === "adjustVariable") {
      if (!vars.has(a.variable) && !(a.variable in SETTABLE_BUILTINS)) err(`Variable "${a.variable}" doesn't exist (or is read-only)`);
      const type = vars.get(a.variable) ?? SETTABLE_BUILTINS[a.variable];
      if (a.op === "toggle" && type !== "boolean") err(`Toggle only works on True/False variables`);
      if (["add", "subtract", "multiply", "divide"].includes(a.op) && type !== "number") err(`${a.op} only works on number variables`);
      if (a.value && "variable" in a.value && !isVar(a.value.variable)) err(`Variable "${a.value.variable}" doesn't exist`);
    }
  }

  function checkCondition(c: Condition, s: SlideEntry, err: (m: string) => void) {
    if (c.kind === "variable") {
      if (!isVar(c.variable)) err(`Variable "${c.variable}" doesn't exist`);
      if ("variable" in c.value && !isVar(c.value.variable)) err(`Variable "${c.value.variable}" doesn't exist`);
      if ((c.op === "between" || c.op === "notBetween") && !c.value2) err(`"${c.op}" needs two values`);
    } else if (c.kind === "object") {
      if (!s.objects.has(c.object)) err(`Condition refers to a missing object "${c.object}"`);
      else if (!stateOk(s, c.object, c.state)) err(`Object "${c.object}" has no state "${c.state}"`);
    }
  }

  for (const s of idx.slides) {
    const ctx = { slide: s.slide.id };
    const ids = new Set<string>();
    for (const [id] of s.objects) {
      if (ids.has(id)) issues.push({ ...ctx, level: "error", message: `Object id "${id}" is used twice` });
      ids.add(id);
    }
    for (const layer of s.layers.values()) {
      for (const t of layer.triggers) checkTrigger(t, s, { ...ctx, layer: layer.id, trigger: t.id });
    }
  }

  return issues;
}
