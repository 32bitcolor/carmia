import { expect, test, type Page } from "@playwright/test";

/** Only the scripts a page was sent with run: markup that got into a page can't, and nothing the studio does itself is stopped. */
async function watch(page: Page) {
  const stopped: string[] = [];
  await page.exposeFunction("__stopped", (what: string) => void stopped.push(what));
  await page.addInitScript(() => addEventListener("securitypolicyviolation", (e) => (window as unknown as { __stopped(s: string): void }).__stopped(`${location.pathname}: ${e.effectiveDirective} ${e.blockedURI} ${e.sourceFile}`)));
  return stopped;
}
async function signIn(page: Page) {
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("every page has a policy of its own, and works under it", async ({ page }) => {
  test.setTimeout(180_000);
  const stopped = await watch(page);
  const broken: string[] = [];
  page.on("pageerror", (e) => broken.push(`${page.url()}: ${e.message}`));
  const nonces = new Set<string>();
  const visit = async (path: string, status = 200) => {
    const r = (await page.goto(path))!;
    expect(r.status(), path).toBe(status);
    const policy = r.headers()["content-security-policy"] ?? "";
    expect(policy, path).toContain("frame-ancestors 'self'");
    expect(policy, path).toContain("object-src 'none'");
    expect(policy, path).not.toMatch(/script-src[^;]*unsafe/);
    const nonce = /script-src[^;]*'nonce-([^']{20,})'/.exec(policy)?.[1];
    expect(nonce, path).toBeTruthy();
    expect(nonces.has(nonce!), `${path} has a nonce of its own`).toBe(false);
    nonces.add(nonce!);
    expect(r.headers()["cache-control"], path).toMatch(/no-store.*no-transform/); // proxies leave the page alone
    // Every script the page came with may run.
    expect(await page.evaluate(() => [...document.scripts].filter((s) => (!s.type || /javascript|module/.test(s.type)) && !s.nonce && !s.src).length), path).toBe(0);
    await page.waitForLoadState("networkidle");
  };
  for (const p of ["/login", "/forgot", "/join", "/help", "/help/two-factor"]) await visit(p);
  await visit("/help/no-such-article", 404);
  await signIn(page);
  await visit("/no-such-page", 404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to your courses" }).click();
  await page.waitForURL("/");
  for (const p of ["/", "/images", "/captures", "/captures/report", "/banks", "/brand", "/brand/fonts", "/brand/glossaries", "/review", "/analytics", "/notifications", "/settings/account", "/settings/connections"]) await visit(p);
  const course = await page.goto("/").then(() => page.locator('a[href^="/courses/"]').first().getAttribute("href"));
  await visit(course!);
  await page.waitForSelector(".ed-block, .ed-inserter");
  expect(stopped).toEqual([]);
  expect(broken).toEqual([]);
});

test("script that got into a page doesn't run", async ({ page }) => {
  const stopped = await watch(page);
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  const ran = await page.evaluate(async () => {
    const w = window as unknown as { __ran: string[] };
    w.__ran = [];
    const div = document.createElement("div");
    div.innerHTML = `<img src="/none.png" onerror="__ran.push('handler')"><a id="js" href="javascript:void(__ran.push('address'))">x</a><iframe srcdoc="<script>parent.__ran.push('frame')</` + `script>"></iframe><object data="data:text/html,<script>1</` + `script>"></object>`;
    document.body.append(div);
    document.getElementById("js")!.click();
    // As a parser would meet them: a script with no nonce, or a made-up one, of our own or from an upload.
    for (const [text, nonce] of [["__ran.push('inline')", ""], ["__ran.push('guess')", "guess"]] as const) {
      const s = document.createElement("script");
      s.setAttribute("nonce", nonce);
      s.text = text;
      document.body.append(s);
    }
    await new Promise((r) => setTimeout(r, 1000));
    return w.__ran;
  });
  expect(ran).toEqual([]);
  expect(stopped.length).toBeGreaterThanOrEqual(4);
});

test("a script written into the page by a parser can't load from an upload", async ({ page }) => {
  // The same page, with the kind of markup an injection would add.
  await page.route("**/login", async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, body: (await r.text()).replace("</body>", '<script src="/storyline/x/evil.js"></script><script>window.__ran = "inline"</script></body>') });
  });
  let asked = false;
  await page.route("**/evil.js", (r) => ((asked = true), r.fulfill({ contentType: "text/javascript", body: 'window.__ran = "upload"' })));
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { __ran?: string }).__ran)).toBeUndefined();
  expect(asked).toBe(false);
  // …and the page itself still works.
  await page.fill("#email", "nobody@example.com");
  await expect(page.locator("#email")).toHaveValue("nobody@example.com");
});
