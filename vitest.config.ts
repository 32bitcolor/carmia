import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["packages/*/src/**/*.test.ts", "apps/studio/src/**/*.test.ts", "apps/player/src/**/*.test.ts", "apps/operator/src/**/*.test.ts"] } });
