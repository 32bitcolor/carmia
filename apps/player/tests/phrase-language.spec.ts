import { expect, test, type Page } from "@playwright/test";
import { BLOCK_CATALOG, Course, type BlockType, type CourseInput } from "@carmia/schema";
import { starterBlock, starterQuestion } from "@carmia/schema";
import { applyText, extractText } from "@carmia/schema/translate";

// A phrase in another language (WCAG 3.1.2): the learner's page says which, with its direction, and nothing else gets through.
test("phrases carry their language and direction, and only that", async ({ page }) => {
  const body = '<p>He said <span lang="fr" onclick="window.x=1" style="position:absolute" class="a">bon <strong>appétit</strong></span>, then <span lang="ar">مرحبا</span>.</p><p><span>Plain</span> and <span lang="not a language!">odd</span>.</p>';
  const course = { id: "langs", title: "Languages", lessons: [{ id: "l1", title: "One", blocks: [{ id: "t", type: "text", content: { body } }] }] };
  await page.route((u) => u.pathname === "/_test/langs.json", (r) => r.fulfill({ json: course }));
  await page.goto("/?src=/_test/langs.json#/lesson/l1");
  const spans = page.locator('[data-cf-block="text"] .cf-prose span, [data-cf-block="text"] p span');
  await expect(page.getByText("bon appétit")).toBeVisible();
  expect(await spans.evaluateAll((els) => els.map((e) => e.outerHTML))).toEqual(['<span lang="fr" dir="ltr">bon <strong>appétit</strong></span>', '<span lang="ar" dir="rtl">مرحبا</span>']);
  await expect(page.getByText("Plain and odd.")).toBeVisible();
});

test("titles and headings say the course's phrases in their language, everywhere they show", async ({ page }) => {
  const course = {
    id: "phr", title: "Hygge at work", phrases: [{ id: "a", text: "Hygge", lang: "da" }, { id: "b", text: "مرحبا", lang: "ar" }],
    lessons: [
      { id: "l1", title: "What Hygge means", blocks: [
        { id: "h", type: "text", variant: "heading-paragraph", content: { heading: "Hygge, briefly", body: "<p>Hygge in body text is left alone.</p>" } },
        { id: "acc", type: "accordion", content: { items: [{ id: "1", title: "Say مرحبا", body: "<p>Hi.</p>" }, { id: "2", title: "Plain", body: "<p>Ok.</p>" }] } },
      ] },
      { id: "l2", title: "More", blocks: [] },
    ],
  };
  await page.route((u) => u.pathname === "/_test/phr.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/phr.json");
  const da = (sel: string) => page.locator(`${sel} span[lang="da"]`);
  await expect(da("h1.cf-cover__title")).toHaveText("Hygge");
  await expect(da(".cf-cover__lesson")).toHaveCount(1);
  await expect(page.locator("h1.cf-cover__title")).toHaveText("Hygge at work");
  // The tab's name is still plain words.
  expect(await page.title()).toContain("Hygge at work");
  await page.goto("/?src=/_test/phr.json#/lesson/l1");
  await expect(da("h1.cf-lesson-header__title")).toHaveText("Hygge");
  await expect(da(".cf-lesson-link__title")).toHaveCount(1);
  await expect(da('[data-cf-block="text"] :is(h2, h3)')).toHaveText("Hygge");
  await expect(da('[data-cf-block="text"] p')).toHaveCount(0);
  const row = page.getByRole("button", { name: "Say مرحبا" });
  await expect(row.locator('span[lang="ar"]')).toHaveAttribute("dir", "rtl");
  // A split title still takes the room of one.
  const plain = await page.getByRole("button", { name: "Plain", exact: true }).boundingBox();
  expect((await row.boundingBox())!.height).toBeCloseTo(plain!.height, -1);
});

/** Text on the page with the word in it that doesn't say it's in another language. */
const missed = (page: Page) =>
  page.evaluate(() => {
    const out = new Set<string>();
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const p = n.parentElement!;
      // Pictures of charts are hidden from screen readers (the data table says it), and code (and its file's name) is code.
      if (!n.nodeValue!.includes("Zorvl") || p.closest('[lang="eo"], script, style, svg[aria-hidden], code, pre, option, .cf-code__file')) continue;
      const block = p.closest("[data-cf-block]")?.getAttribute("data-cf-block") ?? "page";
      out.add(`${block}: <${p.tagName.toLowerCase()} class="${p.className}"> ${n.nodeValue!.trim().slice(0, 40)}`);
    }
    return [...out];
  });

test("no block shows a title or label without the language of its words", async ({ page }) => {
  test.setTimeout(90_000);
  const types = (Object.keys(BLOCK_CATALOG) as BlockType[]).filter((t) => t !== "continue");
  const kinds = ["single", "multiple", "fill-in", "matching", "ordering", "numeric", "categorize", "true-false"] as const;
  const questions = kinds.flatMap((kind) => {
    try {
      return [{ id: `q-${kind}`, type: "knowledge-check", content: starterQuestion(kind as never) }];
    } catch {
      return [];
    }
  });
  const blocks = [...types.map((type) => ({ ...starterBlock(type), id: `b-${type}` })), ...questions, { ...starterBlock("continue"), id: "b-continue" }];
  const parsed = Course.parse({ id: "every", title: "Every block", cover: { eyebrow: "Start" }, phrases: [{ id: "p", text: "Zorvl", lang: "eo" }], glossary: [{ id: "g", term: "Term", definition: "<p>D</p>" }], lessons: [{ id: "l1", title: "One", blocks }, { id: "l2", title: "Two", blocks: [] }] } as unknown as CourseInput);
  const plain = extractText(parsed, { labels: false }).filter((u) => u.kind === "plain" && u.text.trim());
  expect(plain.length).toBeGreaterThan(80);
  const course = applyText(parsed, Object.fromEntries(plain.map((u) => [u.id, `Zorvl ${u.text}`])));
  await page.route((u) => u.pathname === "/_test/every.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/every.json");
  await expect(page.locator("h1")).toContainText("Zorvl");
  const all = new Set(await missed(page));
  await page.goto("/?src=/_test/every.json#/lesson/l1");
  await page.locator('[data-cf-block="text"]').first().waitFor();
  for (let y = 0, h = 1; y < h; y += 600) {
    h = await page.evaluate((y) => (scrollTo(0, y), document.documentElement.scrollHeight), y);
    await page.waitForTimeout(40);
  }
  // Open what opens: accordions and transcripts, a scenario, tabs' other panels are there already.
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
  for (const b of await page.locator('[data-cf-block] button[aria-expanded="false"]').all()) await b.click({ timeout: 1000 }).catch(() => {});
  await page.waitForTimeout(500);
  expect(await page.locator('[lang="eo"]').count()).toBeGreaterThan(40);
  for (const x of await missed(page)) all.add(x);
  // The printed course, as the studio sends it.
  await page.goto("/?embed&print");
  await page.waitForLoadState("networkidle");
  await page.evaluate((course) => postMessage({ type: "cf:course", course }, location.origin), course as never);
  await page.locator(".cf-print__title").waitFor();
  await page.waitForTimeout(500);
  for (const x of await missed(page)) all.add(`print ${x}`);
  expect([...all]).toEqual([]);
});
