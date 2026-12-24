import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

/** `?src=` loads a course from this site only: one from elsewhere would pass for the site's own. */
const course = readFileSync(new URL("../../../golden/course.json", import.meta.url), "utf8");

for (const [what, src] of [["another site", "https://elsewhere.example/c.json"], ["another site, without its scheme", "//elsewhere.example/c.json"], ["the address itself", `data:application/json,${encodeURIComponent('{"title":"x"}')}`], ["a redirect to another site", "/_test/away.json"]] as const)
  test(`a course from ${what} doesn't open`, async ({ page }) => {
    let asked = 0;
    await page.route("https://elsewhere.example/**", (r) => (asked++, r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: course })));
    await page.route("**/_test/away.json", (r) => r.fulfill({ status: 302, headers: { location: "https://elsewhere.example/c.json" } }));
    const failed = page.waitForEvent("pageerror");
    await page.goto(`/?src=${encodeURIComponent(src)}`);
    await failed;
    await expect(page.locator("#root")).toBeEmpty();
    expect(asked).toBe(0);
  });
