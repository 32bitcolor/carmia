import { defineConfig } from "@playwright/test";

// Studio gates. Needs the local stack running (see docs/DEVELOPING.md):
// Postgres (cf-postgres :5433), collab server (:3200), studio dev (:3100) with the
// player built into public/demo, and the dev account owner@courseforge.local.
export default defineConfig({
  testDir: "tests",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  workers: 1,
  use: { baseURL: process.env.STUDIO_URL ?? "http://localhost:3100", viewport: { width: 1600, height: 1000 } },
});
