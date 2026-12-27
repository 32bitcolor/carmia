import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

/**
 * The player as a Carmia server sends it (deploy/nginx.conf): a policy with a one-time nonce, under which the whole
 * player works, code blocks run in the studio's sandboxed page, and script that got into the page doesn't run.
 */
const root = new URL("../../../", import.meta.url);
const conf = readFileSync(new URL("deploy/nginx.conf", root), "utf8");
const policy = /add_header Content-Security-Policy "([^"]+)" always;/.exec(conf)![1]!;
const frameMeta = /sub_filter '(<meta name="generator"[^']+)' '([^']+)';/.exec(conf)!;
const NONCE = "0123456789abcdef0123456789abcdef";

async function serve(page: Page, blocks: object[], { inject = "", withPolicy = true } = {}) {
  const stopped: string[] = [];
  await page.exposeFunction("__stopped", (what: string) => void stopped.push(what));
  await page.addInitScript(() => addEventListener("securitypolicyviolation", (e) => (window as unknown as { __stopped(s: string): void }).__stopped(`${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}`)));
  const course = JSON.parse(readFileSync(new URL("examples/golden/the-art-of-feedback.json", root), "utf8"));
  if (blocks.length) course.lessons = [{ id: "l1", title: "One", blocks }];
  await page.route((u) => u.pathname === "/__course.json", (r) => r.fulfill({ json: course }));
  await page.route((u) => u.pathname === "/code-frame.html", (r) =>
    r.fulfill({ contentType: "text/html", headers: { "content-security-policy": "sandbox allow-scripts allow-forms allow-popups allow-modals; frame-ancestors 'self'" }, body: readFileSync(new URL("apps/studio/public/code-frame.html", root), "utf8") }),
  );
  if (withPolicy) await page.route((u) => u.pathname === "/", async (route) => {
    const r = await route.fetch();
    const html = await r.text();
    expect(html).toContain(frameMeta[1]);
    await route.fulfill({ response: r, headers: { ...r.headers(), "content-security-policy": policy.replace("$request_id", NONCE) }, body: html.replaceAll("__CF_NONCE__", NONCE).replace(frameMeta[1]!, frameMeta[2]!).replace("</body>", `${inject}</body>`) });
  });
  return stopped;
}

test("a code block runs, kept apart from the page, and nothing the player does is stopped", async ({ page }) => {
  const stopped = await serve(page, [
    { id: "c", type: "code-block", content: { title: "Try it", html: `<p id="out">waiting</p>`, css: "p { color: rgb(1, 2, 3) }", js: `let reach; try { reach = parent.document.title } catch { reach = "apart" } document.getElementById("out").textContent = origin + " " + reach; parent.postMessage({ type: "resize", height: 333 }, "*");`, height: 200 } },
    { id: "m", type: "math", content: { latex: "a^2 + b^2 = c^2", caption: "" } },
  ]);
  await page.goto("/?src=/__course.json#/lesson/l1");
  await expect(page.locator(".cf-codeblock iframe")).toHaveAttribute("src", "/code-frame.html");
  const out = page.frameLocator(".cf-codeblock iframe").locator("#out");
  await expect(out).toHaveText("null apart");
  await expect(out).toHaveCSS("color", "rgb(1, 2, 3)");
  await expect(page.locator(".cf-codeblock iframe")).toHaveCSS("height", "333px");
  await expect(page.locator("math").first()).toBeAttached();
  expect(stopped).toEqual([]);
});

test("script that got into the page doesn't run", async ({ page }) => {
  const stopped = await serve(page, [], { inject: `<script>window.__ran = "inline"</script><script nonce="guess">window.__ran = "guess"</script><img src="/none.png" onerror="window.__ran = 'handler'">` });
  await page.goto("/?src=/__course.json");
  await expect(page.locator("h1").first()).toBeVisible();
  await expect.poll(() => stopped.length).toBeGreaterThanOrEqual(3);
  expect(await page.evaluate(() => (window as unknown as { __ran?: string }).__ran)).toBeUndefined();
});

test("without a policy (an exported course), a code block runs in a frame of its own", async ({ page }) => {
  await serve(page, [{ id: "c", type: "code-block", content: { title: "Try it", html: "<p id='out'>waiting</p>", css: "", js: `document.getElementById("out").textContent = "ran"`, height: 200 } }], { withPolicy: false });
  await page.goto("/?src=/__course.json#/lesson/l1");
  await expect(page.locator(".cf-codeblock iframe")).toHaveAttribute("srcdoc", /ran/);
  await expect(page.frameLocator(".cf-codeblock iframe").locator("#out")).toHaveText("ran");
});
