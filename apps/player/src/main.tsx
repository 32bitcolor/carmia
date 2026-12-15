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
import { App } from "./App.tsx";
import { CORE_LABELS } from "@courseforge/schema/labels";
import { blockedOutsideLms, startTracker } from "./lms/load.ts";
import type { LiveInfo } from "./lms/tracker.ts";

const params = new URLSearchParams(location.search);

/**
 * The course arrives pre-validated with its themes precomputed (virtual:cf-course,
 * built by the Vite plugin; the studio's exporter does the same). Only `?src=`
 * (load another course) and `?theme=` (try another preset) pull in the schema
 * and theme engine, as lazy chunks.
 */
async function load(): Promise<{ course: Course; themes: PreparedThemes; live?: LiveInfo }> {
  // Exported courses embed the (already validated) course and its themes in index.html.
  const embedded = document.getElementById("cf-course");
  // Live packages add { live: { version, notify, reset } }.
  if (embedded?.textContent) return JSON.parse(embedded.textContent) as { course: Course; themes: PreparedThemes; live?: LiveInfo };
  const src = params.get("src");
  const preset = params.get("theme");
  // The bundled sample course is data, not code: loaded on demand so it doesn't count against the JS budget.
  const prepared = (await import("virtual:cf-course")).default;
  if (!src && !preset) return prepared;
  const [{ Course }, { prepareThemes, courseBackgrounds }] = await Promise.all([import("@courseforge/schema"), import("@courseforge/design")]);
  const course = src ? Course.parse(await (await fetch(src)).json()) : structuredClone(prepared.course);
  if (preset) course.theme = { ...course.theme, preset, mode: undefined };
  return { course, themes: prepareThemes(course.theme, courseBackgrounds(course)) };
}

// Embed mode (studio preview, PDF renderer) loads its own module; learners never download it.
if (params.has("embed")) void import("./embed.tsx").then((m) => m.embed());
else
  load().then(async ({ course, themes, live }) => {
    document.title = course.title;
    // A Training Deck's presenter view (a second window): never a second LMS session or another learner.
    const presenting = course.format === "deck" && location.hash.startsWith("#/presenter");
    if (!presenting && (await blockedOutsideLms(course))) {
      const root = document.getElementById("root")!;
      const msg = document.createElement("p");
      msg.className = "cf-lmsonly";
      msg.setAttribute("role", "alert");
      msg.textContent = course.labels.lmsOnly ?? CORE_LABELS.lmsOnly;
      root.replaceChildren(msg);
      return;
    }
    const t = presenting ? await import("./lms/tracker.ts").then(({ Tracker, localAdapter }) => new Tracker(course, localAdapter(`presenter:${course.id}`), { state: null, mode: "browse" })) : await startTracker(course, live);
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App course={course} themes={themes} tracker={t} />
      </StrictMode>,
    );
  });
