import { build, context } from "esbuild";
import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";
const out = new URL("./dist/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
cpSync(new URL("./static/", import.meta.url).pathname, out, { recursive: true });
const opts = {
  entryPoints: {
    background: "src/background.ts", content: "src/content.ts", popup: "src/popup.ts", bridge: "src/bridge.ts", "site-access": "src/site-access.ts",
    frames: "src/frames.ts", offscreen: "src/offscreen.ts", debug: "src/debug-page.ts",
    // Page patches: one file each, so each can be left out on its own (src/patches/index.ts).
    ...Object.fromEntries(["blobs", "fonts", "cssom", "shadow", "webgl", "service-workers", "popups"].map((p) => [`patches/${p}`, `src/patches/${p}.ts`])),
  },
  outdir: out, bundle: true, format: "iife", target: "chrome124", minify: !process.argv.includes("--watch"), legalComments: "none", logLevel: "info",
};
if (process.argv.includes("--watch")) await (await context(opts)).watch();
else {
  await build(opts);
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
