import { expect, test } from "@playwright/test";

// The player embedded cross-origin in a short frame (an LTI launch in Moodle, a share link on another site).
// Browsers ignore IntersectionObserver rootMargin there, so Reveal's "already scrolled past counts as seen" must
// still hold: after a jump to the end of the lesson, nothing above the viewport may stay hidden.
test("cross-origin short frame: a jump to the end leaves nothing above hidden", async ({ page }) => {
  // Two made-up origins, both served through Playwright: the host page, and the player proxied to the dev server.
  await page.route("http://host.localhost/**", (r) =>
    r.fulfill({ contentType: "text/html", body: `<!doctype html><body style="margin:0"><iframe src="http://player.localhost/#/lesson/l1" style="width:1000px;height:470px;border:0"></iframe></body>` }),
  );
  await page.route("http://player.localhost/**", async (r) => {
    const u = new URL(r.request().url());
    r.fulfill({ response: await r.fetch({ url: "http://localhost:5181" + u.pathname + u.search }) });
  });
  await page.goto("http://host.localhost/");
  const frame = page.frameLocator("iframe");
  await frame.locator(".cf-lesson-header__title").waitFor();
  await page.waitForTimeout(800);
  const f = page.frames().find((x) => x.url().startsWith("http://player.localhost"))!;
  await f.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(1500);
  const hidden = await f.evaluate(() =>
    [...document.querySelectorAll("main *")].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.bottom < 0 && Number(getComputedStyle(el).opacity) < 0.5;
    }).length,
  );
  expect(hidden).toBe(0);
});
