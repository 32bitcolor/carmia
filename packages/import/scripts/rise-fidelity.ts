/**
 * Rise import fidelity check on a real export (a release gate):
 *
 *   node scripts/rise-fidelity.ts <rise-export.zip | rise-data.json> [--md out.md] [--json out.json]
 *
 * Exits 1 when anything is lost. See src/fidelity.ts for what counts.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { strFromU8 } from "fflate";
import { fidelity, fidelityMarkdown, isLossy } from "../src/fidelity.ts";
import { extractRiseData, type RiseData } from "../src/rise.ts";
import { unpackZip } from "../src/zip.ts";

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith("--"));
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
if (!input) {
  console.error("usage: node scripts/rise-fidelity.ts <rise-export.zip | rise-data.json> [--md out.md] [--json out.json]");
  process.exit(2);
}

function loadRise(path: string): RiseData {
  const bytes = new Uint8Array(readFileSync(path));
  if (path.endsWith(".json")) return JSON.parse(strFromU8(bytes)) as RiseData;
  const { files } = unpackZip(bytes);
  for (const name of Object.keys(files).sort((a, b) => a.split("/").length - b.split("/").length)) {
    if (!/(^|\/)(index\.html|runtime-data\.js)$/.test(name)) continue;
    const src = strFromU8(files[name]!);
    if (!/__jsonp\(\s*"runtime-data\.js"|deserialize\(\s*"|courseData\s*=\s*"/.test(src)) continue;
    return extractRiseData(src);
  }
  throw new Error("No Rise course found in the zip.");
}

const data = loadRise(input);
const rows = fidelity(data);
const md = fidelityMarkdown(data.course.title, rows);
const mdOut = opt("--md");
const jsonOut = opt("--json");
if (mdOut) writeFileSync(mdOut, md);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ course: data.course.title, rows }, null, 2));
console.log(mdOut ? md.split("\n").slice(0, 4).join("\n") : md);
process.exit(rows.some(isLossy) ? 1 : 0);
