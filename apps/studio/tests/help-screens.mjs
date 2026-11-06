// Screenshots for the help centre (docs/help → /help/*.png in apps/studio/public/help).
// Builds what it photographs (a sample course, a quiz, a scenario, a glossary), then
// deletes it. Needs studio :3100 + collab :3200 + renderer. Usage: node tests/help-screens.mjs
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = new URL("../public/help/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
const shot = async (name, opts = {}) => {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}${name}.png`, ...opts });
  console.log("✓", name);
};
/** A screenshot of one element, with some breathing room. */
const shotOf = async (name, locator, pad = 24) => {
  await page.waitForTimeout(500);
  const r = await locator.boundingBox();
  await page.screenshot({ path: `${out}${name}.png`, clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.width + pad * 2, height: r.height + pad * 2 } });
  console.log("✓", name);
};
await page.emulateMedia({ reducedMotion: "reduce" });
await page.goto(base + "/login");
await page.fill("#email", "owner@courseforge.local");
await page.fill("#password", "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
await page.fill("#t-name", "Help screenshots");
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "help-screens", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

// Remove what an interrupted earlier run left behind (only this script's own titles).
const TITLES = ["The Art of Giving Feedback", "Information security basics", "Welcome to the team"];
const listed = await call("list_courses");
for (const c of (listed.courses ?? listed)) if (TITLES.includes(c.title)) await call("delete_course", { course_id: c.id, confirm_title: c.title });

// The sample course, via the real "new course" form.
await page.goto(base + "/");
await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "New course" }).click();
  await page.fill("#title", "The Art of Giving Feedback");
await page.locator("label:has(input[name=template][value=sample])").click();
await page.click("button:has-text('Create course')");
await page.waitForURL(/\/courses\//);
const courseId = page.url().split("/courses/")[1];
const img = { src: "/golden/valley.jpg", alt: "Mountains above a lake at dusk" };
await call("update_course", {
  course_id: courseId,
  glossary: [
    { id: "sbi", term: "SBI", definition: "<p>Situation, Behaviour, Impact: a way to structure feedback.</p>" },
    { id: "ff", term: "Feedforward", definition: "<p>Suggestions for the future rather than judgements of the past.</p>" },
  ],
  footnotes: [{ id: "ccl", text: "<p>Center for Creative Leadership.</p>" }],
});
const full = await call("get_course", { course_id: courseId, detail: "full" });
const lesson1 = full.lessons[0].id;
await call("add_lesson", { course_id: courseId, lesson: { title: "Practice conversation", blocks: [] } });
const withScenario = await call("get_course", { course_id: courseId, detail: "full" });
const practice = withScenario.lessons.at(-1).id;
await call("add_blocks", {
  course_id: courseId,
  lesson_id: practice,
  blocks: [
    {
      type: "scenario",
      content: {
        title: "Feedback to Maya",
        variables: [{ id: "trust", name: "Trust", initial: 1, show: true }],
        characters: [{ id: "maya", name: "Maya", role: "Designer", images: { neutral: { src: "/golden/portrait.jpg", alt: "Maya" } } }],
        scenes: [
          { id: "s1", label: "Opening", characterId: "maya", text: "<p>You wanted to talk about the launch?</p>", choices: [{ id: "c1", text: "Can I share what I noticed?", next: "d1", effects: [{ id: "e1", variableId: "trust", value: 2 }] }, { id: "c2", text: "The launch was a mess.", next: "d1", feedback: "<p>That's a judgement, not a behaviour.</p>" }] },
          { id: "d1", label: "Trust check", text: "", routes: [{ id: "r1", variableId: "trust", op: "gte", value: 3, next: "good" }], next: "bad" },
          { id: "good", label: "Good end", characterId: "maya", emotion: "happy", text: "<p>Thanks, that's useful.</p>", ending: "good" },
          { id: "bad", label: "Bad end", characterId: "maya", emotion: "upset", text: "<p>I'd rather not talk about it.</p>", ending: "bad" },
        ],
      },
    },
  ],
});
await call("add_lesson", { course_id: courseId, lesson: { title: "Check your knowledge", type: "quiz", quiz: { passingScore: 80, questions: [
  { kind: "single", question: "<p>Which describes a behaviour?</p>", choices: [{ text: "<p>You interrupted twice</p>", correct: true }, { text: "<p>You were rude</p>" }], feedback: { correct: "<p>Yes: observable.</p>" } },
  { kind: "hotspot", question: "<p>Click the lake.</p>", image: img, regions: [{ label: "The lake", x: 0.1, y: 0.6, w: 0.8, h: 0.3, correct: true }, { label: "The peaks", x: 0.3, y: 0.1, w: 0.4, h: 0.3 }] },
  { kind: "likert", question: "<p>I feel ready to give feedback.</p>", scale: { points: 5, low: "Not at all", high: "Completely" } },
] } } });

// Two more courses so the courses page looks like a real workspace (newest first, so they lead the page).
const extra = [];
for (const [title, cover] of [["Information security basics", "/golden/laptop.jpg"], ["Welcome to the team", "/golden/cafe.jpg"]]) {
  const c = await call("create_course", { title, lessons: [{ title: "Introduction", blocks: [{ type: "text", content: { body: "<p>Welcome.</p>" } }] }] });
  await call("update_course", { course_id: c.id, cover: { image: { src: cover, alt: "" } } });
  extra.push([c.id, title]);
}

// Courses page (collab saves the course list a moment after edits; crop to the first row).
await page.waitForTimeout(4000);
await page.goto(base + "/");
await shot("dashboard", { clip: { x: 0, y: 0, width: 1440, height: 515 } });

// Library with folders: a team folder and a private folder on My courses, one course starred.
const folders = [];
const newFolder = async (tab, label, name) => {
  await page.goto(`${base}/?tab=${tab}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: label }).click();
  await page.getByLabel("Folder name").fill(name);
  await page.getByRole("button", { name: "Create folder" }).click();
  await page.waitForURL(/folder=/);
  folders.push(new URL(page.url()).searchParams.get("folder"));
};
await newFolder("mine", "New folder", "Drafts");
await newFolder("mine", "New folder", "Onboarding refresh");
await newFolder("team", "New team folder", "Customer training");
await page.goto(`${base}/?tab=mine`);
await page.waitForLoadState("networkidle");
await page.getByRole("button", { name: /^Add .* to shortcuts$/ }).first().click();
await page.waitForTimeout(800);
await page.goto(`${base}/?tab=mine`);
await page.waitForLoadState("networkidle");
await shot("library-folders", { clip: { x: 0, y: 0, width: 1440, height: 640 } });
for (const id of folders.reverse()) {
  await page.goto(`${base}/?folder=${id}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete folder" }).click();
  await page.waitForURL((u) => !u.search.includes(id));
}

// Editor, with a block selected (settings panel open).
await page.goto(`${base}/courses/${courseId}`);
await page.locator(".ed-block").nth(1).click();
await shot("editor");
await shot("inspector", { clip: { x: 1060, y: 56, width: 380, height: 760 } });

// Block picker.
await page.keyboard.press("Escape");
await page.getByRole("button", { name: "Add block" }).click();
await page.waitForTimeout(300);
const picker = await page.getByRole("dialog", { name: "Insert block" }).boundingBox();
await shot("block-picker", { clip: { x: picker.x - 20, y: picker.y - 20, width: picker.width + 40, height: picker.height + 40 } });
await page.keyboard.press("Escape");

// Check panel.
await page.getByRole("button", { name: "Check", exact: true }).click();
await shot("check-panel", { clip: { x: 700, y: 0, width: 740, height: 900 } });
await page.getByRole("button", { name: "Check", exact: true }).click();

// Quiz editor.
await page.getByRole("navigation", { name: "Lessons" }).getByText("Check your knowledge").click();
await page.waitForTimeout(400);
await page.getByText("Click the lake.").first().click();
await shot("quiz-editor");

// Scenario map.
await page.getByRole("navigation", { name: "Lessons" }).getByText("Practice conversation").click();
await page.locator(".cf-scenario__stage").first().click();
await page.getByRole("button", { name: "Open scenario map" }).click();
await page.waitForTimeout(800);
await page.locator('.react-flow__node[data-id="s1"]').click();
await shot("scenario-map");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);

// Glossary and notes.
await page.getByRole("button", { name: /Glossary and notes/ }).click();
await shotOf("glossary", page.getByRole("region", { name: "Glossary and footnotes" }));

// Share and export dialogs.
await page.getByRole("button", { name: /Share/ }).click();
await page.waitForTimeout(400);
await shotOf("review-dialog", page.getByRole("dialog").first());
await page.keyboard.press("Escape");
await page.goto(`${base}/courses/${courseId}`);
await page.getByRole("button", { name: /Export/ }).click();
await page.getByRole("menuitem", { name: /LMS package/ }).click();
await page.waitForTimeout(400);
await shotOf("lms-dialog", page.getByRole("dialog").first());

// Brand kits, AI connections, account, admin.
await page.goto(base + "/brand");
const kit = page.locator('a[href^="/brand/"]').first();
if (await kit.count()) {
  await kit.click();
  await page.waitForTimeout(2500);
  await shot("brand-kits");
}
await page.goto(base + "/settings/connections");
await shot("connections");
await page.goto(base + "/settings/account?tab=security");
await shot("account");
await page.goto(base + "/admin/members");
await shot("admin-members");
await page.goto(base + "/admin/settings");
await shot("admin-settings");
await page.goto(base + "/admin/audit");
await shot("admin-audit");

await call("delete_course", { course_id: courseId, confirm_title: "The Art of Giving Feedback" });
for (const [id, title] of extra) await call("delete_course", { course_id: id, confirm_title: title });
await mcp.close();
await b.close();
void lesson1;
