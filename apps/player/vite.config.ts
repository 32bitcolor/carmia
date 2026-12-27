import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * virtual:cf-course: the course validated by the schema, with its light/dark
 * themes precomputed. Keeps Zod and the color engine out of the learner bundle.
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
      const { Course } = await import("@carmia/schema");
      const { prepareThemes, courseBackgrounds } = await import("@carmia/design");
      const course = Course.parse(JSON.parse(readFileSync(file, "utf8")));
      return `export default ${JSON.stringify({ course, themes: prepareThemes(course.theme, courseBackgrounds(course)) })};`;
    },
  };
}

/**
 * Export build (`vite build --mode export`): one classic script, no ES modules,
 * because browsers refuse module scripts from file:// — exported courses must
 * open by double-clicking index.html.
 */
function classicScript(): Plugin {
  return {
    name: "cf-classic-script",
    apply: "build",
    transformIndexHtml: (html) => html.replace(/<script type="module" crossorigin/g, '<script defer').replace(/ crossorigin/g, ""),
  };
}

export default defineConfig(({ mode }) => {
  const exporting = mode === "export";
  return {
    plugins: [react(), courseModule(), ...(exporting ? [classicScript()] : [])],
    // Relative base so the built player runs from any folder (LMS packages, file shares).
    base: "./",
    // The server puts a new nonce here for every page it sends (deploy/nginx.conf). Exported courses have no policy.
    ...(!exporting && { html: { cspNonce: "__CF_NONCE__" } }),
    server: { port: 5180, fs: { allow: ["../.."] } },
    build: exporting
      ? { outDir: "dist-export", modulePreload: false, cssCodeSplit: false, rolldownOptions: { output: { format: "iife", inlineDynamicImports: true } } }
      : undefined,
    // The exporter copies exactly the media a course uses; don't ship the sample folder.
    publicDir: exporting ? false : "public",
  };
});
