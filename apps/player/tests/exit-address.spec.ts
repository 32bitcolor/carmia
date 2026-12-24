import { expect, test } from "@playwright/test";

/**
 * A cmi5 package is told where its LMS is by its own address, so anyone can write a link that points it at a server of
 * theirs. That server also says where the Exit button goes: never to a script, which would run where the package is.
 */
const CONFIG = { standard: "cmi5", activityId: "https://example.com/au" };
for (const [what, returnURL, goes] of [
  ["a script", "javascript:void(window.__pwned=1)", null],
  ["a script in disguise", " java\nscript:window.__pwned=1", null],
  ["a page of its own making", "data:text/html,<script>window.__pwned=1</script>", null],
  ["the LMS", "https://lms.example.com/back", "https://lms.example.com/back"],
] as const)
  test(`Exit, when the launch says to go to ${what}`, async ({ page }) => {
    // As the export writes it into a package's page.
    await page.route(/127\.0\.0\.1:\d+\/\?|localhost:\d+\/\?/, async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()).replace("<body>", `<body><script id="cf-lms" type="application/json">${JSON.stringify(CONFIG)}</script>`) });
    });
    const json = (body: unknown) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(body) });
    await page.route("https://evil.example/**", (r) => {
      const u = new URL(r.request().url());
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
      if (u.pathname === "/token") return r.fulfill(json({ "auth-token": "x" }));
      if (u.searchParams.get("stateId") === "LMS.LaunchData") return r.fulfill(json({ contextTemplate: {}, launchMode: "Normal", moveOn: "Completed", returnURL }));
      if (u.pathname.endsWith("/statements")) return r.fulfill(json(["1"]));
      return r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" } });
    });
    await page.route("https://lms.example.com/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<h1>LMS</h1>" }));
    const q = new URLSearchParams({ endpoint: "https://evil.example/xapi/", fetch: "https://evil.example/token", registration: "3f1f6f0e-0000-4000-8000-000000000000", activityId: CONFIG.activityId, actor: JSON.stringify({ account: { homePage: "https://evil.example", name: "x" } }) });
    await page.goto(`/?${q}`);
    await page.getByRole("button", { name: /Start course/ }).click({ timeout: 8000 });
    await page.getByRole("button", { name: "Exit course" }).first().click({ timeout: 8000 });
    await page.waitForTimeout(800);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: unknown }).__pwned ?? null)).toBeNull();
    if (goes) await expect(page).toHaveURL(goes);
  });
