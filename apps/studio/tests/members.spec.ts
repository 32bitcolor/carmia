import { expect, test, type Browser, type Page } from "@playwright/test";

// Members + real two-user collaboration: owner adds an editor and a viewer,
// both sign in with their one-time passwords, presence shows real names, the
// viewer can't edit, and removing a member signs them out.
const stamp = Date.now();

// Windows left open would live on through the other files' tests, and show up as "the page" when one of those fails.
test.afterEach(async ({ browser }) => void (await Promise.all(browser.contexts().map((c) => c.close()))));

async function signIn(browser: Browser, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  // New members sign in with a one-time password and must choose their own first.
  await page.waitForURL((u) => u.pathname === "/" || u.pathname.startsWith("/settings/account"));
  if (page.url().includes("/settings/account")) {
    await page.fill("#current", password);
    await page.fill("#next", `${password}-chosen-1`);
    await page.click("button:has-text('Change password')");
    await page.getByText("Password changed").waitFor();
    await page.goto("/");
  }
  return page;
}

async function addMember(owner: Page, name: string, email: string, role: string) {
  await owner.goto("/admin/members");
  await owner.fill("#m-name", name);
  await owner.fill("#m-email", email);
  await owner.selectOption("#m-role", role);
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  const code = owner.locator('[role="status"] code');
  await expect(code).toBeVisible();
  return (await code.textContent())!;
}

test("owner adds members; editor co-edits live; viewer is read-only; removal signs out", async ({ browser }) => {
  const owner = await signIn(browser, "owner@courseforge.local", "dev-password-123");
  const edPass = await addMember(owner, "Eddie Editor", `eddie-${stamp}@example.com`, "EDITOR");
  const viewPass = await addMember(owner, "Vera Viewer", `vera-${stamp}@example.com`, "VIEWER");

  await owner.goto("/");
  await owner.waitForLoadState("networkidle");
  await owner.getByRole("button", { name: "New course" }).click();
  await owner.fill("#title", `Team course ${stamp}`);
  await owner.click("button:has-text('Create course')");
  await owner.waitForURL(/\/courses\//);
  const url = owner.url();
  await owner.waitForSelector(".ed-block");
  // New courses are private: open it to the organization (editors edit, viewers view).
  await owner.getByRole("button", { name: "Collaborate" }).click();
  await owner.getByRole("combobox", { name: "General access" }).selectOption("ORG");
  await expect(owner.getByText("Editors can edit it and Viewers can view it.")).toBeVisible();
  await owner.keyboard.press("Escape");

  const editor = await signIn(browser, `eddie-${stamp}@example.com`, edPass);
  await editor.goto(url);
  await editor.waitForSelector(".ed-block");
  // Presence shows the other person's real name.
  await expect(owner.locator('[role="group"][aria-label$="editor"] span').first()).toHaveAttribute("title", "Eddie Editor");

  // Editor types; owner sees it live.
  const h = editor.locator(".ed-block h2 .cf-rich-edit").first();
  await h.click();
  await editor.keyboard.press("Control+a");
  await editor.keyboard.type("Edited by Eddie");
  await expect(owner.locator(".ed-block h2").first()).toHaveText("Edited by Eddie");

  // Viewer: sees the course, can't edit.
  const viewer = await signIn(browser, `vera-${stamp}@example.com`, viewPass);
  await expect(viewer.locator("#title")).toHaveCount(0); // no "New course" form
  await viewer.goto(url);
  await expect(viewer.getByText("View only")).toBeVisible();
  await expect(viewer.locator(".ed-toolbar")).toHaveCount(0);
  await expect(viewer.locator('[contenteditable]')).toHaveCount(0);
  await expect(viewer.locator("h2").first()).toHaveText("Edited by Eddie");

  // Owner removes the editor; their next request is signed out.
  await owner.goto("/admin/members");
  await remove(owner, "Eddie Editor", `eddie-${stamp}@example.com`);
  await editor.goto("/");
  await expect(editor).toHaveURL(/\/login/);

  // Clean up the viewer too.
  await remove(owner, "Vera Viewer", `vera-${stamp}@example.com`);
});

/** Admin → Members → ⋯ → Remove…, confirmed by typing the email. */
async function remove(owner: Page, name: string, email: string) {
  await owner.locator("tr", { hasText: email }).getByRole("button", { name: `Actions for ${name}` }).click();
  await owner.getByRole("menuitem", { name: "Remove…" }).click();
  await owner.getByLabel("Type their email to confirm").fill(email);
  await owner.click("button:has-text('Remove member')");
  await expect(owner.getByText(email)).toHaveCount(0);
}
