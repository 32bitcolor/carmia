// Editing over MCP as an assistant does it: reading only what's needed, single fields and list items, tables, alt
// text for the whole course, glossary and phrases, quiz settings, fonts, the image library, and what each person may do
// (an owner, an editor and a viewer). Everything it creates is deleted. Owner account needed (it adds two members).
// Usage: node tests/mcp-editing.e2e.mjs
import { answerData } from "./mcp-answer.mjs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import sharp from "sharp";
import { browserType } from "./browser.mjs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const run = Date.now().toString(36);
const check = (ok, what, extra = "") => (console.log(`${ok ? "✓" : "✗"} ${what}${ok ? "" : ` ${String(extra).slice(0, 400)}`}`), ok || (process.exitCode = 1));

const browser = await browserType.launch();
async function signIn(email, password) {
  const page = await (await browser.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
  await page.goto(base + "/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL((u) => u.pathname === "/" || u.pathname.startsWith("/settings/account"));
  if (page.url().includes("/settings/account")) {
    await page.fill("#current", password);
    await page.fill("#next", `${password}-chosen-1`);
    await page.click("button:has-text('Change password')");
    await page.getByText("Password changed").waitFor();
  }
  return page;
}
const tokens = [];
async function connect(page, label) {
  const name = `${label} ${run}`;
  await page.goto(base + "/settings/connections");
  await page.fill("#t-name", name);
  await page.click("button:has-text('Create token')");
  const token = await page.locator('[role="status"] code').first().textContent();
  tokens.push([page, name]);
  const client = new Client({ name: label, version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (tool, args = {}) => {
    const r = await client.callTool({ name: tool, arguments: args });
    const text = r.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
    const data = answerData(r.content);
    return { error: !!r.isError, text, data, picture: r.content.find((c) => c.type === "image") };
  };
  call.tools = async () => (await client.listTools()).tools;
  return call;
}
/** Arguments a tool accepts, made from its own input schema, so tools added later are tried too. */
function sample(schema, known) {
  const value = (k, s) => {
    if (k in known) return known[k];
    if (s.default !== undefined) return s.default;
    if (s.enum) return s.enum[0];
    if (s.anyOf) return value(k, s.anyOf[0]);
    if (s.type === "array") return s.minItems ? [value(k, s.items)] : [];
    if (s.type === "object") return Object.fromEntries((s.required ?? []).map((r) => [r, value(r, s.properties[r])]));
    return s.type === "integer" || s.type === "number" ? (s.minimum ?? 0) : s.type === "boolean" ? false : "x";
  };
  return Object.fromEntries((schema.required ?? []).map((k) => [k, value(k, schema.properties[k])]));
}

const ownerPage = await signIn(process.env.STUDIO_EMAIL ?? "owner@courseforge.local", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await ownerPage.goto(base + "/admin/members");
if (!/localhost|127\.0\.0\.1/.test(base) && !(await ownerPage.locator("#m-name").count())) {
  console.log("- skipped: local only (it adds two members, and the test account here is not an owner)");
  await browser.close();
  process.exit(0);
}
const people = {};
for (const role of ["EDITOR", "VIEWER"]) {
  await ownerPage.goto(base + "/admin/members");
  const email = `${role.toLowerCase()}-${run}@example.com`;
  await ownerPage.fill("#m-name", `${role} ${run}`);
  await ownerPage.fill("#m-email", email);
  await ownerPage.selectOption("#m-role", role);
  await ownerPage.getByRole("button", { name: "Add", exact: true }).click();
  people[role] = { email, page: await signIn(email, await ownerPage.locator('[role="status"] code').textContent()) };
}
const O = await connect(ownerPage, "owner-edit");
const E = await connect(people.EDITOR.page, "editor-edit");
const V = await connect(people.VIEWER.page, "viewer-edit");
const made = [];

try {
  const who = await V("get_account");
  check(who.data.role === "viewer" && who.data.can.create_and_edit === false && who.data.organization, "get_account says who you act for and what they may do", who.text);

  // A picture of our own, in the library.
  const png = await sharp({ create: { width: 900, height: 500, channels: 3, background: "#2f5bea" } }).png().toBuffer();
  const up = await ownerPage.request.post(`${base}/api/assets?name=blue-${run}.png`, { data: png, headers: { "content-type": "image/png" } });
  const { src } = await up.json();
  const found = await O("list_images", { query: `blue-${run}` });
  check(found.data.images[0]?.src === src, "list_images finds an upload", found.text);
  const imageId = found.data.images[0]?.id;

  const para = (heading, body) => ({ type: "text", variant: "heading-paragraph", content: { heading, body } });
  const created = await O("create_course", {
    title: `Editing ${run}`,
    lessons: [
      {
        title: "Basics",
        blocks: [
          para("Bonjour", "<p>Report it within 24 hours.</p>"),
          { type: "accordion", content: { items: [{ title: "First", body: "<p>One</p>" }, { title: "Second", body: "<p>Two</p>" }, { title: "Third", body: "<p>Three</p>" }] } },
          { type: "table", content: { caption: "Limits", rows: [{ cells: ["<p>What</p>", "<p>Limit</p>"] }, { cells: ["<p>Gifts</p>", "<p>$50</p>"] }] } },
          { type: "image", content: { image: { src } } },
          { type: "gallery", content: { items: [{ image: { src } }, { image: { src } }] } },
        ],
      },
      { title: "Quiz", type: "quiz", quiz: { questions: [{ kind: "single", question: "<p>How soon?</p>", choices: [{ text: "<p>24 hours</p>", correct: true }, { text: "<p>A week</p>" }] }, { kind: "single", question: "<p>Who?</p>", choices: [{ text: "<p>You</p>", correct: true }, { text: "<p>Nobody</p>" }] }] } },
    ],
  });
  check(!created.error, "create_course", created.text);
  const course_id = created.data.id;
  made.push([course_id, `Editing ${run}`]);
  const [lesson, quiz] = created.data.lessons;
  const [text, acc, table] = lesson.blocks.map((b) => b.id);

  /* ------------------------------------------------- reading only what's needed */
  const part = await O("get_course", { course_id, block_ids: [acc] });
  const items = part.data.blocks[0].content.items;
  check(part.data.blocks.length === 1 && part.data.blocks[0].lesson_id === lesson.id && items.length === 3 && !part.data.lessons, "get_course gives single blocks in full", part.text);
  const q = await O("get_course", { course_id, lesson_id: quiz.id });
  check(q.data.lesson.quiz.questions.length === 2, "and a quiz lesson with its questions");
  check(/Its lessons: /.test((await O("get_course", { course_id, lesson_id: "nope" })).text), "a wrong lesson id lists the right ones");

  /* ------------------------------------------------- single fields, live, with someone typing beside it */
  const editor = await browser.newContext({ storageState: await ownerPage.context().storageState(), viewport: { width: 1500, height: 950 } }).then((c) => c.newPage());
  await editor.goto(`${base}/courses/${course_id}`);
  await editor.waitForSelector(".ed-block");
  const heading = editor.getByText("Bonjour").first();
  await heading.click();
  await editor.keyboard.press("End");
  await editor.keyboard.type(" tous");
  const e1 = await O("edit_content", { course_id, block_id: acc, edits: [{ path: `content.items.${items[1].id}.title`, value: "Second, changed" }, { path: "content.items", action: "insert", at: 0, value: { title: "New first", body: "<p>Zero</p>" } }, { path: `content.items.${items[2].id}`, action: "remove" }] });
  check(!e1.error && e1.data.inserted_ids.length === 1, "edit_content changes, inserts and removes list items", e1.text);
  await editor.getByText("Second, changed").first().waitFor({ timeout: 8000 });
  await editor.keyboard.type(" !");
  await editor.waitForTimeout(700);
  const now = await O("get_course", { course_id, block_ids: [text, acc] });
  check(/Bonjour tous !/.test(now.data.blocks[0].content.heading) && now.data.blocks[1].content.items.map((i) => i.title).join("|") === "New first|First|Second, changed", "both people's changes are there", now.text);
  const bad = await O("edit_content", { course_id, block_id: acc, edits: [{ path: "content.items.0.title", value: "not kept" }, { path: "content.items.0.titel", value: "x" }] });
  check(bad.error && /no field with that name/.test(bad.text) && (await O("get_course", { course_id, block_ids: [acc] })).data.blocks[0].content.items[0].title === "New first", "a misspelled field is refused, and none of that call's edits is kept", bad.text);
  await O("edit_content", { course_id, lesson_id: quiz.id, edits: [{ path: "quiz.questions.1.choices.1.text", value: "<p>Your manager</p>" }] });
  check((await O("get_course", { course_id, lesson_id: quiz.id })).data.lesson.quiz.questions[1].choices[1].text === "<p>Your manager</p>", "edit_content reaches one answer of a quiz question");
  const typo = await O("update_block", { course_id, block_id: acc, content: { headng: "x" }, style: { surface: "subtle" } });
  check(!typo.error && typo.data.ignored_fields.includes("content.headng") && (await O("get_course", { course_id, block_ids: [acc] })).data.blocks[0].style.surface === "subtle", "update_block says which fields it didn't know", typo.text);

  const wrong = await O("add_blocks", { course_id, lesson_id: lesson.id, blocks: [{ type: "accordion", content: { items: Array.from({ length: 30 }, () => ({ title: 5, body: 5 })) } }] });
  check(wrong.error && /^blocks\.0: content\.items\.0\.title/.test(wrong.text), "a long list of mistakes still says what's wrong", wrong.text);

  /* ------------------------------------------------- a lesson that isn't there */
  const gone = await O("delete_lesson", { course_id, lesson_id: "nope" });
  check(gone.error && (await O("get_course", { course_id })).data.lessons.length === 2, "delete_lesson with a wrong id deletes nothing", gone.text);

  /* ------------------------------------------------- tables */
  const t = await O("edit_table", { course_id, block_id: table, edits: [{ action: "insert", what: "column", at: 2 }, { action: "paste", row: 0, column: 2, cells: [["Ask"], ["Ana & Kai"]] }, { action: "insert", what: "row", at: 1 }, { action: "paste", row: 1, column: 0, cells: [["Meals", "<p><strong>$80</strong></p>"]] }] });
  const rows = (await O("get_course", { course_id, block_ids: [table] })).data.blocks[0].content.rows.map((r) => r.cells);
  check(t.data.rows === 3 && t.data.columns === 3 && rows[1][1] === "<p><strong>$80</strong></p>" && rows[2][2] === "<p>Ana &amp; Kai</p>", "edit_table adds a column and a row and fills cells", JSON.stringify(rows));
  check(/Edit 1 \(remove\)/.test((await O("edit_table", { course_id, block_id: table, edits: [{ action: "remove", what: "row", at: 9 }] })).text), "and says which edit didn't fit");

  /* ------------------------------------------------- find, replace, links */
  const hits = await V("find_in_course", { course_id, find: "24 hours" });
  check(hits.error, "someone without access can't search a private course");
  await O("update_block", { course_id, block_id: text, content: { body: '<p>Report it within 24 hours: <a href="https://example.com" data-open="window">how</a>.</p>' } });
  const f = await O("find_in_course", { course_id, find: "24 hours" });
  check(f.data.matches >= 1 && f.data.places[0].block_id === text, "find_in_course gives the block", f.text);
  const fr = await O("find_replace", { course_id, find: "24 hours", replace: "one day", block_ids: [text] });
  const body = (await O("get_course", { course_id, block_ids: [text] })).data.blocks[0].content.body;
  check(fr.data.replacements === 1 && /one day/.test(body) && /data-open="window"/.test(body), "find_replace in one block; a link keeps where it opens", body);
  await editor.waitForFunction(() => document.querySelector('.ed-block a[href="https://example.com"]')?.getAttribute("data-open") === "window", null, { timeout: 8000 });
  check(true, "the link shows in the open editor");

  /* ------------------------------------------------- alt text */
  const alt = await O("get_alt_text", { course_id });
  check(alt.picture && alt.data.need_alt_text === 3 && alt.data.pictures.every((p) => p.picture_id), "get_alt_text shows the pictures that need it", alt.text);
  const one = await O("set_alt_text", { course_id, pictures: [{ picture_id: alt.data.pictures[0].picture_id, alt: "A plain blue sign" }], everywhere: true });
  check(one.data.updated === 3 && one.data.still_need_alt_text === 0, "set_alt_text fills in the same picture everywhere", one.text);
  check((await O("set_alt_text", { course_id, pictures: [{ picture_id: "nope", alt: "x" }] })).error, "a picture that isn't there is an error");

  /* ------------------------------------------------- glossary, footnotes, phrases */
  const g = await O("update_glossary", { course_id, glossary: { upsert: [{ term: "SBI", definition: "<p>Situation, behavior, impact.</p>" }, { id: "gift", term: "Gift", definition: "<p>Anything of value.</p>" }] }, phrases: { upsert: [{ text: "Bonjour", lang: "fr" }] } });
  check(g.data.glossary.length === 2 && g.data.glossary[1].id === "gift" && g.data.phrases[0].lang === "fr", "update_glossary adds terms and a phrase's language", g.text);
  const g2 = await O("update_glossary", { course_id, glossary: { upsert: [{ term: "sbi", definition: "<p>Changed.</p>" }], remove: ["gift"] } });
  check(g2.data.glossary.length === 1 && g2.data.glossary[0].definition === "<p>Changed.</p>" && g2.data.phrases.length === 1, "and changes one entry, leaving the rest", g2.text);
  check(/language code/.test((await O("update_glossary", { course_id, phrases: { upsert: [{ text: "x", lang: "klingonese" }] } })).text), "a made-up language is refused");

  /* ------------------------------------------------- quiz settings, course settings, theme */
  const qs = await O("update_quiz", { course_id, lesson_id: quiz.id, settings: { timeLimit: 10, timerDisplay: "elapsed", moreTime: false } });
  const saved = (await O("get_course", { course_id, lesson_id: quiz.id })).data.lesson.quiz;
  check(!qs.error && saved.timeLimit === 10 && saved.timerDisplay === "elapsed" && saved.moreTime === false, "update_quiz sets the time options");
  check(/The settings: passingScore/.test((await O("update_quiz", { course_id, lesson_id: quiz.id, settings: { passScore: 50 } })).text), "an unknown quiz setting lists the real ones");
  const uc = await O("update_course", { course_id, navigation: { type: "topbar", serch: false } });
  check(uc.data.ignored_fields.includes("navigation.serch"), "update_course says which settings it didn't know", uc.text);
  const fonts = await O("list_fonts", { query: "fraunces" });
  check(fonts.data.built_in.includes("Fraunces"), "list_fonts finds a built-in font", fonts.text);
  await O("set_theme", { course_id, theme: { brand: { headingFont: "Fraunces", neutral: "#777066" } } });
  const theme = (await O("get_course", { course_id })).data.theme;
  check(/Fraunces/.test(theme.brand.headingFont) && theme.brand.headingFallback === "serif" && theme.brand.neutral === "#777066", "set_theme sets a font as the Fonts settings do", JSON.stringify(theme));

  /* ------------------------------------------------- images */
  const look = await V("view_image", { image: imageId });
  check(look.picture && look.data.width === 900 && look.data.used_in.length === 0, "view_image shows a picture, naming only courses the person can open", look.text);
  check((await O("view_image", { image: src })).data.used_in.some((u) => u.course_id === course_id), "and where it's used");
  check((await O("view_image", { image: "/assets/../../../etc/passwd" })).error && (await O("view_image", { image: "https://example.com/x.png" })).error, "view_image reads only the library");
  check((await V("delete_images", { image_ids: [imageId], confirm_count: 1 })).error, "a viewer can't delete images");
  const del = await O("delete_images", { image_ids: [imageId], confirm_count: 1 });
  check(del.data?.deleted === 0 && del.data.kept_in_use === 1, "delete_images keeps what a course uses", del.text);
  const filed = await O("organize_images", { image_ids: [imageId], new_folder: { name: `Folder ${run}` } });
  const renamed = await O("update_image_folder", { folder_id: filed.data.folder_id, name: `Folder two ${run}` });
  check(!renamed.error && (await O("list_image_folders")).data.folders.some((x) => x.name === `Folder two ${run}` && x.images === 1), "update_image_folder renames a folder", renamed.text);
  check((await O("update_image_folder", { folder_id: filed.data.folder_id, delete: true })).data.deleted === filed.data.folder_id, "and deletes it, keeping its images");

  /* ------------------------------------------------- lists */
  const list = await O("list_courses", { query: run, limit: 1 });
  check(list.data.length === 1 && list.data[0].id === course_id && list.data[0].lessons === 2, "list_courses searches", list.text);
  check(!(await V("list_courses", { query: run })).data?.length, "a private course isn't in anyone else's list");
  const folder = await O("create_folder", { name: `F ${run}` });
  check((await E("create_course", { title: "No", folder_id: folder.data.id })).error, "nobody puts courses in someone else's private folder");
  const inside = await O("create_course", { title: `Inside ${run}`, folder_id: folder.data.id });
  made.push([inside.data.id, `Inside ${run}`]);
  check((await O("list_courses", { folder_id: folder.data.id })).data.map((c) => c.id).join() === inside.data.id, "create_course in a folder");
  await O("delete_course", { course_id: inside.data.id, confirm_title: `Inside ${run}` });
  check((await O("list_courses", { view: "deleted", query: `Inside ${run}` })).data[0]?.deleted_at && !(await O("restore_course", { course_id: inside.data.id })).error, "a deleted course can be found and restored");
  await O("delete_folder", { folder_id: folder.data.id });
  check((await E("list_courses", { view: "organization" })).error, "only an owner lists everyone's courses");

  /* ------------------------------------------------- every tool that takes a course, tried on one that isn't theirs */
  const known = { course_id, source_course_id: course_id, target_course_id: course_id, lesson_id: lesson.id, target_lesson_id: lesson.id, block_id: text, block_ids: [text], confirm_title: `Editing ${run}`, target_language: "fr", type: "text", emails: ["a@example.com"], edits: [{ action: "clear", what: "row", at: 0 }] };
  const more = { update_course: { title: "x" }, update_block: { variant: "x" }, edit_content: { block_id: text, edits: [{ path: "content.body", value: "x" }] }, get_analytics: { course_id } };
  const forCourse = (await O.tools()).filter((t) => Object.keys(t.inputSchema.properties ?? {}).some((k) => /course_id$/.test(k)));
  for (const [name, who] of [["an editor", E], ["a viewer", V]]) {
    const through = [];
    for (const t of forCourse) {
      const r = await who(t.name, { ...sample(t.inputSchema, known), ...("course_id" in t.inputSchema.properties && { course_id }), ...more[t.name] });
      // The answer never says the course exists. (list_image_reviews lists nothing for a course that isn't theirs.)
      if (t.name === "list_image_reviews" ? r.data?.length !== 0 : !r.error || !/No course with id|Viewer|can't|Only/.test(r.text)) through.push(`${t.name}: ${r.text.slice(0, 120)}`);
    }
    check(forCourse.length >= 90 && !through.length, `${name} without access gets nothing from any of the ${forCourse.length} tools that take a course`, through.join(" | "));
  }

  /* ------------------------------------------------- what someone with view access gets */
  const members = (await O("list_members")).data;
  const id = (role) => members.find((m) => m.email === people[role].email).id;
  const review = await O("create_review_link", { course_id });
  await O("share_course", { course_id, user_id: id("EDITOR"), level: "view" });
  await O("share_course", { course_id, user_id: id("VIEWER"), level: "view" });
  for (const [name, who] of [["an editor who may only view", E], ["a viewer", V]]) {
    const links = await who("list_review_links", { course_id });
    check(!links.error && links.data[0].id === review.data.id && !links.data[0].url, `${name} sees what the studio shows of review links`, links.text);
    const refused = [
      ["edit_content", { course_id, block_id: acc, edits: [{ path: "content.items.0.title", value: "x" }] }],
      ["edit_table", { course_id, block_id: table, edits: [{ action: "clear", what: "row", at: 0 }] }],
      ["set_alt_text", { course_id, pictures: [{ picture_id: "x", alt: "x" }] }],
      ["update_glossary", { course_id, glossary: { remove: ["sbi"] } }],
      ["update_course", { course_id, title: "x" }],
      ["update_quiz", { course_id, lesson_id: quiz.id, settings: { timeLimit: 1 } }],
      ["set_theme", { course_id, theme: { mode: "dark" } }],
      ["add_source_content", { course_id, name: "x", text: "x" }],
      ["cancel_review_request", { course_id, link_id: review.data.id, request_id: "x" }],
    ];
    const through = [];
    for (const [tool, args] of refused) if (!(await who(tool, args)).error) through.push(tool);
    check(!through.length, `${name} can't change anything`, through.join(", "));
    const reads = [["get_alt_text", { course_id }], ["find_in_course", { course_id, find: "one day" }], ["update_glossary", { course_id }], ["get_course", { course_id, block_ids: [acc] }]];
    const stopped = [];
    for (const [tool, args] of reads) if ((await who(tool, args)).error) stopped.push(tool);
    check(!stopped.length, `${name} can read all of it`, stopped.join(", "));
  }
  const notes = await E("list_notifications");
  check(notes.data.notifications.some((n) => n.kind === "course-shared" && n.url.endsWith(`/courses/${course_id}`)), "list_notifications: a course was shared", notes.text);
  await E("mark_notifications_read");
  check((await E("list_notifications")).data.notifications.length === 0, "mark_notifications_read");

  /* ------------------------------------------------- sources, review requests, live packages, analytics */
  const source = await O("add_source_content", { course_id, name: "Policy", text: "You must report it within 24 hours." });
  check((await O("delete_source_content", { course_id, source_id: source.data.id, confirm_name: "Wrong" })).error && !(await O("delete_source_content", { course_id, source_id: source.data.id, confirm_name: "Policy" })).error, "delete_source_content asks for the name");
  check((await O("add_source_content", { course_id, name: "x.pdf", file_url: "https://127.0.0.1/x.pdf" })).error && (await O("add_source_content", { course_id, name: "x" })).error, "add_source_content refuses private addresses, and nothing at all");
  const asked = await O("request_review", { course_id, link_id: review.data.id, emails: [`rev-${run}@example.com`] });
  const req = (await O("list_review_requests", { course_id, link_id: review.data.id })).data[0];
  check(!asked.error && !(await O("cancel_review_request", { course_id, link_id: review.data.id, request_id: req.id })).error && !(await O("list_review_requests", { course_id, link_id: review.data.id })).data.length, "cancel_review_request");
  const pkg = await O("create_live_package", { course_id });
  const pkgs = await O("list_live_packages", { course_id });
  const zip = await fetch(pkgs.data[0].download_url);
  check(zip.status === 200 && !(await E("list_live_packages", { course_id })).data[0].download_url, "a live package's zip can be downloaded again, by people who may edit");
  const an = await O("get_analytics", { course_id });
  check(an.data.deliveries.some((d) => d.link_id === pkg.data.id) && (await E("get_analytics", { presentation_id: "nope" })).error, "get_analytics lists the package", an.text);

  check(/&paper=Letter&/.test((await O("export_course", { course_id, format: "pdf", paper: "Letter" })).data.url), "export_course: a PDF on Letter paper");
  const units = await O("get_translation_units", { course_id, target_language: "fr", include_labels: false, limit: 3 });
  const rest = await O("get_translation_units", { course_id, target_language: "fr", include_labels: false, offset: units.data.next_offset });
  check(units.data.count === 3 && units.data.count + rest.data.count === units.data.total && !rest.data.units.some((u) => units.data.units.some((x) => x.id === u.id)), "get_translation_units in parts", units.text);

  /* ------------------------------------------------- capture collections */
  const col = await O("create_capture_collection", { name: `Screens ${run}` });
  const set = await O("update_capture_collection", { collection_id: col.data.id, screen_size: { width: 1440, height: 900 }, remind_every_days: 60 });
  const colNow = await O("get_capture_collection", { collection_id: col.data.id });
  check(!set.error && colNow.data.screen_size.width === 1440 && colNow.data.remind_every_days === 60 && colNow.data.name === `Screens ${run}`, "update_capture_collection sets the screen size and reminders", set.text);
  check((await O("update_capture_collection", { collection_id: col.data.id, server_recapture: "weekly" })).error, "a schedule needs server recapture and an app");
  check((await V("update_capture_collection", { collection_id: col.data.id, name: "x" })).error, "a viewer can't change a collection");
  check((await O("list_screens_by_age", { collection_id: col.data.id })).data.total === 0, "list_screens_by_age");
  await O("delete_capture_collection", { collection_id: col.data.id, confirm_name: `Screens ${run}` });

  /* ------------------------------------------------- brand kits and the question library */
  const kit = await O("create_brand_kit", { name: `Kit ${run}`, colors: { primary: "#0f766e" } });
  check(/--/.test((await O("get_brand_kit", { kit_id: kit.data.id, format: "css" })).text), "get_brand_kit as CSS variables");
  check((await E("update_brand_kit", { kit_id: kit.data.id, is_default: true })).error, "only an owner chooses the default kit");
  check((await E("delete_brand_kit", { kit_id: kit.data.id, confirm_name: `Kit ${run}` })).error && !(await O("delete_brand_kit", { kit_id: kit.data.id, confirm_name: `Kit ${run}` })).error, "delete_brand_kit: whoever made it, or an owner");
  const bank = await O("create_library_bank", { title: `Bank ${run}`, questions: [{ kind: "reflection", question: "<p>Why?</p>" }] });
  check((await V("get_library_bank", { library_bank_id: bank.data.library_bank_id })).data.questions.length === 1, "get_library_bank gives the questions");
  const used = await O("use_library_bank", { course_id, library_bank_id: bank.data.library_bank_id });
  check(/linked to the question library/.test((await O("edit_content", { course_id, bank_id: used.data.bank_id, edits: [{ path: "title", value: "x" }] })).text), "a linked bank is edited in the library");
  check((await E("delete_library_bank", { library_bank_id: bank.data.library_bank_id, confirm_title: `Bank ${run}` })).error && !(await O("delete_library_bank", { library_bank_id: bank.data.library_bank_id, confirm_title: `Bank ${run}` })).error, "delete_library_bank: whoever made it, or an owner");
  await editor.context().close();
} finally {
  for (const [course_id, confirm_title] of made) await O("delete_course", { course_id, confirm_title });
  for (const [page, name] of tokens) {
    await page.goto(base + "/settings/connections");
    await page.getByRole("button", { name: `Revoke ${name}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click();
    await page.getByRole("button", { name: `Revoke ${name}` }).waitFor({ state: "detached" });
  }
  await browser.close();
}
process.exit(process.exitCode ?? 0);
