import AxeBuilder from "@axe-core/playwright";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { settled } from "./steady.ts";

// Rise-style access: private courses, sharing with people (edit / view), team
// folders, organization-wide visibility, shortcuts, and the same rules for AI
// assistants (MCP). Three new members: two editors and a viewer.
const stamp = Date.now().toString(36);
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
async function scan(page: Page, label: string, include: string) {
  await page.waitForTimeout(450); // let the dialog finish fading in
  const r = await settled(() => new AxeBuilder({ page }).withTags(TAGS).include(include).analyze());
  expect.soft(r.violations.map((v) => `${label}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

async function signIn(browser: Browser, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 950 }, reducedMotion: "reduce" })).newPage();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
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
async function createCourse(page: Page, title: string, folderId?: string) {
  await page.goto(folderId ? `/?folder=${folderId}` : "/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", title);
  await page.click("button:has-text('Create course')");
  await page.waitForURL(/\/courses\//);
  return page.url().split("/courses/")[1]!.split("?")[0]!;
}
/** Can this page's user open the course? (the editor page, the collab token, the comments API) */
async function access(page: Page, id: string) {
  const token = await page.request.get(`/api/courses/${id}/token`);
  if (token.status() === 404) return "none";
  return (await token.json()).level as string;
}
async function cardMenu(page: Page, title: string) {
  await page.getByRole("button", { name: `Actions for ${title}` }).click();
}
async function mcpFor(page: Page) {
  await page.goto("/settings/connections");
  await page.fill("#t-name", `Sharing test ${stamp}`);
  await page.click("button:has-text('Create token')");
  const token = (await page.locator('[role="status"] code').first().textContent())!;
  const client = new Client({ name: "sharing-test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] };
    return { error: !!r.isError, text: r.content.map((c) => c.text).join("\n") };
  };
  return { call, close: () => client.close() };
}

test("private courses, sharing, team folders, organization visibility, shortcuts and AI access", async ({ browser }) => {
  test.setTimeout(240_000);
  const owner = await signIn(browser, "owner@courseforge.local", "dev-password-123");
  // Private by default (Admin → Settings → Sharing).
  await owner.goto("/admin/settings");
  await expect(owner.getByLabel("New courses are private")).toBeChecked();
  const adaPass = await addMember(owner, `Ada ${stamp}`, `ada-${stamp}@example.com`, "EDITOR");
  const boPass = await addMember(owner, `Bo ${stamp}`, `bo-${stamp}@example.com`, "EDITOR");
  const viPass = await addMember(owner, `Vi ${stamp}`, `vi-${stamp}@example.com`, "VIEWER");
  const ada = await signIn(browser, `ada-${stamp}@example.com`, adaPass);
  const bo = await signIn(browser, `bo-${stamp}@example.com`, boPass);
  const vi = await signIn(browser, `vi-${stamp}@example.com`, viPass);

  // 1. A new course is private to its author.
  const title = `Private plan ${stamp}`;
  const id = await createCourse(ada, title);
  expect(await access(ada, id)).toBe("manage");
  expect(await access(bo, id)).toBe("none");
  expect(await access(vi, id)).toBe("none");
  expect((await bo.goto(`/courses/${id}`))!.status()).toBe(404);
  expect((await bo.request.get(`/api/courses/${id}/comments`)).status()).toBe(404);
  expect((await bo.request.get(`/api/courses/${id}/export?format=json`)).status()).toBe(404);
  await bo.goto(`/?q=${stamp}`);
  await expect(bo.getByText(title)).toHaveCount(0);
  // Organization owners can open it (and manage it), but it isn't listed in their library.
  expect(await access(owner, id)).toBe("manage");
  await owner.goto(`/?q=${encodeURIComponent(title)}`);
  await expect(owner.getByRole("heading", { name: title })).toHaveCount(0);

  // 2. Share with Bo (view), from the card menu; it shows in Bo's "Shared with me" and opens read-only.
  await ada.goto("/?tab=mine");
  await cardMenu(ada, title);
  await ada.getByRole("button", { name: "Share…" }).click();
  const dialog = ada.getByRole("dialog", { name: `Share “${title}”` });
  await dialog.getByLabel("Add people").selectOption({ label: `Bo ${stamp} (bo-${stamp}@example.com)` });
  await dialog.getByLabel("Access for the new person").selectOption("VIEW");
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect(dialog.getByLabel(`Access for Bo ${stamp}`)).toHaveValue("VIEW");
  await scan(ada, "share dialog", '[role="dialog"]');
  expect(await access(bo, id)).toBe("view");
  await bo.goto("/?tab=shared");
  await expect(bo.getByRole("heading", { name: title })).toBeVisible();
  await bo.goto(`/courses/${id}`);
  await expect(bo.getByText("View only")).toBeVisible();
  // 3. Upgrade to edit.
  await dialog.getByLabel(`Access for Bo ${stamp}`).selectOption("EDIT");
  await expect.poll(() => access(bo, id)).toBe("edit");
  // A Viewer can't be given edit: their role caps it.
  await dialog.getByLabel("Add people").selectOption({ label: `Vi ${stamp} (vi-${stamp}@example.com)` });
  await dialog.getByLabel("Access for the new person").selectOption("EDIT");
  await expect(dialog.getByText("they'll be able to view it but not edit")).toBeVisible();
  await dialog.getByRole("button", { name: "Share", exact: true }).click();
  await expect.poll(() => access(vi, id)).toBe("view");
  await dialog.getByLabel(`Access for Vi ${stamp}`).selectOption("REMOVE");
  await expect.poll(() => access(vi, id)).toBe("none");
  // Only the owner manages sharing: Bo (an editor on it) sees who has access but can't change it.
  await bo.goto(`/?tab=shared&q=${stamp}`);
  await cardMenu(bo, title);
  await bo.getByRole("button", { name: "Who has access" }).click();
  await expect(bo.getByText("Only the course's owner (or an organization owner) can change")).toBeVisible();
  await bo.keyboard.press("Escape");
  await ada.keyboard.press("Escape");

  // 4. Team folder: Ada creates it, adds Vi (edit, capped to view) and moves a course in.
  await ada.waitForTimeout(500); // (in Firefox, Escape also stops a page that is loading)
  await ada.goto("/?tab=team");
  await ada.getByRole("button", { name: "New team folder" }).click();
  await ada.getByLabel("Folder name").fill(`Team ${stamp}`);
  await scan(ada, "new folder dialog", '[role="dialog"]');
  await ada.getByRole("button", { name: "Create folder" }).click();
  await ada.waitForURL(/folder=/);
  const folderId = new URL(ada.url()).searchParams.get("folder")!;
  await ada.getByRole("button", { name: "Share", exact: true }).click();
  const fd = ada.getByRole("dialog", { name: `Share “Team ${stamp}”` });
  await fd.getByLabel("Add a member").selectOption({ label: `Vi ${stamp} (vi-${stamp}@example.com)` });
  await fd.getByRole("button", { name: "Add" }).click();
  await scan(ada, "folder share dialog", '[role="dialog"]');
  await fd.getByRole("button", { name: "Save" }).click();
  await expect(fd).toBeHidden();
  const teamTitle = `Team course ${stamp}`;
  const teamId = await createCourse(ada, teamTitle, folderId); // created inside the folder
  expect(await access(vi, teamId)).toBe("view");
  expect(await access(bo, teamId)).toBe("none");
  await vi.goto("/?tab=team");
  await vi.getByRole("link", { name: new RegExp(`Team ${stamp}`) }).click();
  await expect(vi.getByRole("heading", { name: teamTitle })).toBeVisible();
  // Move the private course in too, via Move to…; then out again.
  await ada.goto(`/?tab=mine&q=${encodeURIComponent(title)}`);
  await cardMenu(ada, title);
  await ada.getByRole("button", { name: "Move to…" }).click();
  await ada.getByRole("radio", { name: `Team ${stamp}` }).check();
  await scan(ada, "move dialog", '[role="dialog"]');
  await ada.getByRole("button", { name: "Move here" }).click();
  await expect.poll(() => access(vi, id)).toBe("view");

  // 5. Everyone in the organization.
  const orgTitle = `Open handbook ${stamp}`;
  const orgId = await createCourse(ada, orgTitle);
  expect(await access(bo, orgId)).toBe("none");
  await ada.goto(`/courses/${orgId}`);
  await ada.getByRole("button", { name: "Collaborate" }).click();
  await ada.getByRole("combobox", { name: "General access" }).selectOption("ORG");
  await expect(ada.getByText("Editors can edit it and Viewers can view it.")).toBeVisible();
  expect(await access(bo, orgId)).toBe("edit");
  expect(await access(vi, orgId)).toBe("view");
  await ada.keyboard.press("Escape");

  // 6. Shortcuts: Bo stars a course; it's in the Shortcuts tab and the sidebar.
  await bo.goto(`/?q=${encodeURIComponent(orgTitle)}`);
  await bo.getByRole("button", { name: `Add ${orgTitle} to shortcuts` }).click();
  // The star is enabled again once the list has reloaded. Leaving before that makes WebKit drop the reload, and Next.js answers by opening this page again.
  await expect(bo.getByRole("button", { name: `Remove ${orgTitle} from shortcuts` })).toBeEnabled();
  await bo.goto("/?tab=shortcuts");
  await expect(bo.getByRole("heading", { name: orgTitle })).toBeVisible();
  await expect(bo.getByRole("list", { name: "Shortcuts" }).getByRole("link", { name: orgTitle })).toBeVisible();

  // 7. AI assistants follow the same rules.
  const priv = await createCourse(ada, `Secret draft ${stamp}`);
  const boAi = await mcpFor(bo);
  const listed = await boAi.call("list_courses");
  expect(listed.text).toContain(orgTitle);
  expect(listed.text).not.toContain(`Secret draft ${stamp}`);
  expect((await boAi.call("get_course", { course_id: priv })).text).toMatch(/No course with id/);
  expect((await boAi.call("add_lesson", { course_id: priv, title: "Sneaky" })).error).toBe(true);
  expect((await boAi.call("get_course", { course_id: orgId })).error).toBe(false);
  expect((await boAi.call("delete_course", { course_id: orgId, confirm_title: orgTitle })).text).toMatch(/Only the course's owner/);
  await boAi.close();

  // 8. Deleting a team folder keeps its courses: they go back to their owner, and members lose access.
  await ada.goto(`/?folder=${folderId}`);
  await ada.getByRole("button", { name: "Delete" }).click();
  await ada.getByRole("button", { name: "Delete folder" }).click();
  await ada.waitForURL((u) => !u.search.includes(folderId));
  expect(await access(vi, teamId)).toBe("none");
  expect(await access(ada, teamId)).toBe("manage");
  await ada.goto(`/?tab=mine&q=${stamp}`);
  await expect(ada.getByRole("heading", { name: teamTitle })).toBeVisible();
});
