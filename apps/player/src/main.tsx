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

const params = new URLSearchParams(location.search);

/**
 * The course arrives pre-validated with its themes precomputed (virtual:cf-course,
 * built by the Vite plugin; the studio's exporter does the same). Only `?src=`
 * (load another course) and `?theme=` (try another preset) pull in the schema
 * and theme engine, as lazy chunks.
 */
async function load(): Promise<{ course: Course; themes: PreparedThemes }> {
  const src = params.get("src");
  const preset = params.get("theme");
  if (!src && !preset) return prepared;
  const [{ Course }, { prepareThemes }] = await Promise.all([import("@courseforge/schema"), import("@courseforge/design")]);
  const course = src ? Course.parse(await (await fetch(src)).json()) : structuredClone(prepared.course);
  if (preset) course.theme = { ...course.theme, preset, mode: undefined };
  return { course, themes: prepareThemes(course.theme) };
}

load().then(({ course, themes }) => {
  document.title = course.title;
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App course={course} themes={themes} />
    </StrictMode>,
  );
});
