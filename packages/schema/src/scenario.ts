import type { BlockOf } from "./blocks.ts";

/**
 * Scenario logic shared by the player, the validator and the studio's map:
 * what counts as an ending, where a scene leads, how variables change, and
 * which scenes can be reached or can still reach an ending.
 */
export type ScenarioContent = BlockOf<"scenario">["content"];
export type Scene = ScenarioContent["scenes"][number];
export type Values = Record<string, number>;

/** The core expression a finer pose falls back to when the character has no picture for it. */
export const EMOTION_BASE: Record<Scene["emotion"], "neutral" | "happy" | "concerned" | "upset" | "surprised"> = {
  neutral: "neutral", happy: "happy", concerned: "concerned", upset: "upset", surprised: "surprised",
  talking: "neutral", asking: "neutral", thinking: "neutral", worried: "concerned", confused: "concerned", stressed: "concerned", alarmed: "surprised", angry: "upset", disappointed: "upset",
};
/** A cast member's picture for an expression: its own, else its core expression's, else neutral. */
export const emotionImage = <T>(images: Partial<Record<string, T>>, emotion: string): T | undefined =>
  images[emotion] ?? images[EMOTION_BASE[emotion as Scene["emotion"]] ?? "neutral"] ?? images.neutral;

/** A decision scene routes on variables instead of offering choices. */
export const isDecision = (s: Pick<Scene, "choices" | "routes" | "next">) => s.choices.length === 0 && (s.routes.length > 0 || !!s.next);
export const isEnding = (s: Pick<Scene, "choices" | "routes" | "next">) => s.choices.length === 0 && !isDecision(s);

export const startScene = (c: Pick<ScenarioContent, "scenes" | "start">) => c.scenes.find((s) => s.id === c.start) ?? c.scenes[0]!;

export const initialValues = (c: Pick<ScenarioContent, "variables">): Values => Object.fromEntries(c.variables.map((v) => [v.id, v.initial]));

export function applyEffects(values: Values, effects: Scene["choices"][number]["effects"]): Values {
  const out = { ...values };
  for (const e of effects) out[e.variableId] = e.op === "set" ? e.value : (out[e.variableId] ?? 0) + e.value;
  return out;
}

const test = (a: number, op: Scene["routes"][number]["op"], b: number) => (op === "gte" ? a >= b : op === "gt" ? a > b : op === "lte" ? a <= b : op === "lt" ? a < b : a === b);

/** Where a decision scene goes with these values (undefined: nowhere, i.e. a broken decision). */
export function routeFrom(scene: Scene, values: Values): string | undefined {
  return scene.routes.find((r) => test(values[r.variableId] ?? 0, r.op, r.value))?.next ?? scene.next;
}

/** {{Variable name}} → its current value (names match case-insensitively). */
export function interpolate(html: string, variables: readonly { id: string; name: string; initial: number }[], values: Values): string {
  if (!html.includes("{{")) return html;
  return html.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (m, name: string) => {
    const v = variables.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
    return v ? String(values[v.id] ?? v.initial) : m;
  });
}

export interface ScenarioEdge {
  from: string;
  to: string;
  /** "choice:<id>", "route:<id>" or "else". */
  via: string;
  label: string;
}

/** Every link in the scenario (links to 'end' point at the first ending, as the player does). */
export function scenarioEdges(c: ScenarioContent): ScenarioEdge[] {
  const firstEnding = c.scenes.find(isEnding)?.id;
  const target = (next: string) => (next === "end" ? firstEnding : next);
  const out: ScenarioEdge[] = [];
  for (const s of c.scenes) {
    for (const ch of s.choices) {
      const to = target(ch.next);
      if (to) out.push({ from: s.id, to, via: `choice:${ch.id}`, label: ch.text });
    }
    for (const r of s.routes) {
      const name = c.variables.find((v) => v.id === r.variableId)?.name ?? "?";
      out.push({ from: s.id, to: r.next, via: `route:${r.id}`, label: `${name} ${({ gte: "≥", gt: ">", lte: "≤", lt: "<", eq: "=" })[r.op]} ${r.value}` });
    }
    if (isDecision(s) && s.next) out.push({ from: s.id, to: s.next, via: "else", label: "otherwise" });
  }
  return out;
}

export interface ScenarioProblems {
  /** Links to scenes that don't exist: [scene id, via]. */
  broken: { scene: string; via: string }[];
  unreachable: string[];
  /** Reachable scenes from which no ending can be reached (learners get stuck in a loop). */
  trapped: string[];
  noEnding: boolean;
  /** Effects or routes naming variables that don't exist. */
  unknownVariables: { scene: string; via: string }[];
  /** Decision scenes with no fallback: learners get stuck when no route matches. */
  noFallback: string[];
}

export function analyzeScenario(c: ScenarioContent): ScenarioProblems {
  const ids = new Set(c.scenes.map((s) => s.id));
  const vars = new Set(c.variables.map((v) => v.id));
  const edges = scenarioEdges(c);
  const broken = edges.filter((e) => !ids.has(e.to)).map((e) => ({ scene: e.from, via: e.via }));
  const unknownVariables: ScenarioProblems["unknownVariables"] = [];
  for (const s of c.scenes) {
    for (const ch of s.choices) for (const ef of ch.effects) if (!vars.has(ef.variableId)) unknownVariables.push({ scene: s.id, via: `choice:${ch.id}` });
    for (const r of s.routes) if (!vars.has(r.variableId)) unknownVariables.push({ scene: s.id, via: `route:${r.id}` });
  }
  const out = new Map<string, string[]>();
  const inc = new Map<string, string[]>();
  for (const e of edges)
    if (ids.has(e.to)) {
      out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
      inc.set(e.to, [...(inc.get(e.to) ?? []), e.from]);
    }
  const walk = (from: string[], next: Map<string, string[]>) => {
    const seen = new Set(from);
    const queue = [...from];
    while (queue.length) for (const n of next.get(queue.shift()!) ?? []) if (!seen.has(n)) (seen.add(n), queue.push(n));
    return seen;
  };
  const reachable = walk([startScene(c).id], out);
  const endings = c.scenes.filter(isEnding).map((s) => s.id);
  const canFinish = walk(endings, inc);
  return {
    broken,
    unreachable: c.scenes.filter((s) => !reachable.has(s.id)).map((s) => s.id),
    trapped: c.scenes.filter((s) => reachable.has(s.id) && !canFinish.has(s.id)).map((s) => s.id),
    noEnding: endings.length === 0,
    unknownVariables,
    noFallback: c.scenes.filter((s) => s.choices.length === 0 && s.routes.length > 0 && !s.next).map((s) => s.id),
  };
}
