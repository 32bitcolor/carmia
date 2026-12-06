import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// Rise-parity features (Dec 2026): survey, subheadings, timeline dates, flashcard sides, marker icons
// and media, custom accent colours on buttons/dividers/notes, lesson links, progress style.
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
  ],
};

async function open(page: Page, lesson: string, dark = false) {
  await page.route((u) => u.pathname === "/_test/parity.json", (r) => r.fulfill({ json: fixture }));
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
  await page.goto(`/?src=/_test/parity.json#/lesson/${lesson}`);
  await page.locator(".cf-lesson-header__title").waitFor();
}
async function axe(page: Page) {
  // Nothing mid-fade anywhere (axe would measure a half-transparent colour).
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            [...document.querySelectorAll(".cf-lesson-header__eyebrow, .cf-lesson-header__title")].every((el) => getComputedStyle(el).opacity === "1") &&
            [...document.querySelectorAll("#root *")].every((el) => ["0", "1"].includes(getComputedStyle(el).opacity)),
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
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
  await page.getByRole("button", { name: "A desk" }).last().click();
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
