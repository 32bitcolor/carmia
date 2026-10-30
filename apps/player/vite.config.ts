import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // Relative base so the built player runs from any folder (LMS packages, file shares).
  base: "./",
  server: { port: 5180, fs: { allow: ["../.."] } },
});
