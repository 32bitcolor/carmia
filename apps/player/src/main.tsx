import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "@courseforge/blocks/styles.css";
import "./player.css";

import { Course } from "@courseforge/schema";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import golden from "../../../examples/golden/the-art-of-feedback.json";
import { App } from "./App.tsx";

const params = new URLSearchParams(location.search);

// Validate (and fill defaults) at load: the player only ever renders a parsed document.
// `?src=<url>` loads any course JSON (dev/review); otherwise the golden sample.
async function load() {
  const src = params.get("src");
  const raw = src ? await (await fetch(src)).json() : golden;
  const course = Course.parse(raw);
  const preset = params.get("theme");
  if (preset) course.theme.preset = preset;
  document.title = course.title;
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App course={course} />
    </StrictMode>,
  );
}
load();
