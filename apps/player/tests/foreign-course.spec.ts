import { readFileSync } from "node:fs";
import { createServer, request, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";

/** `?src=` loads a course from this site only: one from elsewhere would pass for the site's own. */
const course = readFileSync(new URL("./fixtures/rtl-course.json", import.meta.url), "utf8");

for (const [what, src] of [["another site", "https://elsewhere.example/c.json"], ["another site, without its scheme", "//elsewhere.example/c.json"], ["the address itself", `data:application/json,${encodeURIComponent('{"title":"x"}')}`]] as const)
  test(`a course from ${what} doesn't open`, async ({ page }) => {
    let asked = 0;
    await page.route("https://elsewhere.example/**", (r) => (asked++, r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: course })));
    const failed = page.waitForEvent("pageerror");
    await page.goto(`/?src=${encodeURIComponent(src)}`);
    await failed;
    await expect(page.locator("#root")).toBeEmpty();
    expect(asked).toBe(0);
  });

/** Real servers, because Safari's engine can't be handed a made-up redirect. */
test("a course from a redirect to another site doesn't open", async ({ page, baseURL }) => {
  const open: ReturnType<typeof createServer>[] = [];
  const serve = async (answer: RequestListener) => {
    const server = createServer(answer);
    open.push(server);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };
  try {
    let redirected = 0;
    let asked = 0;
    const elsewhere = await serve((_, res) => (asked++, res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" }).end(course)));
    // The player's own site, with one address that sends you elsewhere.
    const site = await serve((req, res) => {
      if (req.url === "/_test/away.json") return void (redirected++, res.writeHead(302, { location: `${elsewhere}/c.json` }).end());
      const { host: _, ...headers } = req.headers;
      req.pipe(request(new URL(req.url!, baseURL), { method: req.method, headers }, (from) => from.pipe(res.writeHead(from.statusCode!, from.headers))).on("error", () => res.destroy()));
    });
    const failed = page.waitForEvent("pageerror");
    await page.goto(`${site}/?src=${encodeURIComponent("/_test/away.json")}`);
    await failed;
    await expect(page.locator("#root")).toBeEmpty();
    expect(redirected).toBeGreaterThan(0);
    expect(asked).toBe(0);
  } finally {
    for (const server of open) (server.closeAllConnections(), server.close());
  }
});
