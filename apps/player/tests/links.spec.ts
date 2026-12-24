import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";

/** A text link to a website opens in a new tab, a window of its own, or the same tab, as its author chose. */
const web = "https://elsewhere.example";
const course = {
  id: "links", title: "Links", cover: { show: false },
  lessons: [{ id: "l1", title: "One", blocks: [
    { id: "b1", type: "text", variant: "heading-paragraph", content: { heading: `See <a href="${web}/heading" data-open="window">the heading</a>`, body: `<p><a href="${web}/usual">usual</a> <a href="${web}/window" data-open="window">window</a> <a href="${web}/same" data-open="same">same</a> <a href="${web}/odd" data-open="_parent" onclick="alert(1)">odd</a> <a href="mailto:a@b.example" data-open="window">mail</a> <a href="javascript:alert(1)" data-open="window">bad</a></p>` } },
  ] }],
};
const SRC = encodeURIComponent("/_test/links.json"); // encoded, so the stand-in course file isn't served as the page
async function open(page: Page) {
  await page.context().route(`${web}/**`, (r) => r.fulfill({ contentType: "text/html", body: `<title>Elsewhere</title><p>Elsewhere ${new URL(r.request().url()).pathname}</p>` }));
  await page.context().route("**/_test/links.json", (r) => r.fulfill({ json: course }));
  await page.goto(`/?src=${SRC}#/lesson/l1`);
  await page.getByRole("link", { name: /^usual/ }).waitFor();
}

test("each opens where it should, and says so to screen readers", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("link", { name: "usual (opens in a new tab)", exact: true })).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("link", { name: "the heading (opens in a new window)", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "same", exact: true })).toHaveAttribute("target", "_top");
  await expect(page.getByRole("link", { name: "odd (opens in a new tab)", exact: true })).not.toHaveAttribute("onclick", /./);
  const mail = page.getByRole("link", { name: "mail", exact: true });
  expect(await mail.getAttribute("target")).toBeNull();
  expect(await mail.getAttribute("data-open")).toBeNull();
  await expect(page.getByRole("link", { name: /^bad/ })).toHaveCount(0);
  for (const a of await page.locator(`a[href^="${web}"]`).all()) await expect(a).toHaveAttribute("rel", "noopener noreferrer");

  const [tab] = await Promise.all([page.waitForEvent("popup"), page.getByRole("link", { name: /^usual/ }).click()]);
  await expect(tab.getByText("Elsewhere /usual")).toBeVisible();
  await tab.close();

  const [win] = await Promise.all([page.context().waitForEvent("page"), page.getByRole("link", { name: /^window/ }).click()]);
  await expect(win.getByText("Elsewhere /window")).toBeVisible();
  expect(await win.evaluate(() => window.opener)).toBeNull(); // the site can't reach back into the course
  await win.close();
  // …and from the keyboard.
  await page.getByRole("link", { name: /^the heading/ }).focus();
  const [again] = await Promise.all([page.context().waitForEvent("page"), page.keyboard.press("Enter")]);
  await expect(again.getByText("Elsewhere /heading")).toBeVisible();
  await again.close();

  await page.getByRole("link", { name: "same", exact: true }).click();
  await expect(page.getByText("Elsewhere /same")).toBeVisible();
  expect(page.context().pages()).toHaveLength(1);
  await page.goBack();
  await expect(page.getByRole("link", { name: /^usual/ })).toBeVisible();
});

test("a window link opens as a window, not a tab", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { (window as { asked?: unknown[] }).asked = []; window.open = (...a: unknown[]) => ((window as unknown as { asked: unknown[] }).asked.push(a), null); });
  await page.getByRole("link", { name: /^window/ }).click();
  const asked = (await page.evaluate(() => (window as unknown as { asked: string[][] }).asked))[0]!;
  expect(asked[0]).toBe(`${web}/window`);
  expect(asked[2]).toMatch(/^popup,noopener,noreferrer,width=\d{3,4},height=\d{3}/);
  // With Ctrl held, the browser does what the reader asked for.
  await page.getByRole("link", { name: /^window/ }).evaluate((a) => { a.addEventListener("click", (e) => e.preventDefault()); a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })); });
  expect(await page.evaluate(() => (window as unknown as { asked: unknown[] }).asked.length)).toBe(1);
});

test("inside an LMS's frame, Same tab leaves the whole page, not a site squeezed into the frame", async ({ page, baseURL }) => {
  await open(page);
  const lms = createServer((_, res) => res.writeHead(200, { "content-type": "text/html" }).end(`<h1>LMS</h1><iframe src="${baseURL}?src=${SRC}#/lesson/l1" width="900" height="700"></iframe>`));
  await new Promise<void>((done) => lms.listen(0, "127.0.0.1", done));
  try {
    await page.goto(`http://127.0.0.1:${(lms.address() as AddressInfo).port}/`);
    await page.frameLocator("iframe").getByRole("link", { name: "same", exact: true }).click();
    await expect(page.getByText("Elsewhere /same")).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  } finally {
    lms.closeAllConnections();
    lms.close();
  }
});
