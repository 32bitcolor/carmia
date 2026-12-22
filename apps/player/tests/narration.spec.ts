import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Block narration (Rise's block audio): a compact player above or below a block, and on
// individual accordion/tab/process items. Keyboard-operable, transcript toggles, one plays
// at a time, and AA in light and dark.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Two seconds of silence as a WAV file. */
function wav(seconds = 2, rate = 8000) {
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

const course = {
  id: "narration",
  title: "Narration",
  lessons: [
    {
      id: "l1",
      title: "Listen in",
      blocks: [
        { id: "t1", type: "text", variant: "heading-paragraph", narration: { src: "/_test/a.wav", position: "top", transcript: "<p>Welcome to the lesson.</p>" }, content: { heading: "Narrated text", body: "<p>Welcome to the lesson.</p>" } },
        { id: "t2", type: "statement", variant: "bold", narration: { src: "/_test/b.wav" }, content: { text: "<p>Say it out loud.</p>" } },
        {
          id: "a1",
          type: "accordion",
          variant: "default",
          content: {
            items: [
              { id: "p1", title: "Plain panel", body: "<p>No audio here.</p>" },
              { id: "p2", title: "Narrated panel", body: "<p>This panel has audio.</p>", narration: { src: "/_test/a.wav", transcript: "<p>This panel has audio.</p>" } },
            ],
          },
        },
      ],
    },
  ],
};

async function open(page: Page, dark = false) {
  await page.route((u) => u.pathname === "/_test/narration.json", (r) => r.fulfill({ json: course }));
  await page.route((u) => u.pathname.endsWith(".wav"), (r) => r.fulfill({ body: wav(), contentType: "audio/wav" }));
  await page.addInitScript((d) => localStorage.setItem("cf:narration:dark", String(d)), dark);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("about:blank");
  await page.goto("/?src=/_test/narration.json#/lesson/l1");
  await page.locator(".cf-narration__bar").first().waitFor();
}

test("block narration: player above or below, transcript toggle, keyboard", async ({ page }) => {
  await open(page);
  const first = page.locator("#block-t1 .cf-narration");
  await expect(first).toHaveAttribute("data-position", "top");
  // Above the text: the player comes before the heading in the block.
  const order = await page.locator("#block-t1").evaluate((b) => {
    const n = b.querySelector(".cf-narration")!;
    const h = b.querySelector("h2, h3")!;
    return n.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING ? "player-first" : "heading-first";
  });
  expect(order).toBe("player-first");
  await expect(page.locator("#block-t2 .cf-narration")).toHaveAttribute("data-position", "bottom");

  // Transcript: hidden until asked for; the button says what it does.
  const toggle = first.getByRole("button", { name: "Show transcript" });
  await expect(first.locator(".cf-narration__transcript")).toBeHidden();
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(first.locator(".cf-narration__transcript")).toBeVisible();
  await expect(first.getByRole("button", { name: "Hide transcript" })).toHaveAttribute("aria-expanded", "true");
  // No transcript, no transcript button.
  await expect(page.locator("#block-t2").getByRole("button", { name: /transcript/ })).toHaveCount(0);

  // Play with the keyboard; starting another narration pauses the first.
  const play1 = first.getByRole("button", { name: /^Play Text narration/ });
  await play1.focus();
  await page.keyboard.press("Enter");
  await expect(first.getByRole("button", { name: /^Pause Text narration/ })).toBeVisible();
  await page.locator("#block-t2").getByRole("button", { name: /^Play / }).click();
  await expect(first.getByRole("button", { name: /^Play Text narration/ })).toBeVisible();
  await expect(page.locator("#block-t2").getByRole("button", { name: /^Pause / })).toBeVisible();
  // Speed cycles.
  await page.locator("#block-t2").getByRole("button", { name: /Playback speed 1×/ }).click();
  await expect(page.locator("#block-t2").getByRole("button", { name: /Playback speed 1.25×/ })).toBeVisible();
});

test("item narration appears inside its accordion panel", async ({ page }) => {
  await open(page);
  const acc = page.locator("#block-a1");
  await acc.getByRole("button", { name: "Plain panel" }).click();
  await expect(acc.locator(".cf-narration")).toHaveCount(0);
  await acc.getByRole("button", { name: "Narrated panel" }).click();
  await expect(acc.locator(".cf-narration")).toHaveCount(1);
  await expect(acc.getByRole("button", { name: /^Play Narrated panel narration/ })).toBeVisible();
});

for (const dark of [false, true])
  test(`narration is AA (${dark ? "dark" : "light"})`, async ({ page }) => {
    await open(page, dark);
    await page.locator("#block-t1").getByRole("button", { name: "Show transcript" }).click();
    await page.locator("#block-a1").getByRole("button", { name: "Narrated panel" }).click();
    await page.waitForTimeout(400);
    const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).analyze());
    expect(r.violations.map((v) => `${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
