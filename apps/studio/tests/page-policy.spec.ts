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
  // Safari's engine reports requests that the next page cut short as errors.
  page.on("pageerror", (e) => /due to access control checks/.test(e.message) || broken.push(`${page.url()}: ${e.message}`));
  const nonces = new Set<string>();
  const visit = async (path: string, status = 200, fixed = false) => {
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
    // Proxies leave the page alone. Next.js sets this itself on the fixed not-found page, which has no address to rewrite.
    if (fixed) expect(await r.text(), path).not.toMatch(/[\w.]+@[\w-]+\.\w/);
    else expect(r.headers()["cache-control"], path).toMatch(/no-store.*no-transform/);
    // Every script the page came with may run.
    expect(await page.evaluate(() => [...document.scripts].filter((s) => (!s.type || /javascript|module/.test(s.type)) && !s.nonce && !s.src).length), path).toBe(0);
    await page.waitForLoadState("networkidle");
  };
  for (const p of ["/login", "/forgot", "/join", "/help", "/help/two-factor"]) await visit(p);
  await visit("/help/no-such-article", 404);
  await signIn(page);
  await visit("/no-such-page", 404, true);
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
    await new Promise((r) => setTimeout(r, 1000));
    return w.__ran;
  });
  expect(ran).toEqual([]);
  // Each of them was stopped by the policy, not just never tried.
  expect(stopped.length).toBeGreaterThanOrEqual(3);
});

test("a script written into the page's HTML doesn't run: inline, with a made-up nonce, or from an upload", async ({ page, browserName }) => {
  // The same page, with the kind of markup an injection would add.
  await page.route("**/login", async (route) => {
    const r = await route.fetch();
    await route.fulfill({ response: r, body: (await r.text()).replace("</body>", '<script src="/storyline/x/evil.js"></script><script>window.__ran = "inline"</script><script nonce="guess">window.__ran = "guess"</script></body>') });
  });
  let asked = false;
  await page.route("**/evil.js", (r) => ((asked = true), r.fulfill({ contentType: "text/javascript", body: 'window.__ran = "upload"' })));
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  expect(await page.evaluate(() => (window as unknown as { __ran?: string }).__ran)).toBeUndefined();
  // Safari's engine looks ahead and fetches it, but doesn't run it either.
  if (browserName !== "webkit") expect(asked).toBe(false);
  // …and the page itself still works.
  await page.fill("#email", "nobody@example.com");
  await expect(page.locator("#email")).toHaveValue("nobody@example.com");
});

test("an author's code block runs in the editor, kept apart from Carmia", async ({ page }) => {
  const stopped = await watch(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Code ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type("Code block");
  await page.getByRole("dialog", { name: "Insert block" }).getByRole("option", { name: /^Code block/ }).first().click();
  const settings = page.getByRole("complementary", { name: "Block settings" });
  if (!(await settings.isVisible())) await page.locator('.ed-block:has([data-cf-block="code-block"])').getByRole("button", { name: "Block settings" }).click();
  const write = async (tab: string, code: string) => {
    await settings.getByText(tab, { exact: true }).first().click();
    await settings.getByRole("textbox", { name: tab }).fill(code);
  };
  await write("HTML", `<p id="out">waiting</p><button onclick="document.getElementById('out').textContent += ' pressed'">Press</button>`);
  // It runs, finds its own page, and can't reach Carmia's.
  await write("JavaScript", `let reach; try { reach = parent.document.title } catch { reach = "apart" } let cookie; try { cookie = document.cookie } catch { cookie = "none" } document.getElementById("out").textContent = [document.compatMode, origin, reach, cookie].join(" "); parent.postMessage({ type: "resize", height: 333 }, "*");`);
  const frame = page.locator(".cf-codeblock iframe");
  const inside = page.frameLocator(".cf-codeblock iframe");
  await expect(inside.locator("#out")).toHaveText("CSS1Compat null apart none");
  await expect(frame).toHaveCSS("height", "333px"); // it still talks to the block
  await inside.getByRole("button", { name: "Press" }).dispatchEvent("click");
  await expect(inside.locator("#out")).toHaveText("CSS1Compat null apart none pressed");
  // A change to the code runs the new code.
  await write("JavaScript", `document.getElementById("out").textContent = "second";`);
  await expect(inside.locator("#out")).toHaveText("second");
  expect(stopped).toEqual([]);
  // Opened by itself, the page that runs it is just as far from Carmia.
  const r = (await page.goto("/code-frame.html"))!;
  expect(r.headers()["content-security-policy"]).toMatch(/^sandbox allow-scripts allow-forms allow-popups allow-modals;/);
  expect(await page.evaluate(() => origin)).toBe("null");
});
