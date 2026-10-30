import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const config: NextConfig = {
  output: "standalone",
  // Monorepo: trace workspace packages from the repo root.
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  transpilePackages: ["@courseforge/schema", "@courseforge/design", "@courseforge/motion", "@courseforge/blocks", "@courseforge/collab"],
  poweredByHeader: false,
};

export default config;
