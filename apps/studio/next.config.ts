import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const config: NextConfig = {
  output: "standalone",
  // Monorepo: trace workspace packages from the repo root.
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  transpilePackages: ["@courseforge/schema", "@courseforge/design", "@courseforge/motion", "@courseforge/blocks", "@courseforge/collab", "@courseforge/quality", "@courseforge/brand", "@courseforge/import"],
  // A separate build folder lets a production build run beside next dev (NEXT_DIST_DIR=.next-check).
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  poweredByHeader: false,
  // No floating dev badge (it also shows up in the help centre's screenshots).
  devIndicators: false,
};

export default config;
