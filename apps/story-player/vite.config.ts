import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

/**
 * virtual:sf-project: the project validated by the schema at build time, so
 * Zod stays out of the learner bundle. SF_PROJECT overrides the file.
 */
function projectModule(): Plugin {
  const id = "virtual:sf-project";
  const file = resolve(import.meta.dirname, process.env.SF_PROJECT ?? "../../examples/story/engine-tour.json");
  return {
    name: "sf-project",
    resolveId: (s) => (s === id ? "\0" + id : undefined),
    async load(s) {
      if (s !== "\0" + id) return;
      this.addWatchFile(file);
      const { Project, validateProject } = await import("@courseforge/story");
      const project = Project.parse(JSON.parse(readFileSync(file, "utf8")));
      const errors = validateProject(project).filter((i) => i.level === "error");
      if (errors.length) this.warn(`Project has ${errors.length} error(s): ${errors.map((e) => e.message).join("; ")}`);
      return `export default ${JSON.stringify(project)};`;
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), projectModule()],
  build: { target: "es2022" },
});
