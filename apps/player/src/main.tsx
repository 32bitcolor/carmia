import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "@courseforge/blocks/styles.css";
import "./player.css";

import type { PreparedThemes } from "@courseforge/design";
import type { Course } from "@courseforge/schema";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import prepared from "virtual:cf-course";
import { App } from "./App.tsx";
import { startTracker } from "./lms/load.ts";

const params = new URLSearchParams(location.search);

/**
 * The course arrives pre-validated with its themes precomputed (virtual:cf-course,
 * built by the Vite plugin; the studio's exporter does the same). Only `?src=`
 * (load another course) and `?theme=` (try another preset) pull in the schema
 * and theme engine, as lazy chunks.
 */
async function load(): Promise<{ course: Course; themes: PreparedThemes }> {
  // Exported courses embed the (already validated) course and its themes in index.html.
  const embedded = document.getElementById("cf-course");
  if (embedded?.textContent) return JSON.parse(embedded.textContent) as { course: Course; themes: PreparedThemes };
  const src = params.get("src");
  const preset = params.get("theme");
  if (!src && !preset) return prepared;
  const [{ Course }, { prepareThemes }] = await Promise.all([import("@courseforge/schema"), import("@courseforge/design")]);
  const course = src ? Course.parse(await (await fetch(src)).json()) : structuredClone(prepared.course);
  if (preset) course.theme = { ...course.theme, preset, mode: undefined };
  return { course, themes: prepareThemes(course.theme) };
}

/**
 * Embed mode (`?embed`): the studio's live preview. The parent window posts the
 * current course on every change; only same-origin messages are accepted.
 */
/** The studio preview starts fresh each time it opens. */
const trackers = new Map<string, Awaited<ReturnType<typeof startTracker>>>();
let tracker: (c: Course) => Awaited<ReturnType<typeof startTracker>>;

async function embed() {
  const { Tracker, localAdapter } = await import("./lms/tracker.ts");
  tracker = (c) => {
    // One per course for the life of the preview (edits arrive many times a second; progress persists across them).
    let t = trackers.get(c.id);
    if (!t) trackers.set(c.id, (t = new Tracker(c, localAdapter(`preview:${c.id}`), { state: null, mode: "normal" })));
    return t;
  };
  const [{ Course }, { prepareThemes }] = await Promise.all([import("@courseforge/schema"), import("@courseforge/design")]);
  const root = createRoot(document.getElementById("root")!);
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "cf:course") return;
    const parsed = Course.safeParse(e.data.course);
    if (!parsed.success) return;
    document.title = parsed.data.title;
    root.render(
      <StrictMode>
        <App course={parsed.data} themes={prepareThemes(parsed.data.theme)} tracker={tracker(parsed.data)} />
      </StrictMode>,
    );
  });
  window.parent.postMessage({ type: "cf:ready" }, location.origin);
}

if (params.has("embed")) embed();
else
  load().then(async ({ course, themes }) => {
    document.title = course.title;
    const t = await startTracker(course);
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App course={course} themes={themes} tracker={t} />
      </StrictMode>,
    );
  });
