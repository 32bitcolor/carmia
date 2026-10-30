// Fails if the player's initial JS (entry chunk) exceeds the performance budget (plan §2.10).
import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGET_KB = 150;
const dir = new URL("../dist/assets/", import.meta.url);
const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const entries = readdirSync(dir).filter((f) => f.endsWith(".js") && html.includes(f));
const kb = entries.reduce((n, f) => n + gzipSync(readFileSync(new URL(f, dir))).length, 0) / 1024;
console.log(`player initial JS: ${kb.toFixed(1)} KB gzipped (budget ${BUDGET_KB} KB) [${entries.join(", ")}]`);
if (kb > BUDGET_KB) {
  console.error("Over budget.");
  process.exit(1);
}
