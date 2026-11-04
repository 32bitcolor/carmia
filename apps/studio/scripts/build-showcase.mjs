// Builds the public showcase course ("Meetings that matter") through a running studio's MCP server,
// so every block goes through the same validation as the editor, then checks it and saves the course
// file to examples/showcase/. Uses only the bundled /golden media.
//   node apps/studio/scripts/build-showcase.mjs     (studio :3100 + collab :3200)
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";

const base = process.env.STUDIO_URL ?? "http://localhost:3100";
const out = new URL("../../../examples/showcase/meetings-that-matter.json", import.meta.url).pathname;
const img = (name, alt) => ({ src: `/golden/${name}`, alt });

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(base + "/login"); await page.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await page.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await page.click("button:has-text('Sign in')"); await page.waitForURL(base + "/");
await page.goto(base + "/settings/connections"); await page.fill("#t-name", "Showcase build"); await page.click("button:has-text('Create token')");
const token = await page.locator('[role="status"] code').first().textContent();
const mcp = new Client({ name: "showcase-build", version: "1.0.0" });
await mcp.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args) => {
  const r = await mcp.callTool({ name, arguments: args });
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${text}`);
  try { return JSON.parse(text.slice(text.search(/[[{]/))); } catch { return text; }
};

const choice = (text, correct = false, feedback) => ({ text: `<p>${text}</p>`, ...(correct && { correct }), ...(feedback && { feedback: `<p>${feedback}</p>` }) });


/** An explorable canvas: select each part of the invitation to see why it's there; finishing all three completes the block. */
function inviteCanvas() {
  const parts = [["outcome", "The outcome", "<p><strong>The outcome.</strong> One sentence on what will be decided, so people can tell if they're needed.</p>"], ["people", "Who and why", "<p><strong>Who and why.</strong> Each person knows their role; optional guests know they can skip.</p>"], ["preread", "The pre-read", "<p><strong>The pre-read.</strong> Linked, with how long it takes, sent a day ahead.</p>"]];
  const v = (k) => `v-${k}`, btn = (k) => `b-${k}`, card = (k) => `c-${k}`;
  return {
    type: "canvas",
    content: {
      title: "Explore a well-planned invitation",
      aspect: "16:9",
      small: "stack",
      variables: parts.map(([k]) => ({ id: v(k), name: k, initial: 0 })),
      elements: [
        { id: "photo", name: "Photo", kind: "image", frame: { x: 0, y: 0, w: 48, h: 100 }, image: img("notes.jpg", "An open notebook beside a laptop"), entrance: { effect: "fade", delay: 0, duration: 0.8 } },
        { id: "heading", name: "Heading", kind: "text", frame: { x: 53, y: 8, w: 44, h: 16 }, text: "<p><strong>What makes a good invitation?</strong></p><p>Select each part to find out.</p>", textSize: "m", entrance: { effect: "rise", delay: 0.2, duration: 0.6 } },
        ...parts.map(([k, label], i) => ({ id: btn(k), name: `Button: ${label}`, kind: "button", frame: { x: 53, y: 30 + i * 14, w: 19, h: 10 }, text: label, shape: "pill", surface: "brand", align: "center", valign: "center", states: { hover: { scale: 1.04 }, visited: { surface: "brand-tint" } }, entrance: { effect: "rise", delay: 0.4 + i * 0.12, duration: 0.5 } })),
        ...parts.map(([k, label, text]) => ({ id: card(k), name: `Card: ${label}`, kind: "shape", frame: { x: 75, y: 30, w: 22, h: 38 }, text, surface: "raised", shadow: true, hidden: true, textSize: "m", align: "start", valign: "center" })),
        { id: "done", name: "Done message", kind: "shape", frame: { x: 53, y: 76, w: 44, h: 14 }, text: "<p>That's everything a good invitation needs.</p>", surface: "brand-tint", hidden: true, textSize: "m", align: "start", valign: "center" },
      ],
      triggers: [
        ...parts.map(([k]) => ({ id: `t-${k}`, on: "click", element: btn(k), actions: [...parts.map(([o]) => ({ do: o === k ? "show" : "hide", target: card(o) })), { do: "set-variable", variableId: v(k), value: 1 }] })),
        { id: "t-done", on: "variable", when: parts.map(([k]) => ({ variableId: v(k), op: "eq", value: 1 })), actions: [{ do: "show", target: "done" }, { do: "complete" }] },
      ],
    },
  };
}

const lessons = [
  {
    title: "Why meetings go wrong",
    blocks: [
      { type: "hero", variant: "full-bleed", content: { eyebrow: "Lesson 1", heading: "Most meetings could be better. Yours can be.", body: "<p>In twenty minutes you'll learn to plan, run and close meetings people are glad they came to.</p>", image: img("valley.jpg", "Mountains above a still lake at dusk") } },
      { type: "text", variant: "heading-paragraph", content: { heading: "The cost nobody counts", body: '<p>A one-hour meeting with eight people isn\'t an hour: it\'s a working day. Managers spend more than half their week in meetings.<a href="#fn:hours">*</a> Yet most meetings start without an <a href="#term:agenda">agenda</a>, wander, and end without anyone owning what happens next.</p><p>The fix isn\'t fewer meetings. It\'s meetings with a <strong>purpose</strong>, the <strong>right people</strong> and a <strong>clear finish</strong>.</p>' } },
      { type: "stats", variant: "cards", content: { items: [
        { value: 23, suffix: " hrs", label: "a week the average manager spends in meetings" },
        { value: 71, suffix: "%", label: "of meetings people describe as unproductive" },
        { value: 8, suffix: "×", label: "the real cost of an hour with eight people in the room" },
      ] } },
      { type: "chart", variant: "column", content: { title: "Where meeting time goes", labels: ["Status updates", "Discussion", "Decisions", "Off topic"], series: [{ name: "Typical meeting (minutes)", values: [22, 18, 6, 14] }, { name: "Well-run meeting (minutes)", values: [5, 20, 15, 2] }], source: "Illustrative figures for a 60-minute meeting" } },
      { type: "image", variant: "image-text", content: { image: img("hero-perspective.jpg", "A person looking out over a wide landscape"), heading: "Start with the view from the end", body: "<p>Before planning a meeting, picture the moment it finishes. What has been decided? Who is doing what next? Work backwards from there.</p>" } },
      { type: "statement", variant: "band", content: { text: "<p>If a meeting has no decision to make, it might be an email.</p>" } },
      { type: "before-after", variant: "slider", content: { before: img("desk.jpg", "A cluttered desk covered in loose papers"), after: img("laptop.jpg", "A clean desk with a laptop and one notebook"), caption: "Drag to compare a meeting without an agenda (before) and with one (after)" } },
      { type: "quote", variant: "large", content: { text: "<p>The most productive meeting I ever ran lasted eleven minutes. Everyone knew why they were there.</p>", name: "Priya Raman", role: "Operations lead" } },
      { type: "knowledge-check", content: { kind: "single", question: "<p>A weekly meeting exists only to share status updates. What's the best fix?</p>", choices: [
        choice("Replace it with a short written update, and meet only when there's something to decide", true),
        choice("Keep it, but make it shorter"),
        choice("Invite fewer people"),
      ], feedback: { correct: "<p>Right. Status travels well in writing; meetings are for discussion and decisions.</p>", incorrect: "<p>Shorter or smaller still spends people's time on something they could read in two minutes.</p>" } } },
    ],
  },
  {
    title: "Before the meeting",
    blocks: [
      { type: "text", variant: "heading-paragraph", content: { heading: "Good meetings are planned meetings", body: "<p>Ten minutes of preparation saves an hour of wandering. Before you send an invitation, answer three questions.</p>" } },
      { type: "cards", variant: "icon", content: { columns: 3, items: [
        { title: "Why are we meeting?", body: "<p>Write the outcome as a sentence: “By the end, we'll have decided…”</p>", icon: "target" },
        { title: "Who needs to be there?", body: "<p>Only people who decide, contribute or must hear it first-hand.</p>", icon: "users" },
        { title: "What do they need first?", body: "<p>Send the reading ahead, so the meeting is for discussion.</p>", icon: "book" },
      ] } },
      { type: "process", variant: "steps", content: { items: [
        { title: "Set the outcome", body: "<p>One sentence: what will be different when the meeting ends?</p>" },
        { title: "Build the agenda", body: "<p>Topics as questions, each with an owner and a time box.</p>" },
        { title: "Invite with purpose", body: "<p>Say why each person is invited. Make others optional.</p>" },
        { title: "Share the pre-read", body: "<p>Send it at least a day ahead, and say how long it takes to read.</p>" },
      ] } },
      { type: "code-snippet", content: { language: "markdown", filename: "agenda-template.md", code: "# Pricing review: decide the Q3 price change\n\n**Outcome:** a decision on the new price, and who tells customers\n\n1. Recap the data (Sam, 5 min)\n2. Options and trade-offs (Ana, 15 min)\n3. Decide (everyone, 10 min)\n4. Owners and next steps (5 min)\n\n**Pre-read:** pricing-options.pdf (6 minutes)" } },
      { type: "list", variant: "checklist", content: { heading: "Your prep checklist", items: [
        { text: "The outcome is written as one sentence" },
        { text: "Every agenda item is a question with an owner and a time" },
        { text: "Everyone invited knows why they're there" },
        { text: "The pre-read went out a day ahead" },
      ] } },
      inviteCanvas(),
      { type: "divider", variant: "numbered", content: {} },
      { type: "math", variant: "display", content: { latex: "\\text{Cost} = \\text{people} \\times \\text{hours} \\times \\text{hourly rate}", caption: "What a meeting really costs" } },
      { type: "code-block", content: { title: "Meeting cost calculator", height: 300, html: '<label>People <input id="p" type="number" value="8" min="1"></label>\n<label>Minutes <input id="m" type="number" value="60" min="5" step="5"></label>\n<label>Average hourly cost <input id="r" type="number" value="55" min="1"></label>\n<p class="out">This meeting costs <strong id="c"></strong></p>', css: "body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; display: grid; gap: 12px; color: #1d2433; }\nlabel { display: flex; justify-content: space-between; align-items: center; gap: 12px; max-width: 380px; }\ninput { width: 7em; font: inherit; padding: 6px 8px; border: 1px solid #b8c0cc; border-radius: 8px; }\n.out { font-size: 1.25rem; margin: 8px 0 0; }", js: "const $ = (id) => document.getElementById(id);\nlet touched = false;\nfunction update() {\n  const cost = (+$('p').value || 0) * ((+$('m').value || 0) / 60) * (+$('r').value || 0);\n  $('c').textContent = cost.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });\n}\nfor (const id of ['p', 'm', 'r']) $(id).addEventListener('input', () => { update(); if (!touched) { touched = true; window.parent.postMessage({ type: 'complete' }, '*'); } });\nupdate();" } },
      { type: "accordion", content: { heading: "Four kinds of meeting", items: [
        { title: "Decision meeting", body: "<p>Ends with a choice and an owner. Send the options ahead.</p>" },
        { title: "Problem-solving meeting", body: "<p>Ends with a plan to test. Keep it small: five people or fewer.</p>" },
        { title: "One-to-one", body: "<p>Their agenda first. It's the meeting that most deserves protecting.</p>" },
        { title: "Team update", body: "<p>Often better written. If you keep it, make it short and standing-room only.</p>" },
      ] } },
      { type: "note", variant: "tip", content: { title: "Tip", body: "<p>Write agenda items as questions (“Which supplier do we choose?”), not topics (“Suppliers”). Questions tell people what done looks like.</p>" } },
      { type: "knowledge-check", content: { kind: "multiple", question: "<p>Which of these belong on a good agenda? Select all that apply.</p>", choices: [
        choice("A time box for each item", true), choice("An owner for each item", true), choice("Items phrased as questions", true), choice("Every topic anyone might raise"),
      ], feedback: { correct: "<p>Yes: time boxes, owners and questions keep the meeting moving.</p>", incorrect: "<p>An agenda that tries to cover everything decides nothing. Keep it to what matters today.</p>" } } },
    ],
  },
  {
    title: "Running the room",
    blocks: [
      { type: "scrollytelling", variant: "side", content: { heading: "The first five minutes", steps: [
        { text: "<p><strong>Start on time.</strong> Waiting for latecomers teaches everyone that start times don't matter.</p>", image: img("cafe.jpg", "Colleagues settling in around a café table") },
        { text: "<p><strong>Say the outcome out loud.</strong> “By ten, we'll have chosen a supplier.” Now everyone's steering the same way.</p>", image: img("notes.jpg", "An open notebook with handwritten notes") },
        { text: "<p><strong>Agree the rules.</strong> Phones down, one conversation, and a <a href=\"#term:parking-lot\">parking lot</a> for anything off topic.</p>", image: img("laptop.jpg", "A laptop on a tidy desk") },
      ] } },
      { type: "tabs", content: { heading: "Three roles that keep meetings on track", items: [
        { title: "Facilitator", body: "<p>Guides the conversation, keeps to the agenda and makes sure quieter voices are heard. Rarely the most senior person.</p>" },
        { title: "Timekeeper", body: "<p>Calls time on each item, kindly but firmly: “Two minutes left on this one.”</p>" },
        { title: "Note-taker", body: "<p>Records decisions, owners and dates, not a transcript. Shares them within the hour.</p>" },
      ] } },
      { type: "labeled-graphic", variant: "numbered", content: { image: img("cafe.jpg", "Colleagues meeting around a table in a café"), markers: [
        { x: 0.3, y: 0.45, title: "Everyone can see each other", body: "<p>Face-to-face seating invites conversation; rows invite presentations.</p>" },
        { x: 0.62, y: 0.35, title: "The agenda is visible", body: "<p>Share it on screen or paper so anyone can point to where you are.</p>" },
        { x: 0.75, y: 0.7, title: "Space for the parking lot", body: "<p>Somewhere to capture good ideas that don't belong in this meeting.</p>" },
      ] } },
      { type: "flashcards", variant: "grid", content: { items: [
        { front: { text: "<p><strong>Round-robin</strong></p>" }, back: { text: "<p>Ask everyone in turn. The quickest way to hear from quiet people.</p>" } },
        { front: { text: "<p><strong>Silent start</strong></p>" }, back: { text: "<p>Two minutes of writing before talking gives better, more varied ideas.</p>" } },
        { front: { text: "<p><strong>Fist to five</strong></p>" }, back: { text: "<p>A quick show of hands from 0 (no) to 5 (fully in) tests agreement.</p>" } },
        { front: { text: "<p><strong>Parking lot</strong></p>" }, back: { text: "<p>Capture off-topic points visibly, then decide where each one goes.</p>" } },
      ] } },
      { type: "gallery", variant: "grid-3", content: { items: [
        { image: img("canoe.jpg", "Two people paddling a canoe on a misty lake"), caption: "Paddle in the same direction" },
        { image: img("waterfall.jpg", "A person standing before a waterfall with a rainbow"), caption: "Make room for the big picture" },
        { image: img("portrait.jpg", "A person smiling in soft light"), caption: "Notice who hasn't spoken" },
      ] } },
      { type: "continue", content: { label: "Ready to practise?" } },
      { type: "scenario", content: { title: "The meeting that drifts", scenes: [
        { id: "s1", character: { name: "Jordan" }, text: "<p>Twenty minutes in, Jordan starts on the office move. It isn't on the agenda, and the decision about suppliers still hasn't been made.</p>", choices: [
          { text: "“Good point. Let's park it and come back to it at the end.”", next: "s2" },
          { text: "Let the conversation run: it seems important to people.", next: "s3" },
        ] },
        { id: "s2", character: { name: "Jordan" }, text: "<p>“Fair enough.” The group gets back to suppliers and decides with five minutes to spare. The office move gets its own meeting.</p>", choices: [], ending: "good" },
        { id: "s3", character: { name: "Jordan" }, text: "<p>The meeting overruns. Nobody decides on suppliers, and you'll need to find another hour for eight people next week.</p>", choices: [], ending: "bad" },
      ] } },
      { type: "sorting", content: { instructions: "<p>Sort each item: does it need a meeting, or would a written update do?</p>", categories: [{ id: "meet", title: "Needs a meeting" }, { id: "write", title: "Write it instead" }], items: [
        { text: "Choosing between two suppliers", categoryId: "meet" },
        { text: "Last week's sales figures", categoryId: "write" },
        { text: "Resolving a disagreement about scope", categoryId: "meet" },
        { text: "The new holiday booking process", categoryId: "write" },
        { text: "Planning a launch with three teams", categoryId: "meet" },
        { text: "A reminder about the deadline", categoryId: "write" },
      ], feedback: { correct: "<p>Spot on: meet to decide and to work through disagreement; write to inform.</p>", incorrect: "<p>A few are in the wrong place. Ask: does this need a conversation, or just reading?</p>" } } },
    ],
  },
  {
    title: "Closing the loop",
    blocks: [
      { type: "hero", variant: "split", content: { eyebrow: "Lesson 4", heading: "A meeting ends when the actions start", body: "<p>The last five minutes decide whether anything happens next.</p>", image: img("notes.jpg", "Handwritten notes and a pen on a desk") } },
      { type: "table", variant: "striped", content: { caption: "What to capture before people leave", header: true, rows: [
        { cells: ["What", "Example"] },
        { cells: ["The decision", "We'll go with supplier B from July"] },
        { cells: ["Who owns each action", "Ana drafts the contract"] },
        { cells: ["By when", "Friday 12 July"] },
        { cells: ["Who else needs to know", "Finance and the warehouse team"] },
      ] } },
      { type: "process", variant: "timeline", content: { items: [
        { title: "Last five minutes", body: "<p>Read back decisions and owners. Check everyone agrees.</p>" },
        { title: "Within an hour", body: "<p>Send the notes: decisions, actions, owners, dates.</p>" },
        { title: "Next meeting", body: "<p>Start by checking last time's actions.</p>" },
      ] } },
      { type: "interactive-video", variant: "default", content: { src: "/golden/sbi-intro.mp4", poster: { src: "/golden/sbi-intro-poster.jpg", alt: "", decorative: true }, title: "Feedback on how the meeting went", captions: [{ src: "/golden/sbi-intro.vtt", label: "English", lang: "en" }], chapters: [{ time: 0, title: "Situation" }, { time: 2.5, title: "Behaviour" }, { time: 4.5, title: "Impact" }], questions: [{ time: 4.4, kind: "single", question: "<p>Which part of the feedback describes what a camera could record?</p>", choices: [choice("The behaviour", true), choice("The impact")], feedback: { correct: "<p>Yes: behaviour is observable, not an opinion.</p>", incorrect: "<p>Impact is the effect. The camera test is for behaviour.</p>" } }] } },
      { type: "knowledge-check", content: { kind: "ordering", question: "<p>Put the end of a meeting in order.</p>", sequence: [{ text: "Read back the decisions" }, { text: "Confirm owners and dates" }, { text: "Send the notes" }, { text: "Check actions at the next meeting" }], feedback: { correct: "<p>That's the loop: agree, own, share, follow up.</p>", incorrect: "<p>Decisions come first, then owners; notes go out afterwards, and the next meeting checks progress.</p>" } } },
      { type: "knowledge-check", content: { kind: "likert", question: "<p>How confident are you about ending your next meeting with clear actions?</p>", scale: { points: 5, low: "Not at all", high: "Very confident" } } },
      { type: "button", variant: "single", content: { align: "start", items: [{ label: "Get CourseForge", action: { kind: "url", url: "https://github.com/32bitcolor/courseforge" } }] } },
    ],
  },
  {
    title: "Check your understanding",
    type: "quiz",
    quiz: {
      passingScore: 80,
      questions: [
        { kind: "single", question: "<p>What should every meeting invitation say first?</p>", choices: [choice("The outcome the meeting is for", true), choice("The list of attendees"), choice("The video-call link")], feedback: { correct: "<p>Yes: the outcome tells people why to come and how to prepare.</p>", incorrect: "<p>Start with the outcome: it tells people why to come and how to prepare.</p>" } },
        { kind: "multiple", question: "<p>Which are good reasons to invite someone? Select all that apply.</p>", choices: [choice("They'll make the decision", true), choice("They have information others need", true), choice("They might be offended if left out")], feedback: { correct: "<p>Right: invite people who decide or contribute.</p>", incorrect: "<p>Invite people who decide or contribute. Others can read the notes.</p>" } },
        { kind: "fill-in", question: "<p>Off-topic ideas go on a visible list called the ________ lot.</p>", answers: ["parking"], feedback: { correct: "<p>Yes: the parking lot keeps good ideas without derailing the meeting.</p>", incorrect: "<p>It's the parking lot: a visible list for ideas that belong elsewhere.</p>" } },
        { kind: "matching", question: "<p>Match each role to its job.</p>", pairs: [{ prompt: "Facilitator", match: "Guides the conversation" }, { prompt: "Timekeeper", match: "Calls time on each item" }, { prompt: "Note-taker", match: "Records decisions and owners" }], feedback: { correct: "<p>All matched.</p>", incorrect: "<p>Facilitators guide, timekeepers call time, note-takers record decisions.</p>" } },
        { kind: "numeric", question: "<p>Eight people meet for 90 minutes. How many person-hours is that?</p>", numeric: { answer: 12, tolerance: 0, unit: "hours" }, feedback: { correct: "<p>Right: 8 people × 1.5 hours = 12 person-hours.</p>", incorrect: "<p>8 people × 1.5 hours = 12 person-hours.</p>" } },
      ],
    },
  },
];

const course = await call("create_course", { title: "Meetings that matter", description: "<p>Plan, run and close meetings people are glad they came to. A CourseForge showcase: every kind of block, in about twenty minutes.</p>", theme: { preset: "atelier" }, cover: { layout: "full-bleed", image: img("cover.jpg", "A sunlit workspace"), estimatedMinutes: 20 }, lessons });
await call("update_course", {
  course_id: course.id,
  glossary: [
    { id: "agenda", term: "Agenda", definition: "<p>The list of questions a meeting will answer, each with an owner and a time box.</p>" },
    { id: "parking-lot", term: "Parking lot", definition: "<p>A visible list for good ideas that don't belong in the current meeting, reviewed at the end.</p>" },
  ],
  footnotes: [{ id: "hours", text: "<p>Illustrative figure, in line with commonly cited workplace surveys.</p>" }],
});
const report = await call("validate_course", { course_id: course.id });
const problems = (report.issues ?? []).filter((i) => i.severity === "error");
console.log(`validate_course: ${problems.length} errors, ${(report.issues ?? []).length - problems.length} other notes`);
for (const i of report.issues ?? []) console.log(`  ${i.severity}: ${i.message}`);
const full = await (await page.request.get(`${base}/api/courses/${course.id}/export?format=json`)).json();
full.id = "meetings-that-matter";
writeFileSync(out, JSON.stringify(full, null, 2) + "\n");
console.log(`wrote ${out} (${full.lessons.length} lessons, ${full.lessons.reduce((n, l) => n + (l.blocks?.length ?? 0), 0)} blocks)`);
if (!process.env.KEEP) await call("delete_course", { course_id: course.id, confirm_title: "Meetings that matter" });
else console.log(`kept in the studio: ${base}/courses/${course.id}`);
await mcp.close();
await browser.close();
if (problems.length) process.exitCode = 1;
