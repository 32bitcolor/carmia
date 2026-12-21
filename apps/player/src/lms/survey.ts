import { langMap } from "./lang.ts";
import type { TrackEvent } from "@carmia/blocks";
import { timespan12, timestamp2004 } from "./interactions.ts";

export type SurveyEvent = Extract<TrackEvent, { type: "survey" }>;
type Response = SurveyEvent["responses"][number];

const letter = (i: number) => String.fromCharCode(97 + (i % 26));
const choiceIndex = (r: Response, id: string) => Math.max(0, (r.choices ?? []).findIndex((c) => c.id === id));

/**
 * One survey answer as an LMS interaction: no right answer, so result "neutral", weight 0 and no
 * correct-responses pattern. Values are kept within each SCORM version's data-model limits.
 */
export function scormSurveyInteraction(r: Response, blockId: string, is12: boolean) {
  const id = `survey_${blockId}_${r.questionId}`.replace(/[^\w.-]/g, "_").slice(0, is12 ? 255 : 4000);
  const scale = r.kind === "scale" || r.kind === "sentiment";
  // SCORM 1.2 likert responses are one character; a 10-point answer is reported as fill-in instead.
  const type = scale ? (is12 && Number(r.value) > 9 ? "fill-in" : "likert") : r.kind === "choice" || r.kind === "multi" ? "choice" : is12 || r.kind === "short" ? "fill-in" : "long-fill-in";
  let response: string;
  if (scale) response = String(r.value);
  else if (Array.isArray(r.value)) response = r.value.map((v) => letter(choiceIndex(r, v))).join(is12 ? "," : "[,]");
  else if (r.kind === "choice") response = letter(choiceIndex(r, String(r.value)));
  else response = String(r.value).trim().slice(0, is12 ? 255 : type === "fill-in" ? 250 : 4000);
  return { id, type, response, description: r.prompt.slice(0, 250), time: is12 ? timespan12(0) : timestamp2004() };
}

/** xAPI: one "answered" statement per survey answer (an unscored cmi.interaction). */
export function xapiSurveyStatement(r: Response, base: string) {
  const scale = r.kind === "scale" || r.kind === "sentiment";
  const interactionType = scale ? "likert" : r.kind === "choice" || r.kind === "multi" ? "choice" : r.kind === "long" ? "long-fill-in" : "fill-in";
  const definition: Record<string, unknown> = { type: "http://adlnet.gov/expapi/activities/cmi.interaction", name: langMap(r.prompt || "Survey question"), interactionType };
  if (interactionType === "choice") definition.choices = (r.choices ?? []).map((c) => ({ id: c.id, description: langMap(c.text) }));
  const response = Array.isArray(r.value) ? r.value.join("[,]") : String(r.value);
  return { object: { objectType: "Activity", id: `${base}/survey/${encodeURIComponent(r.questionId)}`, definition }, result: { response } };
}
