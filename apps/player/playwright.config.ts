import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  testMatch: /.*\.spec\.ts/,
  timeout: 60_000,
  use: { baseURL: "http://localhost:5181/", viewport: { width: 1440, height: 900 } },
  webServer: { command: "npx vite --port 5181 --strictPort", url: "http://localhost:5181/", reuseExistingServer: true },
});
