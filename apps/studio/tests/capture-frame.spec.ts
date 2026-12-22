import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { cspFor } from "../../../packages/capture/src/render.ts";
import { EVENTS_SANDBOX, scriptFreeFramesAreSilent, STRICT_SANDBOX } from "../../../packages/capture/src/sandbox.ts";

// The frame captures are shown in. The capture's own code must never run, in any browser and with either sandbox,
// even if the server hadn't stripped it; and the page around it has to get the clicks, keys and scrolling.
const ran = (n: string) => `top.postMessage('ran:${n}','*');`;
const HOSTILE = `<body style="margin:0;height:3000px" onload="${ran("onload")}" onclick="${ran("onclick")}">
<p id="t" contenteditable style="height:40px;margin:0" onfocus="${ran("onfocus")}">text</p>
<a id="js" href="javascript:${ran("js-link")}" style="display:block;height:40px">js link</a>
<a id="away" href="/elsewhere" style="display:block;height:40px">link</a>
<div id="s" style="height:100px;overflow:auto"><div style="height:900px">long</div></div>
<script>${ran("script")}</script><script src="/evil.js"></script><script type="module">${ran("module")}</script>
<img src="/missing.png" onerror="${ran("onerror")}"><svg onload="${ran("svg")}"><script>${ran("svg-script")}</script></svg>
<iframe srcdoc="<script>${ran("srcdoc")}</script>"></iframe>
<iframe src="data:text/html,<script>${ran("data-frame")}</script>"></iframe>
<iframe src="javascript:${ran("js-frame")}"></iframe>
<object data="/evil.html"></object><embed src="/evil.html">`;

let server: Server, base: string;
test.beforeAll(async () => {
  server = createServer((q, r) => {
    const url = q.url ?? "/";
    r.setHeader("content-type", url.endsWith(".js") ? "text/javascript" : "text/html");
    const meta = `<meta http-equiv="Content-Security-Policy" content="${cspFor("'self'")}">`;
    if (url === "/header") return void (r.setHeader("content-security-policy", cspFor("'self'")), r.end(`<!doctype html><head></head>${HOSTILE}`));
    if (url === "/meta") return void r.end(`<!doctype html><head>${meta}</head>${HOSTILE}`);
    if (url === "/unprotected") return void r.end(`<!doctype html><head></head>${HOSTILE}`);
    if (url === "/evil.js") return void r.end(ran("external"));
    if (url === "/evil.html") return void r.end(`<script>${ran("object")}</script>`);
    r.end("<body style='margin:0'>");
  }).listen(0);
  await new Promise((done) => server.once("listening", done));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => server.close());

const silent = (page: import("@playwright/test").Page, sandbox: string) => page.evaluate(`(${scriptFreeFramesAreSilent})(${JSON.stringify(sandbox)})`);

async function show(page: import("@playwright/test").Page, path: string, sandbox: string) {
  await page.goto(base);
  await page.evaluate(
    ([src, sandbox]) =>
      new Promise<void>((done) => {
        const w = window as unknown as { ran: string[]; seen: Record<string, number>; left: boolean };
        [w.ran, w.seen, w.left] = [[], {}, false];
        addEventListener("message", (e) => String(e.data).startsWith("ran:") && w.ran.push(e.data));
        const f = document.createElement("iframe");
        f.setAttribute("sandbox", sandbox!);
        f.style.cssText = "border:0;width:600px;height:500px";
        f.src = src!;
        f.onload = () => {
          for (const t of ["click", "mousedown", "mousemove", "keydown", "input", "scroll"])
            f.contentDocument!.addEventListener(t, (e) => ((w.seen[t] = (w.seen[t] ?? 0) + 1), t === "click" && e.preventDefault()), true);
          f.onload = () => (w.left = true);
          done();
        };
        document.body.append(f);
      }),
    [path, sandbox],
  );
  await page.mouse.move(60, 10);
  await page.mouse.click(80, 20);
  await page.keyboard.type("hi");
  await page.mouse.click(20, 60);
  await page.mouse.click(20, 100);
  await page.mouse.move(60, 170);
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(500);
  return page.evaluate(() => { const w = window as unknown as { ran: string[]; seen: Record<string, number>; left: boolean }; return { ran: w.ran, seen: Object.keys(w.seen).sort(), left: w.left }; });
}

for (const sandbox of [STRICT_SANDBOX, EVENTS_SANDBOX])
  for (const path of ["/header", "/meta"])
    test(`nothing in a capture runs (${sandbox}, policy in the ${path.slice(1)})`, async ({ page }) => {
      expect((await show(page, path, sandbox)).ran).toEqual([]);
    });

test("the attack does run without the policy (so the tests above mean something)", async ({ page }) => {
  const { ran } = await show(page, "/unprotected", EVENTS_SANDBOX);
  expect(ran).toEqual(expect.arrayContaining(["ran:script", "ran:onload", "ran:onerror", "ran:onclick", "ran:srcdoc"]));
});

test("with the sandbox chosen for this browser, the page around it gets every event and links stay put", async ({ page, browserName }) => {
  await page.goto(base);
  const isSilent = await silent(page, STRICT_SANDBOX);
  if (browserName !== "webkit") expect(isSilent).toBe(false); // both locks wherever they work
  expect(await silent(page, EVENTS_SANDBOX)).toBe(false);
  const got = await show(page, "/header", isSilent ? EVENTS_SANDBOX : STRICT_SANDBOX);
  expect(got).toEqual({ ran: [], seen: ["click", "input", "keydown", "mousedown", "mousemove", "scroll"], left: false });
});
