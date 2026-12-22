import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Rise parity (Tier 2): several course authors, a per-lesson author, and the full-screen menu's background picture.
const fixture = (tone: "dark" | "light") => ({
  id: "authors-menu",
  title: "Authors and menu test",
  cover: { layout: "minimal", showAuthor: true },
  theme: { preset: "meridian" },
  author: { name: "Dana Ruiz" },
  authors: [{ id: "kai", name: "Kai Brennan" }, { id: "lee", name: "Lee Okafor" }],
  navigation: { type: "overlay", showAuthor: true, overlayImage: { src: "/golden/desk.jpg", alt: "", decorative: true }, overlayWash: { tone, opacity: 0.8 } },
  lessonHeader: { showAuthor: true },
  lessons: [
    { id: "l1", title: "Everyone", blocks: [{ id: "t1", type: "text", content: { body: "<p>One.</p>" } }] },
    { id: "l2", title: "Just Kai", authorId: "kai", blocks: [{ id: "t2", type: "text", content: { body: "<p>Two.</p>" } }] },
  ],
});

async function open(page: Page, hash: string, tone: "dark" | "light" = "dark", dark = false) {
  await page.route((u) => u.pathname === "/_test/authors-menu.json", (r) => r.fulfill({ json: fixture(tone) }));
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
  await page.goto(`/?src=/_test/authors-menu.json${hash}`);
}
const axe = async (page: Page) => (await settled(() => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze())).violations.map((v) => `${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`);

test("the cover and lesson headers name every author, or the lesson's own", async ({ page }) => {
  await open(page, "");
  await expect(page.locator(".cf-cover .cf-author > span:last-child")).toHaveText("Dana Ruiz, Kai Brennan, and Lee Okafor");
  await expect(page.locator(".cf-cover .cf-author__faces > *")).toHaveCount(3);
  await page.goto(`/?src=/_test/authors-menu.json#/lesson/l1`);
  await expect(page.locator(".cf-lesson-header .cf-author > span:last-child")).toHaveText("Dana Ruiz, Kai Brennan, and Lee Okafor");
  await page.goto(`/?src=/_test/authors-menu.json#/lesson/l2`);
  await expect(page.locator(".cf-lesson-header .cf-author > span:last-child")).toHaveText("Kai Brennan");
});

for (const [tone, dark] of [["dark", false], ["light", false], ["dark", true], ["light", true]] as const) {
  test(`full-screen menu picture, ${tone} wash${dark ? " (dark mode)" : ""}, stays readable`, async ({ page }) => {
    await open(page, "#/lesson/l1", tone, dark);
    await page.getByRole("button", { name: "Open course menu" }).click();
    const menu = page.getByRole("navigation", { name: "Course" });
    await expect(menu).toHaveAttribute("data-image", "");
    await expect(menu.locator(".cf-sidebar__bg img")).toBeVisible();
    // The wash takes the menu's own surface color: dark wash → dark surface, light → light.
    const bg = await menu.evaluate((el) => getComputedStyle(el).getPropertyValue("--cf-bg"));
    const lum = await page.evaluate((c) => {
      const d = document.createElement("div");
      d.style.color = c;
      document.body.append(d);
      const [r, g, b] = getComputedStyle(d).color.match(/[\d.]+/g)!.map(Number);
      d.remove();
      return (0.2126 * r! + 0.7152 * g! + 0.0722 * b!) / 255;
    }, bg.trim());
    expect(tone === "dark" ? lum < 0.4 : lum > 0.6).toBe(true);
    await page.waitForTimeout(400);
    expect(await axe(page)).toEqual([]);
  });
}
