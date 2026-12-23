// Scenario 2.0 in the studio (Phase 5 step 3): an agent builds a branching
// scenario with a cast, variables and a decision scene over MCP; an author
// opens the map, connects and creates scenes by dragging, arranges, fixes the
// problems the map flags, and edits a scene in the side panel.
// Needs the studio (STUDIO_URL, default :3100) with its collaboration server. Usage: node tests/scenario.e2e.mjs [outDir]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import AxeBuilder from "@axe-core/playwright";
import { browserType } from "./browser.mjs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = process.argv[2] ?? ".";
const run = Date.now().toString(36);
const TITLE = `Scenario e2e ${run}`;
const TOKEN = `Scenario e2e ${run}`;
const check = (ok, msg) => { console.log(`${ok ? "✓" : "✗"} ${msg}`); if (!ok) process.exitCode = 1; };

const b = await browserType.launch();
const page = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", TOKEN); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const client = new Client({ name: "scenario-e2e", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const scenario = {
  type: "scenario",
  content: {
    title: "Feedback to Maya",
    variables: [{ id: "trust", name: "Trust", initial: 1, show: true }],
    characters: [{ id: "maya", name: "Maya", images: { neutral: { src: "/golden/portrait.jpg", alt: "Maya" } } }],
    scenes: [
      { id: "s1", label: "Opening", characterId: "maya", text: "<p>You wanted to talk?</p>", choices: [{ id: "c1", text: "Share an observation", next: "d1", effects: [{ id: "e1", variableId: "trust", value: 2 }] }, { id: "c2", text: "Criticize", next: "end" }] },
      { id: "d1", label: "Trust check", text: "", routes: [{ id: "r1", variableId: "trust", op: "gte", value: 3, next: "good" }], next: "bad" },
      { id: "good", label: "Good end", text: "<p>Trust: {{Trust}}</p>", ending: "good" },
      { id: "bad", label: "Bad end", text: "<p>No.</p>", ending: "bad" },
      { id: "orphan", label: "Orphan", text: "<p>Lost</p>", choices: [{ id: "c9", text: "Go", next: "good" }] },
    ],
  },
};
const course = await call("create_course", { title: TITLE, lessons: [{ title: "Talk", blocks: [scenario] }] });
const blockId = course.lessons[0].blocks?.[0]?.id ?? (await call("get_course", { course_id: course.id, detail: "full" })).lessons[0].blocks[0].id;
const v = await call("validate_course", { course_id: course.id });
check(v.issues.some((i) => i.code === "scenario-unreachable" && /Orphan/.test(i.message)) && !v.issues.some((i) => i.severity === "error"), `validator: the orphan scene is flagged, nothing else is an error (${v.issues.filter((i) => i.code.startsWith("scenario")).map((i) => i.code).join(", ")})`);

await page.goto(`${base}/courses/${course.id}`);
await page.locator(".cf-scenario__stage").first().click();
await page.getByRole("button", { name: "Open scenario map" }).click();
const map = page.getByRole("dialog", { name: "Scenario map" });
await map.waitFor();
await page.waitForTimeout(600);
check((await map.locator(".react-flow__node").count()) === 5, "map shows all 5 scenes");
check((await map.locator(".react-flow__edge").count()) === 5, `map shows every link (choices, route, fallback): ${await map.locator(".react-flow__edge").count()}`);
check(/1 problem/.test(await map.getByRole("button", { name: /problem/ }).textContent()), "map flags 1 problem (the unreachable scene)");
await page.screenshot({ path: `${out}/scenario-map.png` });
const ax = await new AxeBuilder({ page }).include('[aria-label="Scenario map"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
check(ax.violations.length === 0, `map dialog has no WCAG 2.2 AA violations${ax.violations.length ? `: ${ax.violations.map((x) => `${x.id} (${x.nodes[0]?.target})`).join("; ")}` : ""}`);

// Connect: drag from "Criticize" (currently → end) onto the Bad end scene.
const drag = async (fromSel, to) => {
  const a = await map.locator(fromSel).boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(900);
};
const badBox = await map.locator('.react-flow__node[data-id="bad"]').boundingBox();
await drag('.react-flow__handle[data-handleid="choice:c2"]', { x: badBox.x + 40, y: badBox.y + 20 });
let full = await call("get_course", { course_id: course.id, detail: "full" });
let sc = full.lessons[0].blocks[0].content;
check(sc.scenes[0].choices[1].next === "bad", `drag a choice onto a scene links it (next=${sc.scenes[0].choices[1].next})`);

// Drop on empty space: a new scene, already linked.
const pane = await map.locator(".react-flow__pane").boundingBox();
await drag('.react-flow__handle[data-handleid="choice:c9"]', { x: pane.x + pane.width - 160, y: pane.y + pane.height - 120 });
full = await call("get_course", { course_id: course.id, detail: "full" });
sc = full.lessons[0].blocks[0].content;
const created = sc.scenes.find((s) => !["s1", "d1", "good", "bad", "orphan"].includes(s.id));
check(!!created && sc.scenes.find((s) => s.id === "orphan").choices[0].next === created.id, "dropping a link on empty space creates the next scene and links it");

// Fix the orphan: link Opening's first choice... no: make the new scene an ending and connect orphan from the start via the panel.
await map.locator('.react-flow__node[data-id="s1"]').click();
await page.waitForTimeout(300);
check((await map.getByRole("combobox", { name: "Scene" }).inputValue()) === "s1", "clicking a card selects it in the side panel");
await map.getByRole("textbox", { name: "Label" }).fill("The opening");
await page.waitForTimeout(900);
full = await call("get_course", { course_id: course.id, detail: "full" });
check(full.lessons[0].blocks[0].content.scenes[0].label === "The opening", "side panel edits the selected scene");

// Delete the orphan with the panel button; links into it are cleaned up.
await map.getByRole("combobox", { name: "Scene" }).selectOption("orphan");
await map.getByRole("button", { name: "Delete scene" }).click();
await page.waitForTimeout(900);
full = await call("get_course", { course_id: course.id, detail: "full" });
sc = full.lessons[0].blocks[0].content;
check(!sc.scenes.some((s) => s.id === "orphan"), "Delete scene removes it");

// Arrange writes positions for every scene.
await map.getByRole("button", { name: "Arrange" }).click();
await page.waitForTimeout(900);
full = await call("get_course", { course_id: course.id, detail: "full" });
check(full.lessons[0].blocks[0].content.scenes.every((s) => s.pos), "Arrange gives every scene a position");
await page.screenshot({ path: `${out}/scenario-map-after.png` });
const v2 = await call("validate_course", { course_id: course.id });
check(!v2.issues.some((i) => i.severity === "error" && i.code.startsWith("scenario")), `after the edits the scenario validates (${v2.issues.filter((i) => i.code.startsWith("scenario")).map((i) => i.code).join(", ") || "clean"})`);

await page.keyboard.press("Escape");
await page.waitForTimeout(300);
check((await page.getByRole("dialog", { name: "Scenario map" }).count()) === 0, "Escape closes the map");
check((await page.locator(".cf-scenario__stage").count()) === 1, "the scenario block is still there (Delete in the map never deletes the block)");

await call("delete_course", { course_id: course.id, confirm_title: TITLE });
void blockId;
await client.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${TOKEN}`, exact: true }).waitFor({ state: "detached" });
await b.close();
