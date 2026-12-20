import { build, context } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
const out = new URL("./dist/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
const opts = {
  entryPoints: { background: "src/background.ts", content: "src/content.ts", popup: "src/popup.ts", bridge: "src/bridge.ts", "site-access": "src/site-access.ts" },
  outdir: out, bundle: true, format: "iife", target: "chrome124", minify: !process.argv.includes("--watch"), legalComments: "none", logLevel: "info",
};
if (process.argv.includes("--watch")) await (await context(opts)).watch();
else {
  await build(opts);
  // The zip the studio offers for download (Load unpacked, until it's in the Chrome Web Store).
  const files = Object.fromEntries(readdirSync(out).filter((f) => !f.endsWith(".zip")).map((f) => [`carmia-capture/${f}`, readFileSync(out + f)]));
  writeFileSync(new URL("./carmia-capture.zip", import.meta.url).pathname, zipSync(files, { level: 9 }));
  console.log("carmia-capture.zip");
}
