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
const slugs = await page.locator('main a[href^="/help/"], div a.card[href^="/help/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
check(slugs.length >= 18, `index lists ${slugs.length} articles`);
await page.screenshot({ path: `${out}/help-index.png`, fullPage: true });

// Search.
await page.getByPlaceholder(/Search help/).fill("SCORM resume");
const first = page.locator("#help-results a").first();
await first.waitFor();
check(/lms-packages/.test(await first.getAttribute("href")), `search “SCORM resume” finds the LMS article first (${await first.getAttribute("href")})`);
await page.getByPlaceholder(/Search help/).fill("suspend");
await page.locator("#help-results a").first().waitFor();
check((await page.locator("#help-results").textContent()).includes("Members and roles"), "search “suspend” finds Members and roles");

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
