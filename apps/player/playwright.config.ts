import { defineConfig } from "@playwright/test";

// Frame timing and pixel baselines are sensitive to CPU load, so they run after
// the functional specs, one at a time.
const SENSITIVE = /(motion-perf|visual)\.spec\.ts/;

// BROWSER=firefox or BROWSER=webkit (Safari's engine) runs the same specs there; the default is Chromium.
const browserName = (process.env.BROWSER || "chromium") as "chromium" | "firefox" | "webkit";

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  // Firefox and WebKit drop a key press or a click now and then in CI: one more try, reported as "flaky".
  retries: browserName === "chromium" ? 0 : 1,
  // They also start pages more slowly on a busy CI machine than the default 5 seconds allows.
  expect: { timeout: browserName === "chromium" ? 5_000 : 15_000 },
  // Baselines predate the projects split: keep their names (no project suffix).
  snapshotPathTemplate: "{testDir}/{testFilePath}-snapshots/{arg}{-snapshotSuffix}{ext}",
  use: { browserName, baseURL: "http://localhost:5181/", viewport: { width: 1440, height: 900 } },
  webServer: { command: "npx vite --port 5181 --strictPort", url: "http://localhost:5181/", reuseExistingServer: true },
  projects: [
    { name: "functional", testMatch: /.*\.spec\.ts/, testIgnore: SENSITIVE },
    { name: "timing", testMatch: SENSITIVE, dependencies: ["functional"], fullyParallel: false, workers: 1 },
  ],
});
