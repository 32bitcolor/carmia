import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * virtual:cf-course: the course validated by the schema, with its light/dark
 * themes precomputed. Keeps Zod and the colour engine out of the learner bundle.
 * CF_COURSE overrides the course file (defaults to the golden sample).
 */
function courseModule(): Plugin {
  const id = "virtual:cf-course";
  const file = resolve(import.meta.dirname, process.env.CF_COURSE ?? "../../examples/golden/the-art-of-feedback.json");
  return {
    name: "cf-course",
    resolveId: (s) => (s === id ? "\0" + id : undefined),
    async load(s) {
      if (s !== "\0" + id) return;
      this.addWatchFile(file);
      const { Course } = await import("@courseforge/schema");
      const { prepareThemes } = await import("@courseforge/design");
      const course = Course.parse(JSON.parse(readFileSync(file, "utf8")));
      return `export default ${JSON.stringify({ course, themes: prepareThemes(course.theme) })};`;
    },
  };
}

export default defineConfig({
  plugins: [react(), courseModule()],
  // Relative base so the built player runs from any folder (LMS packages, file shares).
  base: "./",
  server: { port: 5180, fs: { allow: ["../.."] } },
});
