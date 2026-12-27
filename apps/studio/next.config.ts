import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";

const config: NextConfig = {
  output: "standalone",
  // Monorepo: trace workspace packages from the repo root.
  outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
  transpilePackages: ["@carmia/schema", "@carmia/design", "@carmia/motion", "@carmia/blocks", "@carmia/collab", "@carmia/quality", "@carmia/brand", "@carmia/import", "@carmia/capture"],
  // A separate build folder lets a production build run beside next dev (NEXT_DIST_DIR=.next-check).
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  poweredByHeader: false,
  // WOFF2 conversion (font library): a large WebAssembly-in-JS module, loaded from node_modules at run time.
  serverExternalPackages: ["wawoff2"],
  // No floating dev badge (it also shows up in the help center's screenshots).
  devIndicators: false,
  async headers() {
    const always = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Always sent: headers are fixed at build time, and browsers ignore HSTS on plain-http (local) responses.
      { key: "Strict-Transport-Security", value: "max-age=31536000" },
    ];
    return [
      // Pages can't be framed by other sites (clickjacking: the OAuth consent, admin and sharing screens).
      // Not for what live packages frame or load from inside an LMS: Storyline publishes, uploaded assets, the live API, LTI.
      {
        source: "/:path((?!s/|storyline/|assets/|api/live/|api/lti/|api/assets|api/file-review|api/captures/|_next/).*)",
        headers: [...always, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
      },
      // Share links send a policy with each page (app/s/[token]/route.ts), which one from here would replace.
      { source: "/s/:path*", headers: [...always, { key: "X-Frame-Options", value: "SAMEORIGIN" }] },
      // An author's code block in the editor runs in this page: always sandboxed, so never as part of Carmia.
      { source: "/code-frame.html", headers: [{ key: "Content-Security-Policy", value: "sandbox allow-scripts allow-forms allow-popups allow-modals; frame-ancestors 'self'" }] },
      // Capture routes set their own policies (a capture renders under a no-script CSP; files are sandboxed).
      { source: "/api/captures/:path*", headers: always },
      // LTI launches are shown inside an LMS (any domain): each response sets its own frame-ancestors.
      { source: "/api/lti/:path*", headers: always },
      // Files in review (and their JSON routes) are sandboxed too: an uploaded file can never run as a page on our origin.
      {
        source: "/api/:kind(file-review|file-reviews)/:path*",
        headers: [...always, { key: "X-Frame-Options", value: "SAMEORIGIN" }, { key: "Content-Security-Policy", value: "sandbox; frame-ancestors 'self'" }],
      },
    ];
  },
};

export default config;
