// Run every studio end-to-end script against a hosted server (the test environment), one after another, and
// print one summary. Scripts that are local-only say so and exit 0; scripts that need a fresh install are left out.
//
//   STUDIO_URL=https://test.carmia.io STUDIO_EMAIL=… STUDIO_PASSWORD=… node tests/run-hosted.mjs [--only a,b] [--out dir]
//
// Exit code: 0 when every script passed, 1 otherwise. Each script's full output is kept in <out>/<name>.log.
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeFileReviewFixtures } from "./make-file-review-fixtures.mjs";

const here = new URL(".", import.meta.url).pathname;
// Need a server with no accounts yet (they run their own fresh install): not for a shared test server.
const FRESH_INSTALL_ONLY = new Set(["first-run", "selfhost-smoke", "selfhost-upgrade"]);
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const only = flag("--only")?.split(",").map((s) => s.trim().replace(/\.e2e\.mjs$/, ""));
const out = flag("--out") ?? join(process.env.TMPDIR ?? "/tmp", `carmia-e2e-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`);
const TIMEOUT_MIN = Number(process.env.E2E_TIMEOUT_MIN ?? 15);

if (!process.env.STUDIO_URL || /localhost|127\.0\.0\.1/.test(process.env.STUDIO_URL)) console.warn("! STUDIO_URL is not a hosted server; running against", process.env.STUDIO_URL ?? "http://localhost:3100");
for (const k of ["STUDIO_EMAIL", "STUDIO_PASSWORD"]) if (!process.env[k]) console.warn(`! ${k} isn't set: scripts fall back to the local dev account`);

const scripts = readdirSync(here)
  .filter((f) => f.endsWith(".e2e.mjs"))
  .map((f) => f.replace(/\.e2e\.mjs$/, ""))
  .filter((n) => !FRESH_INSTALL_ONLY.has(n) && (!only || only.includes(n)))
  .sort();
mkdirSync(out, { recursive: true });

async function run(name) {
  const started = Date.now();
  const dir = join(out, name);
  mkdirSync(dir, { recursive: true });
  if (name === "file-review") await makeFileReviewFixtures(dir);
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(here, `${name}.e2e.mjs`), dir], { cwd: join(here, ".."), env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    const timer = setTimeout(() => {
      log += `\n[run-hosted] timed out after ${TIMEOUT_MIN} min\n`;
      child.kill("SIGKILL");
    }, TIMEOUT_MIN * 60_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      writeFileSync(join(out, `${name}.log`), log);
      const lines = log.split("\n");
      const passed = lines.filter((l) => l.startsWith("✓")).length;
      const failed = lines.filter((l) => l.startsWith("✗"));
      const skipped = lines.filter((l) => /^- .*skipped/.test(l)).length;
      const localOnly = /local only/i.test(log) && code === 0 && passed === 0;
      resolve({ name, code, passed, failed, skipped, localOnly, seconds: Math.round((Date.now() - started) / 1000) });
    });
  });
}

const results = [];
for (const name of scripts) {
  process.stdout.write(`${name} … `);
  const r = await run(name);
  results.push(r);
  console.log(r.localOnly ? "local only" : r.code === 0 ? `ok (${r.passed} checks${r.skipped ? `, ${r.skipped} skipped` : ""}, ${r.seconds}s)` : `FAILED (exit ${r.code}, ${r.failed.length} failed checks, ${r.seconds}s)`);
  for (const f of r.failed.slice(0, 5)) console.log(`    ${f}`);
}

const bad = results.filter((r) => r.code !== 0);
const checks = results.reduce((n, r) => n + r.passed, 0);
console.log(`\n${results.length - bad.length}/${results.length} scripts passed, ${checks} checks; logs in ${out}`);
if (bad.length) console.log(`Failed: ${bad.map((r) => r.name).join(", ")}`);
process.exit(bad.length ? 1 : 0);
