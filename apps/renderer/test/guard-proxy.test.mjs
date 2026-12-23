// The guard proxy on its own (no route filter): Chromium reaches public sites, and nothing private, however
// it is addressed (loopback, LAN IP, a hostname that resolves privately). Usage: node test/guard-proxy.test.mjs
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import { guardedContextOptions, vettedAddress } from "../guard-proxy.mjs";

let failed = 0;
const check = (ok, what) => (console.log(ok ? "✓" : "✗", what), ok || failed++);

// A local server that must stay unreachable.
const secret = createServer((_, res) => res.end("SECRET")).listen(0, "127.0.0.1");
await new Promise((r) => secret.once("listening", r));
const port = /** @type {import("node:net").AddressInfo} */ (secret.address()).port;

const b = await chromium.launch({ args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp"] });
const ctx = await b.newContext(await guardedContextOptions());
const reach = async (url) => {
  const p = await ctx.newPage();
  try {
    const r = await p.goto(url, { timeout: 20_000 });
    return { status: r?.status(), title: await p.title(), text: await p.textContent("body").catch(() => "") };
  } catch (e) {
    return { error: e.message.split("\n")[0] };
  } finally {
    await p.close();
  }
};

let r = await reach("https://example.com/");
check(r.status === 200 && /Example Domain/.test(r.title), "a public https site loads through the proxy");
r = await reach("http://example.com/");
check(r.status === 200 && /Example Domain/.test(r.title), "a public http site loads through the proxy");
for (const url of [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`, `http://127.0.0.1.nip.io:${port}/`, "http://10.0.1.65:8006/", "https://10.0.1.65:8006/", "https://10.0.1.65.nip.io:8006/", "http://169.254.169.254/latest/meta-data/"]) {
  r = await reach(url);
  check(!/SECRET/.test(r.text ?? "") && (r.error || r.status === 403), `refused: ${url} (${r.error ?? r.status})`);
}
// Script on a public page can't reach private addresses either.
const page = await ctx.newPage();
await page.goto("https://example.com/");
const fromPage = await page.evaluate(async (p) => {
  try {
    return await (await fetch(`http://127.0.0.1:${p}/`, { mode: "no-cors" })).text();
  } catch (e) {
    return "blocked";
  }
}, port);
check(fromPage !== "SECRET", `page script fetch to loopback refused (${fromPage || "opaque"})`);

for (const h of ["10.0.1.65.nip.io", "localhost", "127.0.0.1", "[::1]"]) {
  check(await vettedAddress(h).then(() => false, () => true), `vettedAddress refuses ${h}`);
}
check((await vettedAddress("example.com")).address.length > 0, "vettedAddress resolves a public host");

await b.close();
secret.close();
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
