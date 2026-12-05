import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  timeout: 60_000,
  use: { baseURL: "http://localhost:5191/", viewport: { width: 1440, height: 900 } },
  webServer: { command: "npx vite --port 5191 --strictPort", url: "http://localhost:5191/", reuseExistingServer: true },
});
