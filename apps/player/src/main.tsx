import "./no-eval.ts";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "@carmia/blocks/styles.css";
import "./player.css";

import type { PreparedThemes } from "@carmia/design";
import type { Course } from "@carmia/schema";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CodeFrames } from "./code-frame.tsx";
import { PlayerRoot } from "./Root.tsx";
import type { LanguageEdition } from "./languages.ts";
import { CORE_LABELS } from "@carmia/schema/labels";
import { blockedOutsideLms, startTracker } from "./lms/load.ts";
import type { LiveInfo } from "./lms/tracker.ts";

const params = new URLSearchParams(location.search);

/**
 * The course arrives pre-validated with its themes precomputed (virtual:cf-course,
 * built by the Vite plugin; the studio's exporter does the same). Only `?src=`
 * (load another course) and `?theme=` (try another preset) pull in the schema
 * and theme engine, as lazy chunks.
 */
type Loaded = { course: Course; themes: PreparedThemes; live?: LiveInfo; languages?: LanguageEdition[] };

async function load(): Promise<Loaded> {
  // Exported courses embed the (already validated) course and its themes in index.html.
  const embedded = document.getElementById("cf-course");
  // Live packages add { live: { version, notify, reset } }; multi-language packages add { languages: [{ locale, course }] }.
  if (embedded?.textContent) return JSON.parse(embedded.textContent) as Loaded;
  const src = params.get("src");
  const preset = params.get("theme");
  // The bundled sample course is data, not code: loaded on demand so it doesn't count against the JS budget.
  const prepared = (await import("virtual:cf-course")).default;
  if (!src && !preset) return prepared;
  const [{ Course }, { prepareThemes, courseBackgrounds }] = await Promise.all([import("@carmia/schema"), import("@carmia/design")]);
  // ?src= takes a course, or a multi-language bundle: { course, languages: [{ locale, course }] }.
  // Only from this site: a course from elsewhere would look like one of yours.
  if (src && new URL(src, location.href).origin !== location.origin) throw new Error("?src= takes a course on this site only.");
  const raw = src ? ((await (await fetch(src, { redirect: "error" })).json()) as { course?: unknown; languages?: { locale: string; course: unknown }[] }) : null;
  const bundle = raw && Array.isArray(raw.languages) ? raw : null;
  const course = raw ? Course.parse(bundle ? bundle.course : raw) : structuredClone(prepared.course);
  if (preset) course.theme = { ...course.theme, preset, mode: undefined };
  const languages = bundle?.languages?.map((l) => ({ locale: l.locale, course: Course.parse(l.course) }));
  return { course, themes: prepareThemes(course.theme, courseBackgrounds(course)), ...(languages && { languages }) };
}

// Embed mode (studio preview, PDF renderer) loads its own module; learners never download it.
if (params.has("embed")) void import("./embed.tsx").then((m) => m.embed());
else
  load().then(async ({ course, themes, live, languages: packaged }) => {
    // Live packages and share links carry their languages inside `live` (LMS packages already uploaded copy only that).
    const languages = packaged ?? live?.languages;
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
        <CodeFrames>
          <PlayerRoot editions={languages?.length ? [course, ...languages.map((l) => l.course)] : [course]} themes={themes} tracker={t} />
        </CodeFrames>
      </StrictMode>,
    );
  });
