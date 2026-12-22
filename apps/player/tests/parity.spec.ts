import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { steady } from "./steady.ts";

// Rise-parity features (Dec 2026): survey, subheadings, timeline dates, flashcard sides, marker icons
// and media, custom accent colors on buttons/dividers/notes, lesson links, progress style.
const img = { src: "/golden/desk.jpg", alt: "A desk" };
const fixture = {
  id: "parity",
  title: "Parity test",
  cover: { layout: "minimal" },
  theme: { preset: "meridian" },
  navigation: { progressStyle: "check" },
  lessons: [
    {
      id: "l1",
      title: "Blocks",
      blocks: [
        { id: "sub", type: "text", variant: "subheading-paragraph", content: { heading: "A smaller heading", body: "<p>Body with a <a href=\"#lesson:l2\">link to the survey</a>.</p>" } },
        { id: "tl", type: "process", variant: "timeline", content: { items: [{ id: "a", date: "1998", title: "Founded", body: "<p>x</p>" }, { id: "b", date: "2026", title: "Today", body: "<p>y</p>" }] } },
        { id: "fc", type: "flashcards", variant: "grid", content: { items: [{ id: "a", front: { display: "full", text: "<p>Desk</p>", image: img }, back: { text: "<p>Where work happens</p>", display: "image", image: img } }] } },
        { id: "lg", type: "labeled-graphic", content: { image: img, markerColor: "#b4006e", markers: [{ id: "m", x: 0.3, y: 0.4, title: "Lamp", body: "<p>Light</p>", icon: "info", media: img }] } },
        { id: "nt", type: "note", variant: "info", content: { body: "<p>A custom note.</p>", color: "#fde68a", icon: "lightbulb" } },
        { id: "dv", type: "divider", variant: "numbered", content: { number: 2, label: "Next", color: "#0e7490" } },
        { id: "bt", type: "button", variant: "single", content: { align: "end", color: "#7c3aed", shape: "pill", items: [{ id: "x", label: "Go", action: { kind: "lesson", lessonId: "l2" } }] } },
        { id: "im", type: "image", variant: "centered", content: { image: img, link: { kind: "lesson", lessonId: "l2" } } },
      ],
    },
    {
      id: "l2",
      title: "Survey",
      blocks: [
        {
          id: "sv",
          type: "survey",
          content: {
            title: "Quick feedback",
            questions: [
              { id: "q1", kind: "scale", prompt: "<p>How useful was it?</p>", points: 5, lowLabel: "Not useful", highLabel: "Very useful", required: true },
              { id: "q2", kind: "sentiment", prompt: "<p>How do you feel?</p>" },
              { id: "q3", kind: "multi", prompt: "<p>What helped?</p>", choices: [{ id: "a", text: "Examples" }, { id: "b", text: "Videos" }] },
              { id: "q4", kind: "long", prompt: "<p>Anything else?</p>" },
            ],
            thanks: "<p>Thanks, noted.</p>",
          },
        },
      ],
    },
    {
      id: "l3",
      title: "Canvas",
      blocks: [
        {
          id: "cv",
          type: "canvas",
          content: {
            title: "Shapes and media",
            small: "stack",
            elements: [
              { id: "g", kind: "shape", frame: { x: 0, y: 0, w: 100, h: 100 }, gradient: { from: "#0e7490", to: "#7c3aed", angle: 120 } },
              { id: "st", kind: "shape", shape: "star", surface: "raised", outline: true, frame: { x: 4, y: 6, w: 22, h: 38 } },
              { id: "sp", kind: "shape", shape: "speech", surface: "raised", valign: "center", align: "center", text: "<p>Hello there</p>", frame: { x: 30, y: 6, w: 30, h: 30 } },
              { id: "ln", kind: "line", label: "Leads to", line: { direction: "horizontal", dash: "dashed", weight: 4, color: "text", start: "dot", end: "arrow" }, frame: { x: 4, y: 50, w: 56, h: 8 } },
              { id: "vd", kind: "video", video: "/golden/sbi-intro.mp4", captionsSrc: "/golden/sbi-intro.vtt", label: "Intro video", frame: { x: 62, y: 6, w: 34, h: 40 } },
            ],
          },
        },
      ],
    },
  ],
};

async function open(page: Page, lesson: string, dark = false) {
  await page.route((u) => u.pathname === "/_test/parity.json", (r) => r.fulfill({ json: fixture }));
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
  await page.goto(`/?src=/_test/parity.json#/lesson/${lesson}`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
async function axe(page: Page) {
  // Nothing mid-fade anywhere (axe would measure a half-transparent color).
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-lesson-header__title")].every((el) => getComputedStyle(el).opacity === "1") &&
            // (unrendered elements such as <track> report "")
            [...document.querySelectorAll("#root *")].every((el) => ["0", "1", ""].includes(getComputedStyle(el).opacity)),
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
  await steady(page);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
  return r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ") + " " + n.html.slice(0, 160) + " " + (n.any[0]?.message ?? "").slice(0, 60)).join(" | ")}`);
}

for (const dark of [false, true]) {
  test(`new block options render accessibly (${dark ? "dark" : "light"})`, async ({ page }) => {
    await open(page, "l1", dark);
    await page.locator(".cf-block").last().scrollIntoViewIfNeeded();
    await expect(page.locator("h3.cf-heading", { hasText: "A smaller heading" })).toBeVisible();
    await expect(page.locator(".cf-process__date")).toHaveText(["1998", "2026"]);
    await expect(page.locator(".cf-card__fullimg").first()).toBeAttached();
    await expect(page.locator(".cf-buttons")).toHaveAttribute("data-shape", "pill");
    expect(await axe(page)).toEqual([]);
  });
}

test("lesson links in text and images go to the lesson; check-style progress", async ({ page }) => {
  await open(page, "l1");
  await expect(page.locator(".cf-ring__fill").first()).toBeAttached();
  await page.getByRole("link", { name: "link to the survey" }).click();
  await expect(page).toHaveURL(/#\/lesson\/l2$/);
  await page.goBack();
  const picture = page.getByRole("button", { name: "A desk", exact: true });
  await picture.click({ timeout: 10_000 }).catch(async (e) => {
    // (which browsers differ on: say what's in the way)
    const why = await picture.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const chain: string[] = [];
      for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
        const c = getComputedStyle(n);
        chain.push(`${n.className || n.tagName}|o=${c.opacity} v=${c.visibility} pe=${c.pointerEvents} t=${c.transform} clip=${c.clipPath}`);
      }
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { rect: [r.left, r.top, r.width, r.height].map(Math.round), scroll: [scrollY, innerHeight, document.documentElement.scrollHeight], at: at && `${at.tagName}.${at.className}`, chain: chain.slice(0, 7) };
    });
    throw new Error(`${String(e).split("\n")[0]} ${JSON.stringify(why)}\n${String(e).slice(0, 1500)}`);
  });
  await expect(page).toHaveURL(/#\/lesson\/l2$/);
});

test("survey: required check, keyboard answers, thanks, and stays submitted", async ({ page }) => {
  await open(page, "l2");
  expect(await axe(page)).toEqual([]);
  const submit = page.getByRole("button", { name: "Submit" });
  await submit.click();
  await expect(page.getByRole("alert")).toHaveText("1 required question needs an answer.");
  await expect(page.locator(".cf-survey__set").first()).toHaveAttribute("aria-invalid", "true");
  expect(await axe(page)).toEqual([]);

  // Keyboard: the scale is a radio group.
  await page.getByRole("radio", { name: "4" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("radio", { name: "4" })).toBeChecked();
  // Learners click the face or the choice row (the inputs themselves are visually hidden).
  await page.locator("label", { has: page.getByRole("radio", { name: "Positive", exact: true }) }).click();
  await expect(page.getByRole("radio", { name: "Positive", exact: true })).toBeChecked();
  await page.locator(".cf-choice", { hasText: "Videos" }).click();
  await expect(page.getByRole("checkbox", { name: "Videos" })).toBeChecked();
  await page.getByRole("textbox", { name: "Anything else?" }).fill("More examples please.");
  await expect(page.getByText(/^21 of 5,?000 characters$/)).toBeVisible();
  await submit.click();
  await expect(page.getByRole("status")).toContainText("Thanks, noted.");
  await expect(page.getByRole("status")).toBeFocused();
  expect(await axe(page)).toEqual([]);

  await page.reload();
  await page.locator(".cf-lesson-header__title").waitFor();
  await expect(page.getByRole("status")).toContainText("Thanks, noted.");
});

for (const dark of [false, true]) {
  test(`canvas: drawn shapes, gradient, line and video (${dark ? "dark" : "light"})`, async ({ page }) => {
    await open(page, "l3", dark);
    const cv = page.locator(".cf-cv");
    await expect(cv.locator('[data-el="st"] .cf-cv__art path')).toBeAttached();
    await expect(cv.locator('[data-el="sp"]')).toContainText("Hello there");
    expect(await cv.locator('[data-el="g"] .cf-cv__body').evaluate((e) => getComputedStyle(e).backgroundImage)).toContain("linear-gradient");
    await expect(cv.locator('[data-el="ln"] line')).toHaveAttribute("stroke-dasharray", /\d/);
    await expect(cv.locator('[data-el="vd"] video track')).toHaveAttribute("kind", "captions");
    await expect(page.getByLabel("Intro video")).toBeVisible();
    expect(await axe(page)).toEqual([]);
    if (process.env.SHOOT) await cv.screenshot({ path: `${process.env.SHOOT}/canvas-${dark ? "dark" : "light"}.png` });
  });
}

test("canvas on a phone stacks lines and media in reading order", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "l3");
  const box = await page.locator('.cf-cv [data-el="ln"]').boundingBox();
  expect(box!.width).toBeGreaterThan(300);
  expect(box!.height).toBeLessThan(40);
  await expect(page.getByLabel("Intro video")).toBeVisible();
  expect(await axe(page)).toEqual([]);
  if (process.env.SHOOT) await page.locator(".cf-cv").screenshot({ path: `${process.env.SHOOT}/canvas-phone.png` });
});
