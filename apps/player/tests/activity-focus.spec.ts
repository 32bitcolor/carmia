// An activity that takes away the button just pressed hands the keyboard on. Before, it fell back to the top of the page:
// after every item sorted, every question in a video, and every Continue.
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const clip = readFileSync(new URL("./fixtures/clock.webm", import.meta.url));
async function open(page: Page, blocks: unknown[]) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route((u) => u.pathname === "/_test/clock.webm", (r) => {
    const m = /bytes=(\d+)-(\d*)/.exec(r.request().headers()["range"] ?? "");
    if (!m) return r.fulfill({ body: clip, contentType: "video/webm", headers: { "accept-ranges": "bytes" } });
    const end = m[2] ? Number(m[2]) : clip.length - 1;
    return r.fulfill({ status: 206, body: clip.subarray(Number(m[1]), end + 1), contentType: "video/webm", headers: { "accept-ranges": "bytes", "content-range": `bytes ${m[1]}-${end}/${clip.length}` } });
  });
  const course = { schemaVersion: 1, id: "c", title: "T", lessons: [{ id: "l", title: "L", blocks }] };
  await page.route((u) => u.pathname === "/_test/af.json", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify(course) }));
  await page.goto("/?src=/_test/af.json#/lesson/l");
  await page.locator("[data-cf-block]").first().waitFor();
}

test("sorting: on to the next item, then Check answers, then the result", async ({ page }) => {
  const items = [["Apple", "f"], ["Pear", "f"], ["Carrot", "v"]].map(([text, categoryId], i) => ({ id: `i${i}`, text, categoryId }));
  await open(page, [{ id: "s", type: "sorting", content: { categories: [{ id: "f", title: "Fruit" }, { id: "v", title: "Vegetable" }], items, feedback: { correct: "<p>Well done.</p>" } } }]);
  const sort = page.locator(".cf-sort");
  const inPool = sort.locator(".cf-sort__pool .cf-sort__item");
  /** Everything from the item that has the keyboard, never by clicking somewhere. */
  const placeFocused = async (wrong = false) => {
    const word = (await page.evaluate(() => document.activeElement!.textContent))!;
    const fruit = word !== "Carrot";
    await page.keyboard.press("Enter");
    await sort.locator(".cf-sort__cat").nth(fruit !== wrong ? 0 : 1).getByRole("button", { name: `Place “${word}” here` }).press("Enter");
  };
  await inPool.first().focus();
  await placeFocused(true);
  await expect(sort.locator(".cf-sort__pool .cf-sort__item:focus")).toHaveCount(1);
  await placeFocused();
  await expect(sort.locator(".cf-sort__pool .cf-sort__item:focus")).toHaveCount(1);
  await placeFocused();
  const check = sort.getByRole("button", { name: "Check answers" });
  await expect(check).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sort.getByRole("button", { name: "Try again" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(inPool).toHaveCount(1);
  await expect(inPool).toBeFocused();
  await placeFocused();
  await expect(check).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(sort.locator(".cf-kc__feedback")).toBeFocused();
  await expect(sort.locator(".cf-kc__feedback")).toContainText("Well done.");
});

test("interactive video: closing a question leaves the keyboard on the video", async ({ page }) => {
  const q = { id: "q", time: 0.2, kind: "single", question: "Which one?", choices: [{ id: "a", text: "This one", correct: true }, { id: "b", text: "That one" }] };
  await open(page, [{ id: "v", type: "interactive-video", content: { src: "/_test/clock.webm", title: "Clock", questions: [q] } }]);
  const video = page.locator("#block-v video");
  await video.evaluate((el) => ((el as HTMLVideoElement).muted = true, (el as HTMLVideoElement).play()));
  await expect(page.locator(".cf-ivideo__panel .cf-kc__question")).toBeFocused();
  await page.locator(".cf-ivideo__panel").getByText("This one", { exact: true }).click();
  await page.getByRole("button", { name: "Submit" }).press("Enter");
  await page.getByRole("button", { name: "Continue video" }).press("Enter");
  await expect(page.locator(".cf-ivideo__panel")).toHaveCount(0);
  await expect(video).toBeFocused();
});

test("Continue: Tab goes on with what it opened", async ({ page }) => {
  await open(page, [{ id: "t", type: "text", content: { body: '<p><a href="https://example.com/1">First</a></p>' } }, { id: "g", type: "continue", content: { label: "Go on" } }, { id: "u", type: "text", content: { body: '<p><a href="https://example.com/2">Second</a></p>' } }]);
  await page.getByRole("button", { name: "Go on" }).press("Enter");
  await expect(page.locator(".cf-segment").nth(1)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Second" })).toBeFocused();
});
