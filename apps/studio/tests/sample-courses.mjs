// Realistic sample courses for a TEST server: long titles, cover pictures, a big gallery, quizzes, a
// microlearning and a Training Deck. Handy for trying things by hand, on a phone above all.
// Running it again adds only what's missing. Usage: node tests/sample-courses.mjs   (STUDIO_URL, STUDIO_EMAIL, STUDIO_PASSWORD)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
if (!/localhost|\/\/test\./.test(base)) throw new Error(`Sample courses are for test servers, not ${base}`);
const browser = await chromium.launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(base + "/login");
await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local");
await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123");
await page.click("button:has-text('Sign in')");
await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections");
const tokenName = `Sample courses ${Date.now().toString(36)}`;
await page.fill("#t-name", tokenName);
await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "sample-courses", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const t = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${t}`);
  try { return JSON.parse(t.slice(t.search(/[[{]/))); } catch { return t; }
};

/** A drawn picture (no stock photos to license): hills under a sun, in the course's colors. */
const art = await ctx.newPage();
async function picture(name, alt, [a, b, c], seed, w = 1600, h = 900) {
  const hill = (y, k, fill) => `<path fill="${fill}" d="M0 ${y} Q ${w * 0.25} ${y - 120 - k * 30} ${w * 0.5} ${y} T ${w} ${y - 40} V ${h} H 0 Z"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${a}"/><circle cx="${200 + ((seed * 317) % (w - 400))}" cy="${180 + ((seed * 83) % 160)}" r="${90 + ((seed * 29) % 60)}" fill="${c}"/>${hill(h * 0.62, seed % 4, b)}<g opacity=".55">${hill(h * 0.78, (seed + 2) % 5, a)}</g>${hill(h * 0.92, (seed + 1) % 3, b)}</svg>`;
  await art.setViewportSize({ width: w, height: h });
  await art.setContent(`<style>*{margin:0}</style>${svg}`);
  const r = await ctx.request.post(`${base}/api/assets?name=${encodeURIComponent(name)}.png`, { headers: { "content-type": "image/png", origin: base }, data: await art.screenshot() });
  if (!r.ok()) throw new Error(`upload: ${r.status()} ${await r.text()}`);
  const { src, width, height } = await r.json();
  return { src, width, height, alt };
}

let n = 0;
const id = () => `s${++n}`;
const p = (t) => `<p>${t}</p>`;
const text = (heading, ...body) => ({ type: "text", variant: "heading-paragraph", content: { heading, body: body.map(p).join("") } });
const list = (heading, items, variant = "bulleted") => ({ type: "list", variant, content: { heading, items: items.map((t) => ({ id: id(), text: p(t) })) } });
const accordion = (heading, items) => ({ type: "accordion", variant: "default", content: { heading, items: items.map(([title, body]) => ({ id: id(), title, body: p(body) })) } });
const process_ = (heading, items) => ({ type: "process", variant: "steps", content: { heading, items: items.map(([title, body]) => ({ id: id(), title, body: p(body) })) } });
const statement = (t) => ({ type: "statement", variant: "bold", content: { text: p(t) } });
const question = (q, choices, feedback) => ({ id: id(), kind: choices.filter((c) => c[1]).length > 1 ? "multiple" : "single", question: p(q), choices: choices.map(([t, correct]) => ({ id: id(), text: p(t), correct: !!correct })), ...(feedback && { feedback: { correct: p(feedback), incorrect: p(feedback) } }) });
const quiz = (title, questions) => ({ title, type: "quiz", quiz: { passingScore: 70, attempts: 3, questions } });
const NAVY = ["#0b2a45", "#12806f", "#ffb454"], PLUM = ["#3b1f4a", "#8a3d6b", "#ffd166"], FOREST = ["#173a2b", "#4d8b57", "#f4d58d"], SLATE = ["#22303c", "#3d6e8c", "#ff8a5c"];

const COURSES = [
  {
    title: "Managing Devices, Users and Conditional Access Policies Across Your Whole Organization",
    description: p("How the help desk at Lakeside Outfitters keeps every laptop, phone and account in good order."),
    art: ["A sunrise over navy and green hills", NAVY, 3],
    lessons: async () => [
      { title: "Why device management matters", section: "Getting started", blocks: [text("One lost laptop", "On a Monday morning a store manager leaves a laptop on the train. What happens next depends on what was set up long before that day.", "This course shows you how to be ready for it."), statement("Set it up once, and a bad day stays a small problem."), list("By the end you can", ["Enroll a new laptop or phone", "Choose the right access policy for a team", "Lock a lost device within minutes"], "checklist")] },
      { title: "Enrolling a new laptop, phone or shared store tablet", blocks: [process_("Enroll a device", [["Check who it's for", "Find the person in the directory before you start."], ["Send the invitation", "They open it on the new device and sign in."], ["Confirm it appears", "The device shows up in the list within a few minutes."]]), accordion("Common questions", [["What if the person has two laptops?", "Enroll both. Each one follows the same policies."], ["Can store tablets be shared?", "Yes. Enroll them to the store, not to a person."], ["What can we see on someone's phone?", "Only the work apps and the device's settings, never personal messages or photos."]])] },
      { title: "Choosing a conditional access policy", section: "Access", blocks: [text("Start with the risk", "Ask what someone could do with the account if it were stolen. The more damage, the stricter the policy."), { type: "knowledge-check", content: question("A cashier only checks their schedule. Which policy fits?", [["Sign in with a password and a second step", true], ["Only from the head office network"], ["No sign-in needed"]], "A second step protects the account without keeping people out of what they need.") }] },
      quiz("Check what you know", [question("Who can enroll a shared store tablet?", [["The store's help desk contact", true], ["Any customer"], ["Nobody: tablets can't be enrolled"]]), question("What should you do first when a laptop is lost?", [["Lock it", true], ["Wait a week"], ["Order a new one"]]), question("Which of these can the help desk see on a phone? Choose all that apply.", [["Work apps", true], ["Device settings", true], ["Personal photos"], ["Private messages"]])]),
    ],
  },
  {
    title: "Welcome to Lakeside Outfitters: Your First Thirty Days in the Store",
    description: p("Everything a new team member needs in their first month."),
    art: ["A plum evening sky over rolling hills", PLUM, 5],
    lessons: async () => [
      { title: "Your first day", blocks: [text("Welcome", "Your store lead meets you at the staff entrance at 9:00. Bring a photo ID and comfortable shoes."), process_("How the day goes", [["9:00 Meet the team", "A tour, your locker and your name badge."], ["10:30 Watch and learn", "Shadow a colleague on the shop floor."], ["2:00 Try the register", "Practice sales, with nothing real charged."]])] },
      { title: "A look around the store: every department in pictures", blocks: [{ type: "gallery", variant: "grid-3", content: { heading: "Departments", items: await Promise.all([]).then(async () => { const names = ["Tents", "Backpacks", "Boots", "Climbing", "Paddling", "Cycling", "Winter coats", "Rain gear", "Camp kitchen", "Lamps", "Maps", "Water bottles", "Kids", "Dogs", "Repairs", "Rentals", "Books", "Gift cards", "Returns", "Stock room", "Staff room", "Loading dock", "Front desk", "Parking"]; const out = []; for (const [i, name] of names.entries()) out.push({ id: id(), image: await picture(`sample-${name}`, `Illustration for the ${name} area`, [NAVY, PLUM, FOREST, SLATE][i % 4], i + 1, 800, 600), caption: name }); return out; }) } }, statement("If you don't know where something is, walk the customer to someone who does.")] },
      quiz("Ready for week two?", [question("Where do you go on your first morning?", [["The staff entrance", true], ["The loading dock"], ["The café"]]), question("A customer asks for something you can't find. What do you do?", [["Take them to a colleague who knows", true], ["Say it isn't sold here"], ["Point at the ceiling signs"]])]),
    ],
  },
  { title: "Lifting Safely", format: "microlearning", description: p("Five minutes on moving heavy boxes without hurting your back."), art: ["Green hills under a pale sun", FOREST, 7], lessons: async () => [{ title: "Lifting safely", blocks: [process_("Before you lift", [["Look", "Is the path clear? Is the box too big for one person?"], ["Bend your knees", "Keep your back straight and the box close."], ["Ask", "Over 40 pounds always takes two people."]]), { type: "knowledge-check", content: question("A box weighs 55 pounds. What now?", [["Ask a colleague to lift it with you", true], ["Lift it quickly"], ["Drag it by one corner"]], "Anything over 40 pounds takes two people.") }] }] },
  { title: "Spring Season Kickoff", format: "deck", description: p("Store leads meeting"), art: ["Slate blue hills with an orange sun", SLATE, 9], lessons: async () => [{ title: "This season", blocks: [{ ...statement("More people outside, for longer."), notes: "Open with last spring's story from the lake store." }, { ...list("Three priorities", ["Repairs in every store", "Rentals on weekends", "Faster returns"]), notes: "Take questions after each one." }, { ...process_("Key dates", [["March 1", "Repair benches arrive"], ["March 15", "Rental training"], ["April 1", "Launch weekend"]]), notes: "Dates are fixed; staffing isn't." }] }] },
  { title: "Datenschutzgrundverordnung und Verbraucherinformationspflichten im Einzelhandel", description: p("Ein Beispielkurs mit sehr langen Wörtern."), art: ["Navy hills at dusk", NAVY, 11], lessons: async () => [{ title: "Kundendatenschutzverantwortung im Verkaufsgespräch", blocks: [text("Warum das wichtig ist", "Kundinnen und Kunden vertrauen uns ihre Daten an. Wir fragen nur nach dem, was wir wirklich brauchen."), list("Merken", ["Nur notwendige Angaben erfassen", "Keine Zettel mit Kundendaten liegen lassen", "Fragen an die Datenschutzbeauftragte weitergeben"])] }] },
];

const have = await call("list_courses", {});
const existing = Array.isArray(have) ? have : have.courses;
for (const c of COURSES) {
  let courseId = existing.find((x) => x.title === c.title)?.id;
  const found = !!courseId;
  if (!found) {
    const cover = await picture(`sample-cover-${c.art[2]}`, ...c.art);
    const made = await call("create_course", { title: c.title, description: c.description, ...(c.format && { format: c.format }), cover: { layout: "split", image: cover }, lessons: await c.lessons() });
    courseId = made.id ?? made.course?.id ?? made.course_id;
    const v = await call("validate_course", { course_id: courseId });
    if (v.counts.error) throw new Error(`${c.title}: ${JSON.stringify(v.issues)}`);
  }
  await call("set_course_visibility", { course_id: courseId, visibility: "everyone" });
  console.log(`${found ? "there" : "made "} ${base}/courses/${courseId}  ${c.title}`);
}
await mcp.close();
await page.goto(base + "/settings/connections");
await page.getByRole("button", { name: `Revoke ${tokenName}`, exact: true }).click().then(() => page.getByRole("dialog").getByRole("button", { name: "Revoke", exact: true }).click());
await page.getByRole("button", { name: `Revoke ${tokenName}`, exact: true }).waitFor({ state: "detached" });
await browser.close();
