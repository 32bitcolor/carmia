import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Empty video, audio, embed, Storyline and attachment blocks are filled right on the page: upload, paste a link, or drop a file. */
const golden = new URL("../../player/public/golden/", import.meta.url);
const mp3 = () => ({ name: "coach_check-in.mp3", mimeType: "audio/mpeg", buffer: readFileSync(new URL("coach-check-in.mp3", golden)) });
const mp4 = () => ({ name: "sbi-intro.mp4", mimeType: "video/mp4", buffer: readFileSync(new URL("sbi-intro.mp4", golden)) });
const pdf = { name: "Benefits_guide-2026.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n") };

async function newCourse(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", "owner@courseforge.local");
  await page.fill("#password", "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Starters ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.locator(".ed-block").first().waitFor();
}
async function add(page: Page, name: string): Promise<Locator> {
  const count = await page.locator(".ed-block").count();
  await page.getByRole("button", { name: "Add block" }).click();
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
  await expect(page.locator(".ed-block")).toHaveCount(count + 1);
  return page.locator(".ed-block").nth(count);
}
async function choose(page: Page, button: Locator, file: { name: string; mimeType: string; buffer: Buffer }) {
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), button.click()]);
  await picker.setFiles(file);
}
const undo = (page: Page) => page.getByRole("button", { name: "Undo" }).click();

test("uploads from an empty block fill it in one undo step, with a title from the file", async ({ page }) => {
  await newCourse(page);
  const video = await add(page, "Video"), audio = await add(page, "Audio"), file = await add(page, "Attachment");

  // The block isn't selected yet: opening its settings must not move the button from under the pointer.
  await page.getByRole("textbox", { name: "Lesson title" }).click();
  await video.scrollIntoViewIfNeeded();
  await choose(page, video.getByRole("button", { name: "Upload a video" }), mp4());
  await expect(video.locator("video source")).toHaveAttribute("src", /^\/assets\/.+\.mp4$/);
  await expect(video).toHaveAttribute("data-selected", "true");
  await expect(page.getByPlaceholder("What the video is about")).toHaveValue("Sbi intro");
  await undo(page);
  await expect(video.getByRole("button", { name: "Upload a video" })).toBeVisible();
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(video.locator("video")).toHaveCount(1);

  await choose(page, audio.getByRole("button", { name: "Upload audio" }), mp3());
  await expect(audio.getByRole("button", { name: /^Play Coach/ })).toBeVisible();
  await expect(audio.locator(".cf-audio__title")).toHaveText("Coach check in");

  // The starter's words are about some other file: they don't stay on this one.
  await choose(page, file.getByRole("button", { name: "Upload a file" }), pdf);
  await expect(file.locator(".cf-attachment__title")).toHaveText("Benefits guide 2026");
  await expect(file).not.toContainText("Keep this one-page summary handy");
  await expect(file).toContainText("PDF");
});

test("links: pasted, typed, or wrong", async ({ page }) => {
  await newCourse(page);
  const video = await add(page, "Video");
  const box = video.getByRole("textbox", { name: "YouTube or Vimeo link" });
  await box.fill("https://example.com/watch");
  await page.keyboard.press("Enter");
  await expect(video.getByRole("alert")).toHaveText("That isn't a YouTube or Vimeo video link.");
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await box.fill("youtu.be/dQw4w9WgXcQ"); // as people type it
  await expect(video.getByRole("alert")).toHaveCount(0);
  await video.getByRole("button", { name: "Add", exact: true }).click();
  await expect(box).toHaveCount(0);
  await expect(video).toBeFocused(); // the keyboard stays with the block
  await undo(page);
  await expect(box).toHaveValue("");

  // Pasting a whole link is enough.
  const paste = (field: Locator, text: string) => field.evaluate((el, t) => { const d = new DataTransfer(); d.setData("text/plain", t); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }, text);
  await paste(box, " https://vimeo.com/76979871 ");
  await expect(box).toHaveCount(0);

  const embed = await add(page, "Embed");
  const address = embed.getByRole("textbox", { name: "Web address to embed" });
  await address.fill("http://example.com");
  await page.keyboard.press("Enter");
  await expect(embed.getByRole("alert")).toContainText("https://");
  await address.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ"); // the page can't be embedded; its player can
  await page.keyboard.press("Enter");
  await expect(embed).toContainText("www.youtube-nocookie.com");
});

test("typing a link in the settings isn't interrupted by the block; a bad one is explained once it's done", async ({ page }) => {
  await newCourse(page);
  const embed = await add(page, "Embed");
  const field = page.getByRole("textbox", { name: "Web address", exact: true });
  await field.pressSequentially("http://exam", { delay: 60 });
  await expect(embed.getByRole("alert")).toHaveCount(0);
  await expect(embed.getByRole("alert")).toContainText("https://"); // a moment after the last key
  await field.fill("https://example.com/form");
  await expect(embed).toContainText("example.com");
});

test("a wrong file, a failed upload and a canceled one leave the block ready to try again", async ({ page }) => {
  await newCourse(page);
  const video = await add(page, "Video");
  const button = video.getByRole("button", { name: "Upload a video" });
  await choose(page, button, pdf);
  await expect(video.getByRole("alert")).toHaveText("This block takes an MP4 or WebM video.");

  await page.route("**/api/assets?**", (r) => r.fulfill({ status: 507, json: { error: "The server is out of space." } }));
  await choose(page, button, mp4());
  await expect(video.getByRole("alert")).toHaveText("The server is out of space.");
  await page.unroute("**/api/assets?**");

  let stop = () => {};
  await page.route("**/api/assets?**", () => new Promise<void>((done) => (stop = done)));
  await choose(page, button, mp4());
  await expect(video.getByRole("status")).toContainText("Uploading sbi-intro.mp4");
  await expect(button).toBeHidden();
  await video.getByRole("button", { name: "Cancel uploading sbi-intro.mp4" }).click();
  await expect(button).toBeVisible();
  await expect(video.getByRole("alert")).toHaveCount(0);
  stop();
  await page.unroute("**/api/assets?**");
  await choose(page, button, mp4());
  await expect(video.locator("video")).toHaveCount(1);
});

test("a file dropped on a block goes in it; the wrong kind says what it takes", async ({ page }) => {
  await newCourse(page);
  const file = await add(page, "Attachment");
  const drop = (name: string, type: string, text: string) =>
    file.evaluate((el, [name, type, text]) => {
      const r = el.getBoundingClientRect(), dt = new DataTransfer();
      dt.items.add(new File([text!], name!, { type }));
      for (const kind of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, dataTransfer: dt }));
    }, [name, type, text]);
  await drop("setup.exe", "application/x-msdownload", "MZ");
  await expect(page.getByRole("alert").filter({ hasText: "setup.exe" })).toContainText("This block takes a PDF, Word");
  await drop(pdf.name, pdf.mimeType, pdf.buffer.toString());
  await expect(file.locator(".cf-attachment__title")).toHaveText("Benefits guide 2026");
  await expect(page.locator(".ed-block")).toHaveCount(2);
});

test("several dropped files fill in one by one, and one deleted while it waits is left out", async ({ page }) => {
  await newCourse(page);
  let go = () => {};
  const gate = new Promise<void>((done) => (go = done));
  await page.route("**/api/assets?**", async (r) => (await gate, r.continue()));
  await page.locator(".ed-drop").evaluate((el, files) => {
    const dt = new DataTransfer(), r = el.getBoundingClientRect();
    for (const [name, type, data] of files) dt.items.add(new File([Uint8Array.from(atob(data!), (c) => c.charCodeAt(0))], name!, { type: type! }));
    for (const kind of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.bottom - 20, dataTransfer: dt }));
  }, [mp3(), mp4(), mp3()].map((f) => [f.name, f.mimeType, f.buffer.toString("base64")]));
  await expect(page.locator(".ed-upload")).toHaveCount(3);
  await page.locator(".ed-block").nth(3).getByRole("button", { name: "Delete", exact: true }).click(); // the last one, still waiting
  go();
  await expect(page.locator(".ed-upload")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator(".ed-block")).toHaveCount(3);
  await expect(page.locator(".ed-block audio, .ed-block video")).toHaveCount(2);
  await expect(page.getByRole("alert").filter({ hasText: /coach|sbi/ })).toHaveCount(0);
});

test("accessible, and fits a phone and a dark course", async ({ page }) => {
  test.setTimeout(120_000);
  await newCourse(page);
  for (const name of ["Video", "Audio", "Embed", "Storyline", "Attachment", "Interactive video"]) await add(page, name);
  const check = async (what: string) => {
    await page.waitForTimeout(400);
    const r = await new AxeBuilder({ page }).include(".ed-blocks").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target.join(" ")}`)).filter((x) => x.includes("ed-starter")), what).toEqual([]);
    // Nothing is cut off by the block's frame.
    const cut = await page.locator(".ed-starter").evaluateAll((els) => els.filter((e) => { const f = e.closest(".cf-video__frame, .cf-embed__frame, .ed-block")!.getBoundingClientRect(), r = e.getBoundingClientRect(); return r.top < f.top - 1 || r.bottom > f.bottom + 1 || r.left < f.left - 1 || r.right > f.right + 1; }).map((e) => e.getAttribute("data-type")));
    expect(cut, what).toEqual([]);
    // …and each piece stays inside its card.
    const spilled = await page.locator(".ed-starter").evaluateAll((els) => els.flatMap((card) => { const c = card.getBoundingClientRect(); return [...card.querySelectorAll("*")].filter((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1); }).map((x) => `${card.getAttribute("data-type")} ${x.tagName} ${x.className}`); }));
    expect(spilled, what).toEqual([]);
  };
  await check("light, wide");
  await page.getByRole("button", { name: "Theme", exact: true }).click();
  const theme = page.getByRole("dialog", { name: "Theme" });
  await theme.getByRole("radio", { name: /Nocturne/ }).click();
  await theme.getByRole("button", { name: "Done" }).click();
  await check("dark, wide");
  if (process.env.SHOT) for (const t of ["video", "audio", "embed", "storyline", "attachment"]) await page.locator(`.ed-block:has(.ed-starter[data-type="${t}"])`).screenshot({ path: `${process.env.SHOT}/dark-${t}.png` });
  await page.setViewportSize({ width: 360, height: 740 });
  await check("phone");
  if (process.env.SHOT) for (const t of ["video", "audio", "embed", "storyline", "attachment", "interactive-video"]) await page.locator(`.ed-block:has(.ed-starter[data-type="${t}"])`).screenshot({ path: `${process.env.SHOT}/phone-${t}.png` });
});
