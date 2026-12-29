import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { zipSync } from "fflate";
import { makeDocx, makePdf, makeRiseZip, PNG } from "../../../packages/import/src/fixtures/build.ts";
import { settled } from "./steady.ts";

// Bulk import: several files at once (Word, a Rise export with problems, a zip of two more exports,
// a PDF with no text, an old .ppt and a Markdown file) through Import on the course list. The live
// status panel shows each file's stage, warnings (an unsupported block, a missing picture, a duplicate
// title) and errors; an interrupted upload is retried; a waiting file is canceled; "Open all" lists the
// new courses; the panel survives a reload, minimizes, works on a phone, and axe finds nothing.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const run = Date.now().toString(36);

const docx = (title: string) => makeDocx([{ style: "Title", text: title }, { style: "Heading1", text: "Hazards" }, { text: "Spot them early." }, { image: "x", alt: "A warning sign" }, { style: "Heading1", text: "Fire" }, { text: "Get out, stay out." }]);
const rise = (title: string, opts: { problems?: boolean } = {}) =>
  makeRiseZip(
    {
      course: {
        id: "r1",
        title,
        lessons: [
          {
            id: "l1",
            title: "Welcome",
            type: "blocks",
            items: [
              { id: "b1", type: "text", variant: "paragraph", items: [{ id: "i1", paragraph: "<p>Hello from Rise.</p>" }] },
              { id: "b2", type: "image", variant: "centered", items: [{ id: "i2", media: { image: { key: "pic.png" } } }] },
              ...(opts.problems
                ? [
                    { id: "b3", type: "multimedia", variant: "embed", items: [{ id: "i3" }] },
                    { id: "b4", type: "image", variant: "full", items: [{ id: "i4", media: { image: { key: "gone.png" } } }] },
                  ]
                : []),
            ],
          },
        ],
      },
    },
    { "pic.png": PNG },
  );

const file = (name: string, data: Uint8Array) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(data) });

async function signIn(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
  await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
  await page.click("button:has-text('Sign in')");
  await page.waitForURL("/");
  await page.waitForLoadState("networkidle");
}

async function dismissAll(page: Page) {
  const r = await page.request.get("/api/import/batches");
  for (const b of (await r.json()).batches ?? []) await page.request.delete(`/api/import/batches/${b.id}`);
}

const axe = async (page: Page, selector: string) => {
  const r = await settled(() => new AxeBuilder({ page }).include(selector).withTags(TAGS).analyze());
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
};

test("bulk import: live panel, warnings and errors, retry, cancel, open all", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await dismissAll(page);
  const dupTitle = `Bulk ${run}: Safety`;

  // A course with the Word file's title already exists, so the import reports a duplicate.
  await page.reload();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Import courses" });
  await dialog.locator("#import-file").setInputFiles(file("first.docx", docx(dupTitle)));
  await dialog.getByRole("button", { name: "Import", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText(`Imported “${dupTitle}”`, { timeout: 60_000 });
  await expect(dialog).toContainText("From Word: 2 lessons");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("region", { name: /import/i })).toHaveCount(0); // seen in the dialog: not repeated in the panel

  // Hold one upload until it's canceled, and drop another's first upload (it's retried later).
  let dropped = false;
  await page.route("**/api/import/jobs/*/file*", async (route) => {
    const name = new URL(route.request().url()).searchParams.get("name");
    if (name === "slow.md") return new Promise(() => {}); // never answers: canceled from the panel
    if (name === "flaky.docx" && !dropped) return ((dropped = true), route.abort("connectionreset"));
    return route.continue();
  });

  await page.getByRole("button", { name: "Import", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Import courses" });
  await dialog.waitFor();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[role="dialog"]')!).transform === "none");
  expect(await axe(page, '[role="dialog"]'), "axe: import dialog").toEqual([]);
  const bundle = zipSync({ "exports/onboarding.zip": rise(`Bulk ${run}: Onboarding`), "exports/policy.docx": docx(`Bulk ${run}: Policy`), "exports/readme.txt": new TextEncoder().encode("hello") }, { level: 0 });
  await dialog.locator("#import-file").setInputFiles([
    file("safety.docx", docx(dupTitle)),
    file("rise-export.zip", rise(`Bulk ${run}: Rise`, { problems: true })),
    file("team-exports.zip", bundle),
    file("scan.pdf", makePdf([[]])),
    file("old.ppt", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3])),
    file("flaky.docx", docx(`Bulk ${run}: Flaky`)),
    file("slow.md", new TextEncoder().encode(`# Bulk ${run}: Slow\n\n## One\n\nText.`)),
  ]);
  await expect(dialog.getByRole("heading", { name: /Chosen: 7 files/ })).toBeVisible();
  await expect(dialog.getByText(/Old Word and PowerPoint files/)).toBeVisible(); // flagged before sending
  await dialog.getByRole("button", { name: "Import 7 files" }).click();
  await expect(dialog).toBeHidden();

  // The panel: focus moves to its heading; rows show their stages live.
  const panel = page.getByRole("region", { name: /^Importing|imported|Import finished/ });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("heading", { level: 2 })).toBeFocused();
  await expect(panel.getByRole("progressbar", { name: "Overall import progress" })).toBeVisible();
  const row = (name: string | RegExp) => panel.getByRole("listitem").filter({ hasText: name }).first();
  await expect(row("old.ppt")).toContainText("Save the file as .docx or .pptx");

  // Cancel the stuck upload.
  await expect(row("slow.md")).toContainText(/Uploading|Waiting/);
  await row("slow.md").getByRole("button", { name: "Cancel slow.md" }).click();
  await expect(row("slow.md")).toContainText("Canceled");

  // The dropped upload failed with a plain message; retry sends it again.
  await expect(row("flaky.docx")).toContainText(/interrupted/i, { timeout: 30_000 });
  await row("flaky.docx").getByRole("button", { name: "Retry flaky.docx" }).click();
  await expect(row(`Bulk ${run}: Flaky`)).toContainText("From Word: 2 lessons", { timeout: 60_000 });

  // Everything settles.
  await expect(panel.getByRole("heading", { level: 2 })).toHaveText(/Import finished: \d+ failed/, { timeout: 90_000 });
  await expect(row("scan.pdf")).toContainText("no text layer");
  await expect(row("scan.pdf").getByRole("button", { name: "Retry scan.pdf" })).toBeVisible();

  // The zip of exports was unpacked into its courses, and its read-me reported.
  await expect(row("team-exports.zip")).toContainText("Unpacked: 2 course files");
  await expect(row(`Bulk ${run}: Onboarding`)).toContainText("From Rise 360");
  await expect(row(`Bulk ${run}: Policy`)).toContainText("From Word");
  await row("team-exports.zip").getByRole("button", { name: "Show details for team-exports.zip" }).first().click();
  await expect(row("team-exports.zip")).toContainText("readme.txt");

  // Warnings: the Rise export's unsupported block and missing picture; the duplicate title.
  const riseRow = row(`Bulk ${run}: Rise`);
  await expect(riseRow).toContainText(/\d warnings?/);
  await riseRow.getByRole("button", { name: /Show details for rise-export\.zip/ }).click();
  await expect(riseRow.getByRole("heading", { name: "Not imported" })).toBeVisible();
  await expect(riseRow).toContainText(/Multimedia \/ embed/);
  await expect(riseRow.getByRole("heading", { name: "Missing media" })).toBeVisible();
  await expect(riseRow).toContainText(/picture wasn't in the upload/);
  const safety = row(dupTitle);
  await safety.getByRole("button", { name: /Show details for safety\.docx/ }).click();
  await expect(safety.getByRole("heading", { name: "Duplicate title" })).toBeVisible();

  expect(await axe(page, "section[aria-labelledby]"), "axe: status panel").toEqual([]);

  // Retry of a file that fails for good fails again, with the same plain message.
  await row("scan.pdf").getByRole("button", { name: "Retry scan.pdf" }).click();
  await expect(row("scan.pdf")).toContainText("no text layer", { timeout: 30_000 });

  // The status survives a reload (it lives on the server).
  await page.unroute("**/api/import/jobs/*/file*");
  await page.reload();
  await expect(panel).toBeVisible();
  await expect(row(`Bulk ${run}: Onboarding`)).toContainText("From Rise 360");

  // Minimize (Escape too) and expand.
  await panel.getByRole("button", { name: "Minimize import status" }).click();
  const bar = page.getByRole("region", { name: "Import status" });
  await expect(bar.getByRole("button", { expanded: false })).toBeVisible();
  expect(await axe(page, 'section[aria-label="Import status"]'), "axe: minimized panel").toEqual([]);
  await bar.getByRole("button").click();
  await expect(panel.getByRole("button", { name: "Minimize import status" })).toBeVisible();
  await panel.getByRole("button", { name: "Minimize import status" }).focus();
  await page.keyboard.press("Escape");
  await expect(bar.getByRole("button")).toBeFocused();
  await bar.getByRole("button").click();

  // The imported courses: real content, pictures in the media library, in "Open all".
  const batches = (await (await page.request.get("/api/import/batches")).json()).batches;
  const jobs = batches.at(-1).jobs as { title: string; courseId: string; status: string }[];
  const riseJob = jobs.find((j) => j.title === `Bulk ${run}: Rise`)!;
  const course = await (await page.request.get(`/api/courses/${riseJob.courseId}/export?format=json`)).json();
  expect(course.lessons[0].blocks.some((b: { content: { image?: { src: string } } }) => /^\/assets\//.test(b.content.image?.src ?? ""))).toBe(true);
  const done = jobs.filter((j) => j.status === "done" && j.courseId);
  expect(done.length).toBe(5); // safety, rise, onboarding, policy, flaky
  await panel.getByRole("link", { name: `Open all (${done.length})` }).click();
  await page.waitForURL(/\?import=/);
  await expect(page.getByRole("heading", { name: "Imported courses", level: 1 })).toBeVisible();
  for (const j of done) await expect(page.getByRole("link", { name: new RegExp(j.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).first()).toBeVisible();

  // Phone: the panel is a bottom sheet that fits the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
  expect(await axe(page, "section[aria-labelledby]"), "axe: panel on a phone").toEqual([]);
  // The menu opens over the panel, so its last items can be used.
  await page.getByRole("button", { name: "Open menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await menu.getByRole("switch", { name: "Dark mode" }).click({ trial: true });
  await menu.getByRole("link", { name: "Help" }).click({ trial: true });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);

  // Dismiss: gone, and still gone after a reload.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await panel.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(panel).toHaveCount(0);
});

test("bulk import checks permissions and limits", async ({ page }) => {
  await signIn(page);
  // Too many files, a folder the person can't use, signed out.
  let r = await page.request.post("/api/import/batches", { data: { files: Array.from({ length: 101 }, (_, i) => ({ name: `f${i}.md`, size: 10 })) } });
  expect(r.status()).toBe(413);
  r = await page.request.post("/api/import/batches", { data: { files: [{ name: "a.md", size: 10 }], folderId: "no-such-folder" } });
  expect(r.status()).toBe(403);
  r = await page.request.post("/api/import/batches", { data: { files: [{ name: "a.md", size: 10 }, { name: "big.zip", size: 700 * 1024 * 1024 }] } });
  const { batch } = await r.json();
  expect(batch.jobs[1]).toMatchObject({ status: "failed", error: expect.stringContaining("larger than") });
  // Someone else's job can't be touched.
  r = await page.request.post(`/api/import/jobs/not-mine/file`, { data: Buffer.from("# x") });
  expect(r.status()).toBe(404);
  // A zip bomb is refused before it unpacks.
  const bomb = zipSync({ "a.md": new Uint8Array(300 * 1024 * 1024) }, { level: 9 });
  r = await page.request.post("/api/import/batches", { data: { files: [{ name: "bomb.zip", size: bomb.length }] } });
  const b2 = (await r.json()).batch;
  r = await page.request.post(`/api/import/jobs/${b2.jobs[0].id}/file?name=bomb.zip`, { data: Buffer.from(bomb), headers: { "content-type": "application/octet-stream" } });
  expect(r.ok()).toBe(true);
  await expect
    .poll(async () => ((await (await page.request.get(`/api/import/batches/${b2.id}`)).json()).batch.jobs[0] as { error?: string }).error ?? "", { timeout: 30_000 })
    .toContain("zip bomb");
  await page.request.post(`/api/import/jobs/${batch.jobs[0].id}`, { data: { action: "cancel" } });
  await page.request.delete(`/api/import/batches/${batch.id}`);
  await page.request.delete(`/api/import/batches/${b2.id}`);
  const anon = await fetch(`${process.env.STUDIO_URL ?? "http://localhost:3100"}/api/import/batches`);
  expect(anon.status).toBe(401);
});
