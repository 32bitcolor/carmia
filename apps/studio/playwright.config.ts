import { defineConfig } from "@playwright/test";

// Studio gates. Needs the local stack running (see docs/DEVELOPING.md):
// Postgres (cf-postgres :5433), collab server (:3200), studio dev (:3100) with the
// player built into public/demo, and the dev account owner@courseforge.local.
// BROWSER=firefox or BROWSER=webkit (Safari's engine) runs the same specs there; the default is Chromium.
const browserName = (process.env.BROWSER || "chromium") as "chromium" | "firefox" | "webkit";

// APPEARANCE=dark runs them on a device set to dark, where the studio is dark too (axe then checks the dark colors).
const colorScheme = process.env.APPEARANCE === "dark" ? "dark" : "light";

export default defineConfig({
  testDir: "tests",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  // Firefox and WebKit drop a key press or a click now and then in CI: one more try, reported as "flaky".
  retries: browserName === "chromium" ? 0 : 1,
  workers: 1,
  use: { browserName, colorScheme, baseURL: process.env.STUDIO_URL ?? "http://localhost:3100", viewport: { width: 1600, height: 1000 } },
});
