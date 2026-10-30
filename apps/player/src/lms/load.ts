import type { Course } from "@courseforge/schema";
import { localAdapter, Tracker, type LmsAdapter } from "./tracker.ts";

/** Set by the studio's LMS packager: `<script id="cf-lms" type="application/json">`. */
export interface LmsConfig {
  standard: "scorm12" | "scorm2004" | "xapi" | "cmi5";
  /** The course's activity IRI (xAPI / cmi5). */
  activityId: string;
}

export function lmsConfig(): LmsConfig | null {
  const el = document.getElementById("cf-lms");
  try {
    return el?.textContent ? (JSON.parse(el.textContent) as LmsConfig) : null;
  } catch {
    return null;
  }
}

/** Pick the adapter for this launch (LMS code loads only in packaged courses) and start the session. */
export async function startTracker(course: Course): Promise<Tracker> {
  const cfg = lmsConfig();
  let adapter: LmsAdapter = localAdapter(course.id);
  if (cfg?.standard === "scorm12" || cfg?.standard === "scorm2004") adapter = (await import("./scorm.ts")).scormAdapter(cfg.standard === "scorm12" ? "1.2" : "2004", course);
  else if (cfg?.standard === "xapi") adapter = (await import("./xapi.ts")).xapiAdapter(course, cfg);
  else if (cfg?.standard === "cmi5") adapter = (await import("./cmi5.ts")).cmi5Adapter(course);
  const launch = await adapter.init(course).catch((e: unknown) => {
    console.error("CourseForge: LMS launch failed", e);
    return { state: null, mode: "normal" as const };
  });
  return new Tracker(course, adapter, launch);
}
