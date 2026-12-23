import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// How blocks look, block by block (Rise's Format and Style panels): what each setting does, that a block without one
// is as it was, and that no choice of color, card or wash makes words unreadable.
const items = [{ id: "1", title: "First", body: "<p>One.</p>" }, { id: "2", title: "Second", body: "<p>Two.</p>" }];
const avatar = { src: "/golden/cafe.jpg", alt: "" };
async function open(page: Page, blocks: object[], theme: object = {}) {
  const course = { id: "bl", title: "Looks", theme, lessons: [{ id: "l1", title: "One", blocks }] };
  await page.unrouteAll();
  await page.route((u) => u.pathname === "/_test/bl.json", (r) => r.fulfill({ json: course }));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto("/?src=/_test/bl.json#/lesson/l1");
  await page.locator(".cf-lesson-header__title").waitFor();
}
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const css = (page: Page, sel: string, prop: string, pseudo?: string) => page.locator(sel).first().evaluate((e, [p, s]) => getComputedStyle(e, s).getPropertyValue(p!), [prop, pseudo] as const);
const contrast = async (page: Page) => (await settled(() => new AxeBuilder({ page }).withRules(["color-contrast"]).analyze())).violations.flatMap((v) => v.nodes.map((n) => `${n.target} ${n.any[0]?.message}`));

test("statement: its lines and bar, thicker, farther or gone", async ({ page }) => {
  const s = (id: string, variant: string, content: object = {}) => ({ id, type: "statement", variant, content: { text: "<p>One idea.</p>", ...content } });
  await open(page, [s("a", "framed"), s("b", "framed", { dividerSize: "L", dividerSpacing: "L" }), s("c", "accent"), s("d", "accent", { dividerSize: "L" }), s("e", "accent", { divider: false }), s("f", "rule", { divider: false })]);
  const of = (id: string) => `#block-${id} .cf-statement__body`;
  expect(await css(page, of("a"), "border-top-width")).toBe("1px");
  expect(await css(page, of("b"), "border-top-width")).toBe("6px");
  expect((await box(page, of("b"))).height).toBeGreaterThan((await box(page, of("a"))).height + 40);
  expect(parseFloat(await css(page, of("d"), "width", "::before"))).toBeGreaterThan(parseFloat(await css(page, of("c"), "width", "::before")) * 3);
  expect(await css(page, of("e"), "display", "::before")).toBe("none");
  expect(await css(page, of("f"), "border-top-width")).toBe("0px");
});

test("note: size, icon color, your own icon, exact corners", async ({ page }) => {
  const n = (id: string, content: object, style: object = {}) => ({ id, type: "note", style, content: { title: "Remember", body: "<p>This.</p>", ...content } });
  await open(page, [n("a", {}), n("b", { size: "L", iconColor: "#ffee00" }, { cornerRadius: 30 }), n("c", { iconImage: { src: "/golden/cafe.jpg", alt: "x" } })]);
  expect(parseFloat(await css(page, "#block-b .cf-note__title", "font-size"))).toBeCloseTo(parseFloat(await css(page, "#block-a .cf-note__title", "font-size")) * 1.5, 0);
  expect(await css(page, "#block-b .cf-note__box", "border-top-left-radius")).toBe("30px");
  // Its icon is colored, on a tint of that color: not a solid square.
  expect(await css(page, "#block-b .cf-note__icon", "border-top-left-radius")).toBe("50%");
  await expect(page.locator("#block-c .cf-note__icon img")).toHaveAttribute("alt", ""); // beside words that say it
  expect(await contrast(page)).toEqual([]);
});

test("quotes: photo, space, lines, mark, card, and words on a picture", async ({ page }) => {
  const q = (id: string, variant: string, content: object = {}) => ({ id, type: "quote", variant, content: { text: "<p>Good work.</p>", name: "Ana", avatar, ...content } });
  const image = { src: "/golden/cafe.jpg", alt: "" };
  await open(page, [q("a", "centered"), q("b", "centered", { imageSize: "L", spacing: "L", divider: false }), q("c", "classic", { mark: false }), q("d", "carousel", { border: true }), q("e", "on-image", { image, align: "right" }), q("f", "on-image", { image, overlay: "light", overlayOpacity: 0, align: "center" }), q("g", "on-image", { image, overlayOpacity: 0 })]);
  expect((await box(page, "#block-b .cf-quote__photo")).width).toBeGreaterThan((await box(page, "#block-a .cf-quote__photo")).width * 2);
  expect(await css(page, "#block-a .cf-quote__layout", "background-image")).toContain("gradient");
  expect(await css(page, "#block-b .cf-quote__layout", "background-image")).toBe("none");
  await expect(page.locator("#block-c .cf-quote__mark")).toHaveCount(0);
  expect(await css(page, "#block-d .cf-quote__figure", "border-top-width")).toBe("1px");
  expect(parseFloat(await css(page, "#block-d .cf-quote__figure", "padding-top"))).toBeGreaterThan(20);
  expect(await css(page, "#block-e .cf-quote__figure", "text-align")).toBe("right");
  // However weak the wash was asked to be, it's strong enough: the darkest and lightest a picture can be under it.
  for (const [id, ink] of [["f", 0], ["g", 255]] as const) {
    const wash = Number(/\/ ([\d.]+)\)|, ([\d.]+)\)$/.exec(await css(page, `#block-${id} .cf-quote__media`, "background-color", "::after"))?.slice(1).find(Boolean));
    const worst = ink ? 255 * (1 - wash) + 10 * wash : 255 * wash;
    const lum = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const [hi, lo] = [Math.max(lum(ink ? 246 : 20), lum(worst)), Math.min(lum(ink ? 246 : 20), lum(worst))];
    expect((hi + 0.05) / (lo + 0.05), id).toBeGreaterThan(4.5);
  }
});

test("lists and buttons: indent, spacing, color, exact corners and width", async ({ page }) => {
  const li = [{ id: "1", text: "<p>One</p>" }, { id: "2", text: "<p>Two</p>" }];
  const b = [{ id: "1", label: "Go", action: { kind: "url", url: "https://example.com" } }, { id: "2", label: "Stop", action: { kind: "url", url: "https://example.com" } }];
  await open(page, [
    { id: "a", type: "list", content: { items: li } },
    { id: "b", type: "list", content: { items: li, indent: "L", spacing: 40, color: "#ffee00" } },
    { id: "n", type: "list", variant: "numbered", content: { items: li, color: "#ffee00" } },
    { id: "c", type: "button", variant: "stack", content: { items: b, radius: 3, width: 260, spacing: 44 } },
    { id: "g", type: "continue", content: { label: "Continue", width: 300, radius: 0 } },
    { id: "z", type: "text", content: { body: "<p>End</p>" } },
  ]);
  expect((await box(page, "#block-b .cf-list__item")).x).toBeGreaterThan((await box(page, "#block-a .cf-list__item")).x + 30);
  expect(await css(page, "#block-b .cf-list__items", "row-gap")).toBe("40px");
  expect((await box(page, "#block-c .cf-btn")).width).toBe(260);
  expect(await css(page, "#block-c .cf-btn", "border-top-left-radius")).toBe("3px");
  expect(await css(page, "#block-c .cf-buttons", "column-gap")).toBe("44px");
  expect((await box(page, ".cf-btn--continue")).width).toBe(300);
  expect(await css(page, ".cf-btn--continue", "border-top-left-radius")).toBe("0px");
  expect(await contrast(page)).toEqual([]);
  // Never wider than a phone.
  await page.setViewportSize({ width: 320, height: 700 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  expect((await box(page, "#block-c .cf-btn")).width).toBeLessThanOrEqual(260);
});

for (const mode of ["light", "dark"] as const)
  test(`plain cards take the block's background and stay readable (${mode})`, async ({ page }) => {
    test.setTimeout(60_000);
    const blocks = (style: object, k: string) => [
      { id: `a${k}`, type: "accordion", variant: "cards", style, content: { items } },
      { id: `f${k}`, type: "flashcards", style, content: { items: [{ id: "1", front: { text: "<p>Front</p>" }, back: { text: "<p>Back</p>" } }] } },
      { id: `k${k}`, type: "knowledge-check", style, content: { question: "<p>Which?</p>", choices: [{ id: "x", text: "<p>This</p>", correct: true }, { id: "y", text: "<p>That</p>" }] } },
      { id: `s${k}`, type: "survey", style, content: { questions: [{ id: "q", kind: "scale", prompt: "<p>How?</p>" }] } },
      { id: `p${k}`, type: "process", variant: "slides", style, content: { items } },
      { id: `c${k}`, type: "button", variant: "stack", style, content: { heading: "Next", body: '<p>Go <span style="color: #cc0000">on</span></p>', items: [{ id: "1", label: "Go", action: { kind: "url", url: "https://example.com" } }] } },
    ];
    const styles = [{ surface: "brand", plainCards: true }, { surface: "inverse", plainCards: true }, { background: "#7a1f5c", plainCards: true }, { surface: "page", plainCards: true }, { surface: "brand" }];
    await open(page, styles.flatMap((s, i) => blocks(s, String(i))), { mode });
    const bg = (sel: string) => css(page, sel, "background-color");
    await page.locator("#block-k4 .cf-kc").waitFor();
    expect(await bg("#block-k0 .cf-kc")).toBe("rgba(0, 0, 0, 0)");
    expect(await bg("#block-k4 .cf-kc")).not.toBe("rgba(0, 0, 0, 0)");
    for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += 600) await page.evaluate((y) => scrollTo(0, y), y);
    expect(await contrast(page)).toEqual([]);
  });
