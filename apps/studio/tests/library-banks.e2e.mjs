// Shared question library: banks live in the organization's library; courses hold a linked copy
// they update when they choose. Needs studio :3100 + collab :3200.
// Usage: node tests/library-banks.e2e.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
let pass = 0, fail = 0;
const check = (ok, msg, x = "") => (ok ? (pass++, console.log("✓", msg)) : (fail++, console.log("✗", msg, x)));
const seen = (loc, ms = 10000) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true).catch(() => false);

const b = await browserType.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on("dialog", (d) => d.accept());
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
const tokenName = `Library e2e ${Date.now().toString(36)}`; // unique: the test server is shared
await page.fill("#t-name", tokenName);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "lib-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const raw = async (name, args = {}) => client.callTool({ name, arguments: args });
const call = async (name, args = {}) => {
  const r = await raw(name, args);
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};
const mc = (q) => ({ kind: "single", question: `<p>${q}</p>`, choices: [{ text: "Right", correct: true }, { text: "Wrong", correct: false }].map((c, i) => ({ id: `c${i}`, text: `<p>${c.text}</p>`, correct: c.correct })) });

const tag = `lib${Date.now().toString(36)}`;
const courses = [];
const titles = new Map();
const mkCourse = async (title) => {
  const c = await call("create_course", { title: `${tag} ${title}`, lessons: [{ title: "Intro", blocks: [{ type: "text", content: { body: "<p>Hello.</p>" } }] }, { title: "Quiz", type: "quiz", quiz: { passingScore: 80, questions: [] } }] });
  courses.push(c.id);
  titles.set(c.id, `${tag} ${title}`);
  return c;
};

// 1. A bank in the library, over MCP.
const made = await call("create_library_bank", { title: `${tag} Phishing triage`, description: "Red flags and reporting", questions: [mc("Q1"), mc("Q2"), mc("Q3")] });
check(made.version === 1 && made.questions === 3, "create_library_bank → version 1, 3 questions");
const listed = await call("list_library_banks");
check(listed.banks.some((x) => x.id === made.library_bank_id && x.questions === 3), "list_library_banks shows it");

// 2. Two courses use it; quiz draws from the linked copy.
const A = await mkCourse("A"), B = await mkCourse("B");
const useA = await call("use_library_bank", { course_id: A.id, library_bank_id: made.library_bank_id });
check(useA.action === "added" && useA.questions === 3, "use_library_bank adds a linked copy");
const outA = await call("get_course", { course_id: A.id, detail: "outline" });
const bankA = outA.banks.find((x) => x.library_bank_id === made.library_bank_id);
check(bankA?.library_version === 1 && bankA.questions === 3, "the course's bank records its library id and version", JSON.stringify(outA.banks));
await call("update_quiz", { course_id: A.id, lesson_id: outA.lessons.find((l) => l.title === "Quiz").id, settings: { draws: [{ bankId: bankA.id, count: 2 }] } });
check((await call("use_library_bank", { course_id: A.id, library_bank_id: made.library_bank_id })).action === "already current", "using it again is a no-op when current");
const edit = await raw("update_question_bank", { course_id: A.id, bank_id: bankA.id, title: "Hacked" });
check(edit.isError && /linked to the question library/.test(edit.content[0].text), "a linked bank can't be edited inside the course");
await call("use_library_bank", { course_id: B.id, library_bank_id: made.library_bank_id });

// 3. The library moves on; courses keep their copy until they update.
const up = await call("update_library_bank", { library_bank_id: made.library_bank_id, add_questions: [mc("Q4")] });
check(up.version === 2 && up.questions === 4, "update_library_bank → version 2, 4 questions");
const stillA = (await call("get_course", { course_id: A.id, detail: "outline" })).banks[0];
check(stillA.questions === 3 && stillA.library_version === 1, "course A still has version 1 until it updates");

// 4. Course editor: update badge, update, unlink.
await page.goto(`${base}/courses/${A.id}`);
await page.getByRole("button", { name: /Question banks/ }).click();
check(await seen(page.getByText("Update available: version 2")), "banks page shows 'Update available'");
check(await seen(page.getByRole("textbox", { name: "Bank title" }).and(page.locator("[readonly]"))), "a linked bank's title is read-only");
await page.getByRole("button", { name: "Update this course’s copy" }).click();
await page.getByText("Update available: version 2").waitFor({ state: "detached", timeout: 8000 }).catch(() => {});
await page.waitForTimeout(1500);
const afterA = (await call("get_course", { course_id: A.id, detail: "outline" })).banks[0];
check(afterA.questions === 4 && afterA.library_version === 2, "updating pulls version 2 into the course", JSON.stringify(afterA));

await page.goto(`${base}/courses/${B.id}`);
await page.getByRole("button", { name: /Question banks/ }).click();
await page.getByRole("button", { name: "Unlink" }).click();
await page.waitForTimeout(1500);
const afterB = (await call("get_course", { course_id: B.id, detail: "outline" })).banks[0];
check(!afterB.library_bank_id && afterB.questions === 3, "Unlink keeps the questions and drops the link", JSON.stringify(afterB));
check(await seen(page.getByRole("button", { name: "Save to library" })), "an unlinked bank offers 'Save to library'");

// 5. Save a course's own bank to the library, and add one from the library in the editor.
const C = await mkCourse("C");
await call("create_question_bank", { course_id: C.id, title: `${tag} Onboarding`, questions: [mc("O1"), mc("O2")] });
await page.goto(`${base}/courses/${C.id}`);
await page.getByRole("button", { name: /Question banks/ }).click();
await page.getByRole("button", { name: "Save to library" }).click();
check(await seen(page.getByText("From the library")), "Save to library links the course's bank");
const lib2 = await call("list_library_banks");
const onboarding = lib2.banks.find((x) => x.title === `${tag} Onboarding`);
check(onboarding?.questions === 2, "the library now has the saved bank");
await page.getByRole("button", { name: "Add from library" }).click();
const region = page.getByRole("region", { name: "Question library" });
check(await seen(region.getByText(`${tag} Phishing triage`)), "the picker lists library banks");
await region.locator("li", { hasText: `${tag} Phishing triage` }).getByRole("button", { name: "Add" }).click();
await page.waitForTimeout(1500);
const outC = await call("get_course", { course_id: C.id, detail: "outline" });
check(outC.banks.length === 2 && outC.banks.some((x) => x.library_bank_id === made.library_bank_id && x.questions === 4), "Add puts a linked copy of the current version in the course", JSON.stringify(outC.banks));
check(await seen(region.locator("li", { hasText: `${tag} Onboarding` }).getByRole("button", { name: "Added" })), "banks already in the course show 'Added'");

// 6. The library page: list, edit, save, version conflict, delete.
await page.goto(`${base}/banks`);
check(await seen(page.getByRole("link", { name: new RegExp(`${tag} Phishing triage`) })), "/banks lists the bank");
await page.getByRole("link", { name: new RegExp(`${tag} Phishing triage`) }).click();
await page.getByRole("textbox", { name: "Bank title" }).waitFor();
await page.waitForLoadState("networkidle");
await page.getByRole("textbox", { name: "Bank title" }).fill(`${tag} Phishing triage v3`);
await page.getByRole("button", { name: "Save", exact: true }).click();
check(await seen(page.getByRole("button", { name: "Saved" })), "saving the library bank works");
check(await seen(page.getByText(/Version 3 /)), "…and bumps it to version 3");
// Someone else saves first → this page's save is refused, not overwritten.
await call("update_library_bank", { library_bank_id: made.library_bank_id, add_questions: [mc("Q5, added elsewhere")] });
await page.getByRole("textbox", { name: "Bank title" }).fill(`${tag} Phishing triage v3 (mine)`);
await page.getByRole("button", { name: "Save", exact: true }).click();
check(await seen(page.getByRole("alert").filter({ hasText: "Someone else changed this bank" })), "a stale save is refused with a clear message");
const kept = (await call("list_library_banks")).banks.find((x) => x.id === made.library_bank_id);
check(kept.title === `${tag} Phishing triage v3`, "…and the other person's version is kept");
// An invalid question blocks saving.
await page.reload();
await page.getByRole("button", { name: "Single choice" }).last().click();
await page.getByRole("textbox", { name: "Bank title" }).fill("");
check(await seen(page.getByRole("alert").filter({ hasText: "Give the bank a title" })), "an empty title blocks saving");
check(await page.getByRole("button", { name: "Save", exact: true }).isDisabled(), "Save is disabled while something's invalid");

// 7. Delete from the library; courses keep their copy.
await page.reload();
await page.getByRole("button", { name: "Delete from library" }).click();
await page.waitForURL(base + "/banks");
const after = await call("list_library_banks");
check(!after.banks.some((x) => x.id === made.library_bank_id), "deleted from the library");
const keepA = (await call("get_course", { course_id: A.id, detail: "outline" })).banks[0];
check(keepA.questions === 4, "a course that used it keeps its copy");
await page.goto(`${base}/courses/${A.id}`);
await page.getByRole("button", { name: /Question banks/ }).click();
check(await seen(page.getByText("No longer in the library")), "…and says the bank is no longer in the library");

// Clean up.
for (const id of courses) await call("delete_course", { course_id: id, confirm_title: titles.get(id) });
const left = await call("list_library_banks");
for (const x of left.banks.filter((x) => x.title.startsWith(tag))) {
  await page.goto(`${base}/banks/${x.id}`);
  await page.getByRole("button", { name: "Delete from library" }).click();
  await page.waitForURL(base + "/banks");
}
await client.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${tokenName}` }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}` }).waitFor({ state: "detached" });
await b.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
