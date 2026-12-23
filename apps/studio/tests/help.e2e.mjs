// The help center: every article renders, passes axe, and has working images and
// links; search finds things; it works signed out too. Usage: node tests/help.e2e.mjs [outDir]
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1440, height: 950 } })).newPage();

// Signed out: the help center is public (sign-in trouble is a help topic).
await page.goto(base + "/help");
check(page.url() === base + "/help" && (await page.getByRole("heading", { name: "How can we help?" }).count()) === 1, "help center opens without signing in");
const axe = async (what) => {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  check(r.violations.length === 0, `axe: ${what}${r.violations.length ? ` → ${r.violations.map((v) => `${v.id} (${v.nodes[0]?.target})`).join("; ")}` : ""}`);
};
await axe("home");
await page.screenshot({ path: `${out}/help-index.png`, fullPage: true });

// Every article is in exactly one topic.
const topics = await page.locator('h3 a[href^="/help/topics/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
check(topics.length === 11, `${topics.length} topics on the home page`);
const slugs = [];
for (const t of topics) {
  await page.goto(base + t);
  slugs.push(...(await page.locator('main article a, main ul.divide-y a[href^="/help/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")))));
}
await axe("a topic");
check(new Set(slugs).size === slugs.length, "no article is in two topics");
const all = await (await page.request.get(base + "/help/search-index")).json();
check(all.length === slugs.length, `topics list ${slugs.length} of ${all.length} articles`);
check(all.every((a) => /[.!?]$/.test(a.summary)), "no description is cut short");
check((await page.request.get(base + "/help/topics/nope")).status() === 404, "an unknown topic is a 404");

// Search: from the keyboard, start to finish.
await page.goto(base + "/help");
await page.waitForLoadState("networkidle");
await page.keyboard.press("/");
await page.keyboard.type("SCORM resume");
const first = page.locator("#help-results a").first();
await first.waitFor();
check(/lms-packages/.test(await first.getAttribute("href")), `search “SCORM resume” finds the LMS article first (${await first.getAttribute("href")})`);
await axe("search results");
await page.keyboard.press("ArrowDown");
await page.keyboard.press("ArrowDown");
check(await page.locator("#help-results a").nth(1).evaluate((e) => e === document.activeElement), "arrow keys walk the results");
await page.keyboard.press("Escape");
check((await page.locator("#help-results").count()) === 0 && (await page.getByLabel("Search help").evaluate((e) => e === document.activeElement)), "Escape closes the results and returns to the box");
await page.getByLabel("Search help").fill("suspend");
await page.locator("#help-results a").first().waitFor();
check((await page.locator("#help-results").textContent()).includes("Members and roles"), "search “suspend” finds Members and roles");
for (const [say, want] of [["alt text", /accessibility|media/], ["brand kit", /brand/], ["rise import", /import|rise/], ["reset password", /admin-members|troubleshooting|account/], ["captions", /media|accessibility|video/]]) {
  await page.getByLabel("Search help").fill(say);
  const got = await page.locator("#help-results a").first().getAttribute("href");
  check(want.test(got), `search “${say}” finds ${got} first`);
}
check(!/\.png/.test(await page.locator("#help-results").textContent()), "results show words, not file names");
await page.getByLabel("Search help").fill("zzqx");
await page.getByText("No articles match").waitFor();
await page.getByLabel("Search help").fill("SCORM resume");
await first.waitFor();
await page.keyboard.press("Enter");
await page.waitForURL(/\/help\/lms-packages/);
check(true, "Enter opens the first result");

// The menu: only this topic is open, and opening another closes it.
const open = page.locator('nav[aria-label="Help topics"]:visible details[open]');
check((await open.count()) === 1 && (await open.textContent()).includes("Moodle"), "the menu shows this topic's articles only");
await page.locator('nav[aria-label="Help topics"]:visible summary', { hasText: "Translation" }).click();
check((await open.count()) === 1 && (await open.textContent()).includes("Translation glossaries"), "opening a topic closes the last one");

// On a phone the menu folds away, and nothing runs off the side.
await page.setViewportSize({ width: 360, height: 740 });
for (const p of ["/help", "/help/topics/translation", "/help/lms-packages", "/help/course-format"]) {
  await page.goto(base + p);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${p} fits a phone`);
  await axe(`${p} on a phone`);
}
await page.getByText("Browse help").click();
check(await page.locator('nav[aria-label="Help topics"]:visible').isVisible(), "the menu opens on a phone");
await page.setViewportSize({ width: 1440, height: 950 });

// Every article: axe, images load, internal links resolve.
const seenLinks = new Set();
let images = 0;
for (const href of slugs) {
  await page.goto(base + href);
  await page.locator(".help-prose").waitFor();
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  check(r.violations.length === 0, `axe: ${href}${r.violations.length ? ` → ${r.violations.map((v) => `${v.id} (${v.nodes[0]?.target})`).join("; ")}` : ""}`);
  const broken = await page.locator(".help-prose img").evaluateAll((imgs) => imgs.filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute("src")));
  images += await page.locator(".help-prose img").count();
  if (broken.length) {
    // Lazy images below the fold: scroll them in and re-check.
    for (const img of await page.locator(".help-prose img").all()) await img.scrollIntoViewIfNeeded();
    // Wait until they've finished loading (a broken image completes too, with no width), not a fixed time.
    await page.waitForFunction(() => [...document.querySelectorAll(".help-prose img")].every((i) => i.complete), null, { timeout: 10_000 }).catch(() => {});
  }
  const still = await page.locator(".help-prose img").evaluateAll((imgs) => imgs.filter((i) => i.naturalWidth === 0).map((i) => i.getAttribute("src")));
  check(still.length === 0, `${href}: images load${still.length ? ` (broken: ${still.join(", ")})` : ""}`);
  for (const l of await page.locator('.help-prose a[href^="/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")))) seenLinks.add(l);
  if (href === "/help/lms-packages") await page.screenshot({ path: `${out}/help-article.png`, fullPage: false });
}
check(images >= 15, `${images} screenshots across the articles`);
for (const l of seenLinks) {
  const [path, hash] = l.split("#");
  if (!path.startsWith("/help")) continue; // links into the app need a session
  const res = await page.request.get(base + path);
  let ok = res.status() === 200;
  if (ok && hash) ok = (await res.text()).includes(`id="${hash}"`);
  check(ok, `link ${l} resolves${hash ? " (and its section exists)" : ""}`);
}

// The generated block reference covers every block.
await page.goto(base + "/help/blocks");
for (const label of ["Hero", "Cards", "Before / after", "Scenario", "Knowledge check", "Code block"]) check((await page.locator(".help-prose").textContent()).includes(`${label}.`), `block reference includes ${label}`);
await b.close();
