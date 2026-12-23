import { build, context } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
const out = new URL("./dist/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
const opts = {
  entryPoints: {
    background: "src/background.ts", content: "src/content.ts", popup: "src/popup.ts", bridge: "src/bridge.ts", "site-access": "src/site-access.ts", settings: "src/settings-page.ts",
    frames: "src/frames.ts", offscreen: "src/offscreen.ts", debug: "src/debug-page.ts",
    // Page patches: one file each, so each can be left out on its own (src/patches/index.ts).
    ...Object.fromEntries(["blobs", "fonts", "cssom", "shadow", "webgl", "service-workers", "popups"].map((p) => [`patches/${p}`, `src/patches/${p}.ts`])),
  },
  absWorkingDir: new URL(".", import.meta.url).pathname, outdir: out, bundle: true, format: "iife", target: "chrome124", minify: !process.argv.includes("--watch"), legalComments: "none", logLevel: "info",
};
// Server recapture: the capture and page patches as scripts the renderer injects (apps/renderer/recapture.mjs).
// `node build.mjs --server [dir]` writes only these (the renderer's Docker image builds them this way).
const serverDir = process.argv.includes("--server") ? (process.argv[process.argv.indexOf("--server") + 1] ?? "").replace(/^--.*/, "") || new URL("../renderer/", import.meta.url).pathname : new URL("../renderer/", import.meta.url).pathname;
const serverOpts = { absWorkingDir: new URL(".", import.meta.url).pathname, entryPoints: { "capture-page": "src/server-capture.ts", "capture-patches": "src/server-patches.ts" }, outdir: serverDir, bundle: true, format: "iife", target: "chrome124", minify: true, legalComments: "none", logLevel: "info", entryNames: "[name]" };
if (process.argv.includes("--server")) {
  await build(serverOpts);
  process.exit(0);
}
if (process.argv.includes("--watch")) await (await context(opts)).watch();
else {
  await build(opts);
  await build(serverOpts);
  // The zip the studio offers for download (Load unpacked, until it's in the Chrome Web Store).
  const files = Object.fromEntries(readdirSync(out, { recursive: true }).map(String).filter((f) => !f.endsWith(".zip") && statSync(out + f).isFile()).map((f) => [`carmia-capture/${f}`, readFileSync(out + f)]));
  writeFileSync(new URL("./carmia-capture.zip", import.meta.url).pathname, zipSync(files, { level: 9 }));
  // The version the zip holds: the extension's update check reads it from /downloads/carmia-capture.json.
  const { version } = JSON.parse(readFileSync(out + "manifest.json", "utf8"));
  writeFileSync(new URL("./carmia-capture.json", import.meta.url).pathname, JSON.stringify({ version }) + "\n");
  console.log("carmia-capture.zip");
  // --store: the Chrome Web Store package (manifest.json at the zip's root, no debug-only source maps).
  if (process.argv.includes("--store")) {
    const store = Object.fromEntries(Object.entries(files).filter(([f]) => !f.endsWith(".map")).map(([f, b]) => [f.replace(/^carmia-capture\//, ""), b]));
    const name = `store/carmia-capture-${version}.zip`;
    writeFileSync(new URL(`./${name}`, import.meta.url).pathname, zipSync(store, { level: 9 }));
    console.log(name);
  }
}
