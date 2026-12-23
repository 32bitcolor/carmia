import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Rise's smaller per-block settings: what each does for learners, and that colors people pick stay readable.
const image = { src: "/golden/cafe.jpg", alt: "A cafe", width: 1200, height: 800 };
const small = { src: "/golden/cafe.jpg", alt: "Small", width: 120, height: 80 };
async function open(page: Page, blocks: object[], extra: object[] = []) {
  const course = { id: "bd", title: "Details", lessons: [{ id: "l1", title: "One", blocks }, { id: "l2", title: "Two", blocks: [{ id: "z", type: "text", content: { body: "<p>Second lesson</p>" } }] }, ...extra] };
  await page.route((u) => u.pathname === "/_test/bd.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?src=/_test/bd.json#/lesson/l1");
  await page.locator(".cf-lesson-header__title").waitFor();
}
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((e, p) => getComputedStyle(e).getPropertyValue(p), prop);
const contrast = async (page: Page) => (await settled(() => new AxeBuilder({ page }).withRules(["color-contrast"]).analyze())).violations.flatMap((v) => v.nodes.map((n) => `${n.target} ${n.any[0]?.message}`));

test("numbered dividers count through the lesson, and can start again", async ({ page }) => {
  const d = (id: string, content = {}) => ({ id, type: "divider", variant: "numbered", content });
  await open(page, [d("a"), d("b"), { id: "line", type: "divider", content: {} }, d("c", { number: 10 }), d("d")]);
  await expect(page.locator(".cf-divider__numbered span")).toHaveText(["1", "2", "10", "11"]);
});

test("pictures in columns, and where an item's picture sits", async ({ page }) => {
  const it = (id: string, imageAlign?: string) => ({ id, title: id, body: "<p>Words</p>", media: small, ...(imageAlign && { imageAlign }) });
  await open(page, [
    { id: "c", type: "text", variant: "columns", content: { columns: ["<p>One</p>", "<p>Two</p>"], columnImages: [{ image }, {}] } },
    { id: "a", type: "accordion", content: { allowMultiple: true, items: [it("L", "left"), it("C", "center"), it("R", "right"), it("Usual")] } },
    { id: "t", type: "tabs", content: { items: [it("Above", "center"), it("Beside")] } },
  ]);
  await expect(page.locator("#block-c .cf-columns img")).toHaveCount(1);
  for (const n of ["L", "C", "R", "Usual"]) await page.locator("#block-a").getByRole("button", { name: n, exact: true }).click();
  const mid = async (i: number) => { const b = (await page.locator("#block-a .cf-acc__media").nth(i).boundingBox())!; return b.x + b.width / 2; };
  const [l, c, r] = [await mid(0), await mid(1), await mid(2)];
  expect(l).toBeLessThan(c - 100);
  expect(c).toBeLessThan(r - 100);
  await expect(page.locator("#block-t .cf-tabs__stack")).toBeVisible();
  await page.locator("#block-t").getByRole("tab", { name: "Beside" }).click();
  await expect(page.locator("#block-t .cf-tabs__grid")).toBeVisible();
});

test("tables, code and pictures in the author's colors stay readable", async ({ page }) => {
  const rows = [["Name", "Hours"], ["Ana", "4"]].map((cells, i) => ({ id: `r${i}`, cells }));
  const t = (id: string, content: object) => ({ id, type: "table", content: { rows, ...content } });
  const over = (id: string, overlayColor: string, overlay: number) => ({ id, type: "image", variant: "text-on-image", content: { image, heading: "Words", body: "<p>On a picture</p>", overlayColor, overlay } });
  await open(page, [
    t("t0", {}), t("t1", { headerColor: "#ffe14d", cellPadding: "L" }), t("t2", { headerColor: "#7a1f5c", cellPadding: "S", sortable: true }), t("t3", { headerColor: "#808080" }),
    ...["#fafafa", "#ffe14d", "#204060"].map((background, i) => ({ id: `k${i}`, type: "code-snippet", content: { code: 'const a = "text"; // a note\nreturn 42 // ' + "long ".repeat(60), language: "javascript", background, wrap: i === 0 } })),
    over("o0", "#ffe14d", 0), over("o1", "#204060", 0.1), over("o2", "#808080", 0.9),
  ]);
  const h = async (id: string) => (await page.locator(`#block-${id} tbody tr`).boundingBox())!.height;
  expect(await h("t1")).toBeGreaterThan((await h("t0")) + 10);
  expect(await h("t2")).toBeLessThan((await h("t0")) - 5);
  expect(await css(page, "#block-t1 thead th", "background-color")).toBe("rgb(255, 225, 77)");
  await page.locator("#block-k2 .hljs").waitFor();
  const wide = (id: string) => page.locator(`#block-${id} .cf-code__pre`).evaluate((e) => e.scrollWidth > e.clientWidth + 1);
  expect([await wide("k0"), await wide("k1")]).toEqual([false, true]);
  expect(await contrast(page)).toEqual([]);
  // The words against the lightest and darkest a picture could be under each wash (axe can't see through pictures).
  for (const id of ["o0", "o1", "o2"]) {
    const worst = await page.locator(`#block-${id}`).evaluate((b) => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const paint = (under: string | null, over: string) => { c.clearRect(0, 0, 1, 1); if (under) (c.fillStyle = under), c.fillRect(0, 0, 1, 1); c.fillStyle = over; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const lum = (v: number[]) => { const [r, g, l] = v.map((x) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * l!; };
      const ink = lum(paint(null, getComputedStyle(b.querySelector(".cf-imghero__body")!).color));
      const wash = getComputedStyle(b.querySelector(".cf-imghero__scrim")!).backgroundColor;
      return Math.min(...["#fff", "#000"].map((p) => { const s = lum(paint(p, wash)); return (Math.max(s, ink) + 0.05) / (Math.min(s, ink) + 0.05); }));
    });
    expect(worst, id).toBeGreaterThan(id === "o2" ? 4 : 4.4); // mid-gray has the least room
  }
});

test("gallery pictures can be links, and the rest still open full screen", async ({ page }) => {
  await open(page, [{ id: "g", type: "gallery", variant: "grid-3", content: { items: [{ id: "1", image, link: { kind: "url", url: "https://example.com/" } }, { id: "2", image: { ...image, alt: "To two" }, link: { kind: "lesson", lessonId: "l2" } }, { id: "3", image: { ...image, alt: "Big" } }, { id: "4", image: { ...image, alt: "Nowhere" }, link: { kind: "url", url: "javascript:alert(1)" } }] } }]);
  await expect(page.locator("#block-g a")).toHaveAttribute("href", "https://example.com/");
  await expect(page.locator("#block-g a")).toHaveAttribute("target", "_blank");
  await page.locator("#block-g").getByRole("button", { name: /Big/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#block-g").getByRole("button", { name: "To two" }).click();
  await expect(page.getByText("Second lesson")).toBeVisible();
});

test("steps, flip hint, matching order and markers", async ({ page }) => {
  const steps = [{ id: "1", title: "A", body: "<p>a</p>" }, { id: "2", title: "B", body: "<p>b</p>" }];
  const cards = [{ id: "1", front: { text: "<p>Front</p>" }, back: { text: "<p>Back</p>" } }];
  const pairs = ["One", "Two", "Three", "Four", "Five"].map((x, i) => ({ id: `p${i}`, prompt: `P ${x}`, match: `M ${x}` }));
  const kc = (id: string, o: object) => ({ id, type: "knowledge-check", content: { kind: "matching", question: "<p>Match</p>", pairs, ...o } });
  await open(page, [
    { id: "s1", type: "process", variant: "slides", content: { items: steps, stepLabel: "Phase" } },
    { id: "s2", type: "process", variant: "slides", content: { items: steps, stepCount: false } },
    { id: "f1", type: "flashcards", content: { items: cards } }, { id: "f2", type: "flashcards", content: { items: cards, hint: false } },
    kc("k1", {}), kc("k2", { fixedColumn: "matches" }),
    { id: "m", type: "labeled-graphic", content: { image, markers: [{ id: "1", x: 0.2, y: 0.5, title: "East", mark: "A", side: "right" }, { id: "2", x: 0.97, y: 0.5, title: "No room", side: "right", icon: "arrow-up-left" }] } },
  ]);
  await expect(page.locator("#block-s1 .cf-slides__count")).toHaveText("Phase 1 of 2");
  await expect(page.locator("#block-s2 .cf-slides__count")).toHaveCount(0);
  await expect(page.locator("#block-s2 .cf-sr[aria-live]")).toHaveText("Step 1 of 2");
  await expect(page.locator("#block-f1 .cf-card__hint")).toHaveCount(1);
  await expect(page.locator("#block-f2 .cf-card__hint")).toHaveCount(0);
  const prompts = (id: string) => page.locator(`#block-${id} .cf-match__prompt`).allInnerTexts();
  const matches = (id: string) => page.locator(`#block-${id} select`).first().locator("option:not([disabled])").allInnerTexts();
  const inOrder = (l: string, p: string) => pairs.map((x) => `${p} ${x.prompt.slice(2)}`).join() === l;
  expect(inOrder((await prompts("k1")).map((x) => x.trim()).join(), "P")).toBe(true);
  expect(inOrder((await matches("k2")).map((x) => x.trim()).join(), "M")).toBe(true);
  expect((await prompts("k2")).map((x) => x.trim()).sort()).toEqual(pairs.map((p) => p.prompt).sort());
  // Answering in the shuffled layout is still graded by pair.
  for (const p of pairs) await page.locator("#block-k2").getByLabel(p.prompt).selectOption({ label: p.match });
  await page.locator("#block-k2").getByRole("button", { name: /check|submit/i }).click();
  await expect(page.locator("#block-k2 .cf-match__row[data-state=correct]")).toHaveCount(5);
  const marker = page.locator("#block-m .cf-hotspot");
  await expect(marker.first()).toHaveText("A");
  await marker.first().click();
  const pop = (await page.locator(".cf-hotspot__pop").boundingBox())!, dot = (await marker.first().boundingBox())!;
  expect(pop.x).toBeGreaterThan(dot.x + dot.width);
  await marker.nth(1).click();
  await expect(page.locator(".cf-hotspot__pop")).toHaveAttribute("data-side", /above|below/);
});

test("charts: axis names and slices as values", async ({ page }) => {
  const data = { labels: ["May", "June"], series: [{ id: "s", name: "Tickets", values: [30, 10] }], categoryLabel: "Month", valueLabel: "Tickets closed" };
  await open(page, [...["column", "bar", "line"].map((variant) => ({ id: variant, type: "chart", variant, content: data })), { id: "p1", type: "chart", variant: "pie", content: data }, { id: "p2", type: "chart", variant: "pie", content: { ...data, unit: "k", sliceValues: "number", colors: ["", "#204060"] } }]);
  for (const id of ["column", "bar", "line"]) {
    await expect(page.locator(`#block-${id} .cf-chart__axisname`)).toHaveText(id === "bar" ? ["Month", "Tickets closed"] : ["Tickets closed", "Month"]);
    await expect(page.locator(`#block-${id} [role=img]`)).toHaveAttribute("aria-label", /Month, Tickets closed/);
  }
  await expect(page.locator("#block-p1 .cf-chart__legend strong")).toHaveText(["75%", "25%"]);
  await expect(page.locator("#block-p2 .cf-chart__legend strong")).toHaveText(["30k", "10k"]);
  await expect(page.locator("#block-p2 .cf-chart__slice").nth(1)).toHaveCSS("stroke", "rgb(32, 64, 96)");
  await expect(page.locator("#block-p2 .cf-chart__slice").first()).not.toHaveCSS("stroke", "none");
});
