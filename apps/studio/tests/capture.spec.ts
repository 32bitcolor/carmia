import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Screen capture end to end, against the stand-in portal (apps/renderer/test/mock-portal.mjs on
// :4600, with the renderer and studio started with CAPTURE_ALLOW_PRIVATE=1): an owner adds a
// capture profile (two-step sign-in with an authenticator code), an editor captures a screenshot
// into the image library, and recapturing makes version 2. Skipped when the portal isn't running.
const PORTAL = "http://localhost:4600";

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
}

test("capture profile → screenshot → recapture", async ({ page, request }) => {
  test.setTimeout(120_000);
  const up = await request.get(`${PORTAL}/login`).then((r) => r.ok()).catch(() => false);
  test.skip(!up, "The stand-in portal isn't running (node apps/renderer/test/mock-portal.mjs)");
  await request.get(`${PORTAL}/__version?set=1`);
  const stamp = Date.now().toString(36);
  await signIn(page);

  // Owner: add a profile. Credentials are write-only afterwards.
  await page.goto("/admin/capture");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a capture profile" }).click();
  const form = page.getByRole("form", { name: "New capture profile" });
  await form.getByLabel("Name", { exact: true }).fill(`Demo portal ${stamp}`);
  await form.getByLabel("Start address", { exact: true }).fill(`${PORTAL}/app/devices`);
  await form.getByLabel("Allowed domains", { exact: true }).fill("localhost");
  await form.getByLabel("Username or email", { exact: true }).fill("admin@example.test");
  await form.getByLabel("Password", { exact: true }).fill("demo-password");
  await form.getByLabel("Authenticator secret (optional)").fill("JBSWY3DPEHPK3PXP");
  await form.getByRole("button", { name: "Add profile" }).click();
  const saved = page.getByRole("form", { name: `Demo portal ${stamp}` });
  await expect(saved).toBeVisible();
  await expect(saved.getByLabel("Password", { exact: true })).toHaveAttribute("placeholder", "Saved (leave blank to keep)");
  await expect(saved.getByLabel("Password", { exact: true })).toHaveValue("");
  const axe = await settled(() => new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
  expect(axe.violations.map((v) => v.id)).toEqual([]);

  // Images: capture a screenshot with a numbered highlight and a blurred column.
  await page.goto("/images");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New screenshot" }).click();
  const dlg = page.getByRole("dialog", { name: "New screenshot" });
  await dlg.getByLabel("Name", { exact: true }).fill(`Devices ${stamp}`);
  await dlg.getByLabel("App").selectOption({ label: `Demo portal ${stamp}` });
  await dlg.getByLabel("Page (path or full address)").fill("/app/devices");
  await dlg.getByRole("button", { name: "Add a step" }).click();
  await dlg.getByLabel("Step 1 action").selectOption("wait");
  await dlg.getByLabel("Step 1 target").fill("#devices");
  await dlg.getByRole("button", { name: "Add a highlight" }).click();
  await dlg.getByLabel("Highlight 1 target").fill("#add");
  await dlg.getByLabel("Blur (one selector per line)").fill(".who");
  await dlg.getByLabel("Ignore when comparing versions").fill(".clock");
  await dlg.getByLabel("Alt text").fill("The Devices list with Add device highlighted");
  await dlg.getByRole("button", { name: "Capture" }).click();
  await expect(dlg.getByText("Captured and saved to the image library.")).toBeVisible({ timeout: 60_000 });
  const src = await dlg.getByRole("img", { name: "The Devices list with Add device highlighted" }).getAttribute("src");
  expect(src).toMatch(/^\/assets\/[a-f0-9]+\.webp$/);
  const img = await request.get(src!);
  expect(img.headers()["content-type"]).toContain("image/webp");
  await dlg.getByRole("button", { name: "Done" }).click();

  // The library lists it; Recapture (in its details) makes version 2.
  await page.getByRole("button", { name: `Details: Devices ${stamp}` }).click();
  const details = page.getByRole("dialog", { name: `Devices ${stamp}` });
  await expect(details).toContainText("(version 1)");
  await details.getByRole("button", { name: "Recapture" }).click();
  await expect(details).toContainText("(version 2)", { timeout: 60_000 });
  await expect(details.getByRole("img", { name: "Version 1" })).toBeVisible();
  await expect(details.getByRole("img", { name: "Version 2" })).toBeVisible();
  await expect(details.getByText("Not used in any course you can open.")).toBeVisible();
});

test("refresh run: a changed screenshot gets a new version and the course using it is updated for review", async ({ page, request }) => {
  test.setTimeout(180_000);
  const up = await request.get(`${PORTAL}/login`).then((r) => r.ok()).catch(() => false);
  test.skip(!up, "The stand-in portal isn't running (node apps/renderer/test/mock-portal.mjs)");
  await request.get(`${PORTAL}/__version?set=1`);
  const stamp = Date.now().toString(36);
  await signIn(page);

  // A profile (owner) and an MCP connection for the AI assistant's side.
  await page.goto("/admin/capture");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a capture profile" }).click();
  const form = page.getByRole("form", { name: "New capture profile" });
  await form.getByLabel("Name", { exact: true }).fill(`Refresh portal ${stamp}`);
  await form.getByLabel("Start address", { exact: true }).fill(`${PORTAL}/app/devices`);
  await form.getByLabel("Allowed domains", { exact: true }).fill("localhost");
  await form.getByLabel("Username or email", { exact: true }).fill("admin@example.test");
  await form.getByLabel("Password", { exact: true }).fill("demo-password");
  await form.getByLabel("Authenticator secret (optional)").fill("JBSWY3DPEHPK3PXP");
  await form.getByRole("button", { name: "Add profile" }).click();
  await expect(page.getByRole("form", { name: `Refresh portal ${stamp}` })).toBeVisible();
  await page.goto("/settings/connections");
  await page.fill("#t-name", `Capture e2e ${stamp}`);
  await page.click("button:has-text('Create token')");
  const token = (await page.locator('[role="status"] code').first().textContent())!.trim();
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
  const mcp = new Client({ name: "capture-e2e", version: "1.0.0" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(`${new URL(page.url()).origin}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await mcp.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text}`);
    return { json: JSON.parse(text.slice(text.search(/[[{]/))), content: r.content };
  };

  // The assistant finds the app, captures a screenshot (it gets the image back), and puts it in a course.
  const profiles = (await call("list_capture_profiles", {})).json as { id: string; name: string }[];
  const profile = profiles.find((p) => p.name === `Refresh portal ${stamp}`)!;
  const shot = await call("capture_screenshot", { profile_id: profile.id, name: `Devices button ${stamp}`, url: "/app/devices", steps: [{ action: "wait", target: "#devices" }], highlights: [{ target: "#add", numbered: true }], ignore: [".clock"], alt: "The Add device button" });
  expect(shot.content.some((c) => c.type === "image")).toBe(true);
  const v1 = shot.json.src as string;
  const course = (await call("create_course", { title: `Refresh ${stamp}`, lessons: [{ title: "Add a device", blocks: [{ type: "image", variant: "centered", content: { image: { src: v1, alt: "The Add device button" } } }] }] })).json as { id: string };
  const courseId = course.id;
  const courseB = ((await call("create_course", { title: `Refresh B ${stamp}`, lessons: [{ title: "Also uses it", blocks: [{ type: "image", variant: "centered", content: { image: { src: v1, alt: "The Add device button" } } }] }] })).json as { id: string }).id;

  // The app changes (the button's label), and a refresh run for this app finds it.
  await request.get(`${PORTAL}/__version?set=2`);
  try {
    const run = (await call("refresh_screenshots", { profile_id: profile.id })).json as { run_id: string };
    let report: { status: string; screenshots: { status: string; diff: number; to: string }[]; course_updates: { course_id: string; review: string; from: string; to: string }[] } | undefined;
    for (let i = 0; i < 60; i++) {
      report = (await call("get_refresh_report", { run_id: run.run_id })).json;
      if (report!.status !== "running") break;
      await page.waitForTimeout(1000);
    }
    expect(report!.status).toBe("done");
    const changed = report!.screenshots.find((s) => s.status === "changed")!;
    expect(changed.diff).toBeGreaterThan(0.00002);
    expect(report!.course_updates).toEqual(
      expect.arrayContaining([expect.objectContaining({ course_id: courseId, review: "pending", from: v1, to: changed.to }), expect.objectContaining({ course_id: courseB, review: "pending" })]),
    );

    // The course now uses the new version.
    await expect.poll(async () => (await (await page.request.get(`/api/courses/${courseId}/export?format=json`)).json()).lessons[0].blocks[0].content.image.src).toBe(changed.to);

    // The report page shows the run.
    await page.goto(`/images/runs/${run.run_id}`);
    await expect(page.getByRole("heading", { name: "Refresh report" })).toBeVisible();
    await expect(page.getByText(/Changed \(/).first()).toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(`Refresh ${stamp}`) });
    await expect(row).toContainText("Waiting for review");
    await expect(page.getByRole("img", { name: `Devices button ${stamp}: before` })).toBeVisible();
    const axe = await settled(() => new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
    expect(axe.violations.map((v) => v.id)).toEqual([]);

    // Phase 3. The owners are notified, and publishing waits for review.
    await page.goto("/notifications");
    await expect(page.getByRole("link", { name: `1 image updated in “Refresh ${stamp}”` })).toBeVisible();
    const blocked = await page.request.get(`/api/courses/${courseId}/export?format=scorm12`);
    expect(blocked.status()).toBe(409);
    expect((await blocked.json()).error).toMatch(/waiting for review/);
    expect((await call("list_image_reviews", { course_id: courseId })).json[0].updates[0]).toMatchObject({ before: v1, after: changed.to });

    // Course A: open from the notification, revert the update; the old image is back.
    await page.getByRole("link", { name: `1 image updated in “Refresh ${stamp}”` }).click();
    await page.waitForURL(/images=review/);
    const panel = page.getByRole("complementary", { name: "Image updates" });
    await expect(panel.getByRole("img", { name: `Devices button ${stamp}: before` })).toBeVisible();
    await expect(panel.getByRole("img", { name: `Devices button ${stamp}: after` })).toBeVisible();
    const axe2 = await settled(() => new AxeBuilder({ page }).include('aside[aria-label="Image updates"]').withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze());
    expect(axe2.violations.map((v) => v.id)).toEqual([]);
    await panel.getByRole("button", { name: "Revert" }).click();
    await expect(panel.getByText("Reverted")).toBeVisible();
    await expect.poll(async () => (await (await page.request.get(`/api/courses/${courseId}/export?format=json`)).json()).lessons[0].blocks[0].content.image.src).toBe(v1);
    expect((await page.request.get(`/api/courses/${courseId}/export?format=scorm12`)).status()).toBe(200);

    // Course B: the editor's banner, then sign off (keeps the new image); publishing works again.
    await page.goto(`/courses/${courseB}`);
    await page.waitForSelector(".ed-block");
    await page.getByRole("button", { name: "Review images" }).click();
    await page.getByRole("button", { name: /^Sign off/ }).click();
    await expect(page.getByRole("complementary", { name: "Image updates" }).getByRole("status")).toHaveText("Signed off. The course can be published again.");
    expect((await (await page.request.get(`/api/courses/${courseB}/export?format=json`)).json()).lessons[0].blocks[0].content.image.src).toBe(changed.to);
    expect((await page.request.get(`/api/courses/${courseB}/export?format=scorm12`)).status()).toBe(200);
    const final = (await call("get_refresh_report", { run_id: run.run_id })).json as { course_updates: { course_id: string; review: string }[] };
    expect(final.course_updates.find((u) => u.course_id === courseId)!.review).toBe("reverted");
    expect(final.course_updates.find((u) => u.course_id === courseB)!.review).toBe("kept");
  } finally {
    await request.get(`${PORTAL}/__version?set=1`);
    await mcp.close();
  }
});

test("temporary messaging is removed before capturing (and listed)", async ({ page, request }) => {
  test.setTimeout(120_000);
  const up = await request.get(`${PORTAL}/login`).then((r) => r.ok()).catch(() => false);
  test.skip(!up, "The stand-in portal isn't running (node apps/renderer/test/mock-portal.mjs)");
  const stamp = Date.now().toString(36);
  await signIn(page);
  await page.goto("/admin/capture");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Add a capture profile" }).click();
  const form = page.getByRole("form", { name: "New capture profile" });
  await form.getByLabel("Name", { exact: true }).fill(`Cluttered ${stamp}`);
  await form.getByLabel("Start address", { exact: true }).fill(`${PORTAL}/login`);
  await form.getByLabel("Allowed domains", { exact: true }).fill("localhost");
  await form.getByLabel("Username or email", { exact: true }).fill("admin@example.test");
  await form.getByLabel("Password", { exact: true }).fill("demo-password");
  await form.getByLabel("Authenticator secret (optional)").fill("JBSWY3DPEHPK3PXP");
  await expect(form.getByLabel("Remove temporary messaging")).toBeChecked();
  await form.getByLabel("Also hide banners and pop-ups mentioning").fill("Add user");
  await form.getByRole("button", { name: "Add profile" }).click();
  const saved = page.getByRole("form", { name: `Cluttered ${stamp}` });
  await expect(saved.getByLabel("Also hide banners and pop-ups mentioning")).toHaveValue("Add user");

  await page.goto("/images");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New screenshot" }).click();
  const dlg = page.getByRole("dialog", { name: "New screenshot" });
  await dlg.getByLabel("Name", { exact: true }).fill(`Users ${stamp}`);
  await dlg.getByLabel("App").selectOption({ label: `Cluttered ${stamp}` });
  await dlg.getByLabel("Page (path or full address)").fill("/console?clutter=1#/users");
  await dlg.getByLabel("Hide (one selector per line)").fill("nav a[href^='https']");
  await dlg.getByRole("button", { name: "Capture" }).click();
  await expect(dlg.getByText("Captured and saved to the image library.")).toBeVisible({ timeout: 60_000 });
  const removed = dlg.getByText(/^Removed \d+ temporary messages first$/);
  await removed.click();
  const list = dlg.locator("details ul");
  for (const t of ["free trial", "New! Try our reports", "We use cookies", "Saved your preferences", "Welcome to your trial workspace", "Thank you for trying", "macOS devices are not enrolled", "Hidden by rule"]) await expect(list).toContainText(t);

  // Something no rule knows stays, listed with a selector: Hide it and capture again.
  const still = dlg.getByText(/^Still on the page/).locator("..");
  await expect(still).toContainText("Need help? Chat with us");
  await still.getByRole("button", { name: "Hide" }).click();
  await expect(dlg.getByLabel("Hide (one selector per line)")).toHaveValue(/div\.help-launcher/);
  await dlg.getByRole("button", { name: "Capture" }).click();
  await expect(dlg.getByText(/^Removed \d+ temporary messages first$/)).toBeVisible({ timeout: 60_000 });
  await expect(dlg.getByText(/^Still on the page/)).toHaveCount(0);
  // Capturing again updated the same screenshot (version 2), not a copy.
  await dlg.getByRole("button", { name: "Done" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: `Details: Users ${stamp}` })).toHaveCount(1);
  await page.getByRole("button", { name: `Details: Users ${stamp}` }).click();
  await expect(page.getByRole("dialog", { name: `Users ${stamp}` })).toContainText("(version 2)");
});
