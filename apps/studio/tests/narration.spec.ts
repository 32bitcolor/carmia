import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Block narration in the editor (Rise's block audio): upload, record with the microphone,
// or create with an AI voice (needs TTS_BASE_URL; the AI test is skipped without it), then
// position, transcript and remove. Chromium's fake microphone stands in for a real one.
// (The other browsers' test builds have no microphone: the recording test runs in Chromium only.)
const chromium = !process.env.BROWSER || process.env.BROWSER === "chromium";
test.use(chromium ? { launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }, permissions: ["microphone"] } : {});

function wav(seconds = 1, rate = 8000) {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b;
}

async function newCourse(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", `Narration ${Date.now().toString(36)}`);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  await page.waitForSelector(".ed-block");
  await page.waitForLoadState("networkidle");
  await page.locator(".ed-block").first().click({ position: { x: 40, y: 40 } });
  await page.waitForSelector('aside[aria-label="Block settings"]');
  return page.url().split("/courses/")[1]!;
}
const narrationOf = async (page: Page, id: string) => {
  const c = await (await page.request.get(`/api/courses/${id}/export?format=json`)).json();
  return c.lessons[0].blocks[0].narration as { src: string; transcript?: string; position: string; source?: string; voice?: string } | undefined;
};

test("upload narration, set the transcript and position, then remove it", async ({ page }) => {
  const id = await newCourse(page);
  const panel = page.locator('aside[aria-label="Block settings"]');
  await panel.locator('input[aria-label="Upload narration audio"]').setInputFiles({ name: "voice.wav", mimeType: "audio/wav", buffer: wav() });
  await expect(panel.getByLabel("Narration preview")).toBeVisible();
  await expect(panel.getByText("Add a transcript so everyone can follow")).toBeVisible();
  await panel.getByLabel("Transcript").fill("Welcome.\n\nLet's begin.");
  await panel.getByLabel("Transcript").blur();
  await panel.getByRole("radio", { name: "Player above" }).click();
  await expect.poll(async () => (await narrationOf(page, id))?.transcript).toBe("<p>Welcome.</p><p>Let's begin.</p>");
  const n = (await narrationOf(page, id))!;
  expect(n).toMatchObject({ position: "top", source: "upload" });
  expect(n.src).toMatch(/^\/assets\/[a-z0-9]+\.wav$/);
  // The canvas shows the learner's player.
  await expect(page.locator(".ed-block").first().locator(".cf-narration")).toHaveAttribute("data-position", "top");

  await page.waitForTimeout(300);
  const axe = await settled(() => new AxeBuilder({ page }).include('aside[aria-label="Block settings"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  await panel.getByRole("button", { name: "Remove" }).click();
  await expect.poll(async () => await narrationOf(page, id)).toBeUndefined();
});

test("record narration with the microphone", async ({ page }) => {
  test.skip(!chromium, "needs Chromium's stand-in microphone");
  const id = await newCourse(page);
  const panel = page.locator('aside[aria-label="Block settings"]');
  await panel.getByRole("button", { name: "Record" }).click();
  await panel.getByRole("button", { name: "Start recording" }).click();
  await expect(panel.getByRole("status")).toHaveText("Recording…");
  await page.waitForTimeout(1500);
  await panel.getByRole("button", { name: /^Stop/ }).click();
  await expect(panel.getByLabel("Your recording")).toBeVisible();
  await panel.getByRole("button", { name: "Use recording" }).click();
  await expect.poll(async () => (await narrationOf(page, id))?.source).toBe("record");
  expect((await narrationOf(page, id))!.src).toMatch(/^\/assets\/[a-z0-9]+\.(weba|m4a|ogg)$/);
});

test("create narration with an AI voice (server with TTS_BASE_URL)", async ({ page }) => {
  const id = await newCourse(page);
  const status = await (await page.request.get(`/api/courses/${id}/narration`)).json();
  test.skip(!status.enabled, "No text-to-speech service configured for this server");
  const panel = page.locator('aside[aria-label="Block settings"]');
  await panel.getByRole("button", { name: "AI voice" }).click();
  const script = panel.getByLabel("Script");
  // The block's own text is the starting script.
  await expect(script).toHaveValue(/Start writing here/);
  await script.fill("Hello from an AI voice.");
  await panel.getByRole("combobox", { name: "Voice" }).selectOption(status.voices[1] ?? status.voices[0]);
  await panel.getByRole("button", { name: "Create narration" }).click();
  await expect.poll(async () => (await narrationOf(page, id))?.source).toBe("ai");
  const n = (await narrationOf(page, id))!;
  expect(n).toMatchObject({ transcript: "<p>Hello from an AI voice.</p>", voice: status.voices[1] ?? status.voices[0] });
  expect(n.src).toMatch(/^\/assets\/[a-z0-9]+\.mp3$/);
});
