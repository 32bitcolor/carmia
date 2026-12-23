// MCP folder / sharing / library tools (studio :3100, collab :3200). Creates its own
// member, courses and folders (stamped) and deletes what it can. Usage: node tests/library-mcp.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const stamp = Date.now().toString(36);
let pass = 0, failN = 0;
const check = (name, cond, extra = "") => { (cond ? pass++ : failN++); console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : " " + extra}`); };

const browser = await browserType.launch();
async function signIn(email, password) {
  const page = await (await browser.newContext()).newPage();
  await page.goto(base + "/login"); await page.fill("#email", email); await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => u.pathname === "/" || u.pathname.startsWith("/settings/account"));
  if (page.url().includes("/settings/account")) {
    await page.fill("#current", password); await page.fill("#next", password + "-chosen-1"); await page.click("button:has-text('Change password')");
    await page.getByText("Password changed").waitFor();
  }
  return page;
}
async function mcp(page, label) {
  await page.goto(base + "/settings/connections"); await page.fill("#t-name", `${label} ${stamp}`); await page.click("button:has-text('Create token')");
  const token = (await page.locator('[role="status"] code').first().textContent());
  const client = new Client({ name: label, version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  return async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const text = r.content.map((c) => c.text ?? "").join("\n");
    const i = text.search(/[{[]/);
    let data = null; try { data = JSON.parse(text.slice(i)); } catch {}
    return { error: !!r.isError, text, data };
  };
}

const owner = await signIn(process.env.STUDIO_EMAIL ?? "owner@courseforge.local", process.env.STUDIO_PASSWORD ?? "dev-password-123");
// Ada, a second member, is added in Admin > Members (owner-only). Without her, the checks that need a second
// person are skipped and the rest run as the signed-in account.
await owner.goto(base + "/admin/members");
const isOwner = (await owner.locator("#m-name").count()) > 0;
let ada = null, A = null, adaId = null;
if (!isOwner) console.log("- second-member checks (sharing, team folder access, Ada's copy) skipped: the test account is not an owner");
else {
  await owner.fill("#m-name", `Ada ${stamp}`); await owner.fill("#m-email", `ada-${stamp}@example.com`); await owner.selectOption("#m-role", "EDITOR");
  await owner.getByRole("button", { name: "Add", exact: true }).click();
  const adaPass = await owner.locator('[role="status"] code').textContent();
  ada = await signIn(`ada-${stamp}@example.com`, adaPass);
}
const O = await mcp(owner, "owner-lib");
if (ada) A = await mcp(ada, "ada-lib");

const members = await O("list_members");
if (A) {
  adaId = members.data.find((m) => m.email === `ada-${stamp}@example.com`)?.id;
  check("list_members finds the new member", !!adaId);
} else check("list_members lists the organization's members", Array.isArray(members.data) && members.data.length > 0, members.text.slice(0, 200));

// Course + folders
const c = await O("create_course", { title: `Lib MCP ${stamp}`, lessons: [{ title: "One", blocks: [{ type: "text", content: { heading: "Hi", body: "<p>x</p>" } }] }] });
const cid = c.data.id;
const priv = await O("create_folder", { name: `Mine ${stamp}`, kind: "private" });
const team = await O("create_folder", { name: `Team ${stamp}`, kind: "team" });
const sub = await O("create_folder", { name: `Sub ${stamp}`, kind: "private", parent_id: team.data.id });
check("create_folder private / team / subfolder inherits kind", priv.data.kind === "private" && team.data.kind === "team" && sub.data.kind === "team");
const folders = await O("list_folders");
check("list_folders lists them with levels", [priv, team, sub].every((f) => folders.data.some((x) => x.id === f.data.id && x.level === "manage")));

// Move
check("move_course into private folder", !(await O("move_course", { course_id: cid, folder_id: priv.data.id })).error);
check("list_courses shows folder_id + visibility", (await O("list_courses")).data.find((x) => x.id === cid)?.folder_id === priv.data.id);
check("move_course to a nonexistent folder fails", (await O("move_course", { course_id: cid, folder_id: "nope" })).error);
check("move_course back to My courses", !(await O("move_course", { course_id: cid, folder_id: null })).error);

// Course sharing
if (A) {
check("Ada can't see a private course", (await A("get_course_sharing", { course_id: cid })).error);
check("share_course edit", !(await O("share_course", { course_id: cid, user_id: adaId, level: "edit" })).error);
const sh = await O("get_course_sharing", { course_id: cid });
check("get_course_sharing shows Ada at edit", sh.data.shared_with.some((x) => x.user_id === adaId && x.level === "edit") && sh.data.visibility === "private" && sh.data.can_manage);
const asAda = await A("get_course_sharing", { course_id: cid });
check("Ada can read sharing but not manage", !asAda.error && asAda.data.can_manage === false);
check("Ada can't share the course", (await A("share_course", { course_id: cid, user_id: adaId, level: "view" })).error);
check("Ada can't move it", (await A("move_course", { course_id: cid, folder_id: null })).error);
check("Ada can't change visibility", (await A("set_course_visibility", { course_id: cid, visibility: "everyone" })).error);
check("share_course none removes access", !(await O("share_course", { course_id: cid, user_id: adaId, level: "none" })).error && (await A("get_course_sharing", { course_id: cid })).error);
check("set_course_visibility everyone", !(await O("set_course_visibility", { course_id: cid, visibility: "everyone" })).error && !(await A("get_course_sharing", { course_id: cid })).error);
await O("set_course_visibility", { course_id: cid, visibility: "private" });
} else {
  const sh = await O("get_course_sharing", { course_id: cid });
  check("get_course_sharing: private, shared with no one, can manage", !sh.error && sh.data.visibility === "private" && sh.data.shared_with.length === 0 && sh.data.can_manage, sh.text.slice(0, 200));
}

// Folder sharing
const fs0 = await O("get_folder_sharing", { folder_id: sub.data.id });
check("get_folder_sharing resolves a subfolder to its team root", fs0.data.name === `Team ${stamp}` && fs0.data.members.length === 0);
let dup = null; // Ada's copy (with a second account), deleted at the end
if (A) {
check("set_folder_sharing adds Ada", !(await O("set_folder_sharing", { folder_id: team.data.id, everyone: null, members: [{ user_id: adaId, level: "edit" }] })).error);
check("Ada now sees the team folder", (await A("list_folders")).data.some((f) => f.id === team.data.id));
check("Ada can't change folder sharing", (await A("set_folder_sharing", { folder_id: team.data.id, everyone: "edit", members: [] })).error);
check("Ada can't see the owner's private folder", !(await A("list_folders")).data.some((f) => f.id === priv.data.id));
}
check("rename_folder", (await O("rename_folder", { folder_id: team.data.id, name: `Team2 ${stamp}` })).data?.name === `Team2 ${stamp}`);
if (A) {
check("Ada can't rename it", (await A("rename_folder", { folder_id: team.data.id, name: "x" })).error);
// A course in the team folder is editable by Ada
await O("move_course", { course_id: cid, folder_id: team.data.id });
check("a course in the team folder is open to Ada", !(await A("get_course_sharing", { course_id: cid })).error);

// Duplicate, delete, restore
dup = await A("duplicate_course", { course_id: cid });
check("duplicate_course gives Ada a private copy", !dup.error && dup.data.title === `Lib MCP ${stamp} (copy)`);
const dsh = await A("get_course_sharing", { course_id: dup.data.id });
check("the copy is Ada's and private", dsh.data?.owner.name === `Ada ${stamp}` && dsh.data.visibility === "private" && dsh.data.shared_with.length === 0);
check("delete_course (existing tool) then restore_course", !(await O("delete_course", { course_id: cid, confirm_title: `Lib MCP ${stamp}` })).error && !(await O("restore_course", { course_id: cid })).error);
check("Ada can't restore what she doesn't own", (await O("delete_course", { course_id: cid, confirm_title: `Lib MCP ${stamp}` })).error === false && (await A("restore_course", { course_id: cid })).error);
await O("restore_course", { course_id: cid });
} else {
  check("delete_course (existing tool) then restore_course", !(await O("delete_course", { course_id: cid, confirm_title: `Lib MCP ${stamp}` })).error && !(await O("restore_course", { course_id: cid })).error);
  await O("move_course", { course_id: cid, folder_id: team.data.id });
}

// Delete folder: contents move up
const del = await O("delete_folder", { folder_id: team.data.id });
check("delete_folder keeps the course (moves it up to My courses)", !del.error && (await O("list_courses")).data.find((x) => x.id === cid)?.folder_id === null);
check("subfolder promoted to top level", (await O("list_folders")).data.find((f) => f.id === sub.data.id)?.parent_id === null);
await O("delete_folder", { folder_id: sub.data.id }); await O("delete_folder", { folder_id: priv.data.id });
await O("delete_course", { course_id: cid, confirm_title: `Lib MCP ${stamp}` });
if (A && dup?.data) await A("delete_course", { course_id: dup.data.id, confirm_title: dup.data.title });
// Revoke the tokens made for the run.
for (const [page, label] of [[owner, "owner-lib"], [ada, "ada-lib"]]) {
  if (!page) continue;
  await page.goto(base + "/settings/connections");
  await page.getByRole("button", { name: `Revoke ${label} ${stamp}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
  await page.getByRole("button", { name: `Revoke ${label} ${stamp}` }).waitFor({ state: "detached" });
}

console.log(`\n${pass} passed, ${failN} failed`);
await browser.close();
process.exit(failN ? 1 : 0);
