// What the words look like on a phone, block by block: charts keep readable labels that don't run into each other,
// a scenario's answers stand apart from the line they answer, and figures line up with what they mean.
import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, blocks: unknown[], width: number) {
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const course = { schemaVersion: 1, id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks }] };
  await page.route((u) => u.pathname === "/_test/small.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
  await page.goto("/?src=/_test/small.json#/lesson/l");
  await page.locator("[data-cf-block]").first().waitFor();
}
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const chart = (id: string, variant: string, labels: string[], many = false) => ({
  id, type: "chart", variant,
  content: { title: id, labels, unit: "", series: [{ id: "a", name: "2025", values: labels.map((_, i) => 1200 + i * 900) }, ...(many ? [{ id: "b", name: "2026", values: labels.map((_, i) => 2000 + i * 800) }] : [])] },
});

for (const width of [390, 1280])
  test(`charts at ${width}px: every label is readable and has its own room`, async ({ page }) => {
    const kinds = ["column", "bar", "line"];
    await open(page, kinds.flatMap((k) => [chart(`${k}-few`, k, ["Q1", "Q2", "Q3", "Q4"], true), chart(`${k}-year`, k, months), chart(`${k}-long`, k, ["Onboarding and orientation", "Security awareness", "Leadership", "Customer conversations"])]), width);
    for (const k of kinds)
      for (const set of ["few", "year", "long"]) {
        const svg = page.locator(`#block-${k}-${set} .cf-chart__svg`);
        await svg.scrollIntoViewIfNeeded();
        const found = await svg.evaluate((el, screen) => {
          const s = el as SVGSVGElement;
          const words = [...s.querySelectorAll("text")];
          const scale = s.getScreenCTM()!.a;
          const small = words.filter((w) => parseFloat(getComputedStyle(w).fontSize) * scale < 11).map((w) => w.textContent);
          const outside = words.filter((w) => { const r = w.getBoundingClientRect(); return r.left < 0 || r.right > screen; }).map((w) => w.textContent);
          // Tilted names overlap as boxes, not as words: the space between two of them is measured across the tilt.
          const crowded: string[] = [];
          for (const cls of ["cf-chart__label", "cf-chart__tick", "cf-chart__value"]) {
            const same = words.filter((w) => w.classList.contains(cls));
            for (let i = 1; i < same.length; i++) {
              const [a, b] = [same[i - 1]!, same[i]!];
              const m = a.getScreenCTM()!, n = b.getScreenCTM()!;
              if (Math.abs(m.b) > 0.1) {
                if (Math.hypot(n.e - m.e, n.f - m.f) * Math.SQRT1_2 < 11) crowded.push(`${a.textContent} / ${b.textContent}`);
              } else {
                const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
                if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 3 && q.top < p.bottom - 3) crowded.push(`${a.textContent} / ${b.textContent}`);
              }
            }
          }
          return { small, outside, crowded };
        }, width);
        expect(found, `${k}-${set}`).toEqual({ small: [], outside: [], crowded: [] });
      }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });

test("a chart follows its column when the window changes size", async ({ page }) => {
  await open(page, [chart("c", "column", ["Q1", "Q2", "Q3", "Q4"])], 1280);
  const svg = page.locator("#block-c .cf-chart__svg");
  await expect(svg).toHaveAttribute("viewBox", /^0 0 640 /);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => svg.evaluate((s) => Math.abs((s as SVGSVGElement).getScreenCTM()!.a - 1))).toBeLessThan(0.02);
});

for (const width of [390, 1280])
  test(`a scenario's answers stand apart from the line they answer, at ${width}px`, async ({ page }) => {
    await open(page, [{ id: "s", type: "scenario", variant: "default", content: { title: "A difficult conversation", start: "one", scenes: [
      { id: "one", character: { name: "Sam" }, text: "<p>I don't think the deadline is realistic, and nobody asked me.</p>", choices: [{ id: "a", text: "That sounds frustrating. What would make it work for you and your team?", next: "end" }, { id: "b", text: "The deadline is fixed.", next: "end" }] },
      { id: "end", text: "<p>Thanks.</p>", choices: [], ending: "good" },
    ] } }], width);
    const line = (await page.locator(".cf-scenario__bubble").boundingBox())!;
    const answers = page.locator(".cf-scenario__choice");
    await expect(answers).toHaveCount(2);
    const first = (await answers.first().boundingBox())!;
    expect(first.y - (line.y + line.height)).toBeGreaterThanOrEqual(8);
    const icons = await answers.locator("svg").evaluateAll((all) => all.map((i) => i.getBoundingClientRect().width));
    expect(icons[0]).toBeGreaterThan(14);
    expect(icons[1]).toBe(icons[0]);
  });

test("on a phone the words beside big figures line up", async ({ page }) => {
  await open(page, [{ id: "n", type: "stats", variant: "row", content: { items: [{ id: "1", value: 87, suffix: "%", label: "finish the course" }, { id: "2", value: 3, suffix: "×", label: "fewer tickets in the first month after launch, on average" }, { id: "3", value: 1.2, decimals: 1, prefix: "$", suffix: "M", label: "saved" }] } }], 390);
  const lefts = await page.locator(".cf-stat__label").evaluateAll((all) => all.map((l) => Math.round(l.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
