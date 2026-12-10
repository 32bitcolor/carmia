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
        { id: "photo", name: "Photo", kind: "image", frame: { x: 0, y: 0, w: 48, h: 100 }, image: img("plan-wall.jpg", "A person studying a wall of pinned plans and sketches"), entrance: { effect: "fade", delay: 0, duration: 0.8 } },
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


/** The hidden cost, worked out live: a sandboxed calculator that completes the block once learners try it. */
const calculator = {
  type: "code-block",
  content: {
    title: "Meeting cost calculator",
    height: 250,
    html: '<div class="calc">\n  <label>People in the room <input id="p" type="range" min="2" max="20" value="9"><output id="po"></output></label>\n  <label>Minutes <input id="m" type="range" min="10" max="120" step="5" value="60"><output id="mo"></output></label>\n  <label>Average cost per hour <input id="r" type="range" min="20" max="150" step="5" value="55"><output id="ro"></output></label>\n  <div class="out"><span>Each meeting</span><strong id="c"></strong><span>Every week for a year</span><strong id="y"></strong></div>\n</div>',
    css: "body { font-family: system-ui, sans-serif; margin: 0; padding: 22px; color: #22252d; }\n.calc { display: grid; gap: 16px; max-width: 560px; }\nlabel { display: grid; grid-template-columns: 1fr 160px 70px; align-items: center; gap: 12px; font-weight: 600; }\ninput { accent-color: #b3441f; }\noutput { text-align: right; font-variant-numeric: tabular-nums; }\n.out { margin-top: 6px; display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; background: #faf3ee; border-radius: 12px; padding: 16px 18px; }\n.out strong { font-size: 1.5rem; text-align: right; color: #8f3418; font-variant-numeric: tabular-nums; }\n.out span { align-self: center; }",
    js: "const $ = (id) => document.getElementById(id);\nconst money = (n) => n.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });\nlet touched = false;\nfunction update() {\n  const p = +$('p').value, m = +$('m').value, r = +$('r').value;\n  $('po').textContent = p; $('mo').textContent = m + ' min'; $('ro').textContent = '$' + r;\n  const cost = p * (m / 60) * r;\n  $('c').textContent = money(cost); $('y').textContent = money(cost * 52);\n}\nfor (const id of ['p', 'm', 'r']) $(id).addEventListener('input', () => { update(); if (!touched) { touched = true; window.parent.postMessage({ type: 'complete' }, '*'); } });\nupdate();",
  },
};

/** Run Maya's Thursday meeting: a chat scenario with a visible clock. */
const scenario = {
  type: "scenario",
  variant: "chat",
  content: {
    title: "Run the supplier decision",
    intro: { heading: "Your turn to run the room", body: "<p>It's Thursday. Maya is off sick, so you're running her supplier decision. The agenda is set; the people are in the room. Keep it on track and get to a decision everyone can stand behind.</p>", image: img("meeting-notes.jpg", "Colleagues around a meeting table with notebooks open"), startLabel: "Start the meeting" },
    variables: [{ id: "mins", name: "Minutes left", initial: 15, show: true }],
    characters: [
      { id: "jordan", name: "Jordan", role: "Operations" },
      { id: "ana", name: "Ana", role: "Product" },
      { id: "priya", name: "Priya", role: "Logistics" },
    ],
    scenes: [
      { id: "s1", label: "The detour", characterId: "jordan", text: "<p>Ten minutes in, the supplier numbers are on screen. Jordan leans in: “Quick one before we decide. Has anyone heard what's happening with the office move?” Heads turn.</p>", choices: [
        { text: "“Good question. Let's park it, and I'll make sure it gets time on Monday.”", feedback: "<p>“Fair enough. Monday works.”</p>", next: "s2", effects: [{ variableId: "mins", op: "add", value: -1 }] },
        { text: "Let it run. People seem interested.", next: "s3", effects: [{ variableId: "mins", op: "add", value: -9 }] },
        { text: "“Not now, Jordan.”", next: "s4", effects: [{ variableId: "mins", op: "add", value: -1 }] },
      ] },
      { id: "s2", label: "False consensus", characterId: "ana", emotion: "happy", text: "<p>Back on track. Ana sums up: “I think we all agree on supplier A, right? It's cheaper and faster.” A couple of nods. Priya is frowning at her laptop.</p>", choices: [
        { text: "“Before we decide: Priya, you've seen the delivery data. What does it say?”", next: "s5", effects: [{ variableId: "mins", op: "add", value: -3 }] },
        { text: "“Great. Supplier A it is.”", next: "s6", effects: [{ variableId: "mins", op: "add", value: -1 }] },
      ] },
      { id: "s3", label: "Off the rails", characterId: "jordan", emotion: "happy", text: "<p>The office move takes over. Everyone has an opinion about desks. When you look up, there are {{Minutes left}} minutes left and no decision.</p>", choices: [
        { text: "“Let's park the move. Five minutes on suppliers, then we decide.”", next: "s2", effects: [{ variableId: "mins", op: "add", value: -1 }] },
        { text: "“We're out of time. Let's pick this up next week.”", next: "bad" },
      ] },
      { id: "s4", label: "Shut down", characterId: "jordan", emotion: "upset", text: "<p>Jordan goes quiet and folds both arms. Maybe the point mattered; now nobody will find out.</p>", choices: [
        { text: "“Sorry, Jordan, that came out wrong. Let's put it on the parking lot so we don't lose it.”", next: "s2", effects: [{ variableId: "mins", op: "add", value: -1 }] },
        { text: "Carry on with the agenda.", next: "s2" },
      ] },
      { id: "s5", label: "The quiet expert", characterId: "priya", emotion: "concerned", text: "<p>Priya hesitates, then: “Supplier A missed its delivery dates four times last quarter. B costs a little more, but it's never been late.” The room goes quiet. Ana nods slowly: “That changes things.”</p>", choices: [
        { text: "Read back the decision, then the owners and dates.", next: "good" },
      ] },
      { id: "s6", label: "Neutral ending", characterId: "priya", emotion: "concerned", text: "<p>The meeting ends early. Two weeks later, supplier A misses its first delivery. Priya had the numbers all along. Nobody asked her.</p>", ending: "neutral" },
      { id: "bad", label: "Bad ending", characterId: "ana", emotion: "upset", text: "<p>Eight people, another hour next week, and the supplier contract runs out on Friday.</p>", ending: "bad" },
      { id: "good", label: "Good ending", characterId: "ana", emotion: "happy", text: "<p>Supplier B from July. Ana drafts the contract by Friday, Jordan tells customers on Monday, Priya plans the handover. You finish with {{Minutes left}} minutes to spare.</p>", ending: "good" },
    ],
  },
};

const lessons = [
  {
    title: "The meeting that eats Tuesday",
    section: "The problem",
    blocks: [
      { type: "hero", variant: "full-bleed", content: { eyebrow: "Lesson 1 · The problem", heading: "Tuesday, 10:00. Nine people. Nothing decided.", body: "<p>Meet Maya. She's just become a team lead, and inherited a weekly meeting nobody likes. Over the next four lessons, you'll help her fix it.</p>", image: { ...img("clock.jpg", "A black and white clock face, just after twelve"), focal: { x: 0.25, y: 0.5 } }, height: "screen" } },
      { type: "text", variant: "heading-paragraph", content: { heading: "Every team has a Tuesday", body: '<p>Maya\'s team meets every Tuesday at ten: nine people, sixty minutes, no <a href="#term:agenda">agenda</a>. It\'s been that way for years, and nobody remembers why. Managers spend more than half their week in meetings like this one.<a href="#fn:hours">*</a></p><p>Scroll through last Tuesday with her.</p>' } },
      { type: "scrollytelling", variant: "overlay", content: { heading: "Inside Maya's weekly sync", steps: [
        { text: "<p><strong>10:00.</strong> Maya is in the room. So are three others. The rest drift in from the corridor, still finishing other conversations.</p>", image: img("hallway-chat.jpg", "Three colleagues chatting in a corridor") },
        { text: "<p><strong>10:09.</strong> Status updates begin, one person at a time. Laptops open; half the room is quietly answering email.</p>", image: img("laptops.jpg", "Open laptops around a meeting table") },
        { text: "<p><strong>10:31.</strong> A side conversation starts at one end of the table. Priya, who knows the delivery numbers best, hasn't said a word.</p>", image: img("round-table.jpg", "People talking across a small round table with water bottles") },
        { text: "<p><strong>11:00.</strong> Time's up. The supplier decision, the one thing that needed everyone in the room, waits another week.</p>", image: img("notepad.jpg", "A blank notepad and a pen left on a meeting table") },
      ] } },
      { type: "stats", variant: "cards", content: { heading: "What that hour really costs", items: [
        { value: 9, suffix: " h", label: "of the team's time, every single week", icon: "clock" },
        { value: 0, label: "decisions made last Tuesday", icon: "flag" },
        { value: 468, suffix: " h", label: "a year: nearly three months of one person's work", icon: "calendar" },
      ] } },
      { type: "chart", variant: "column", content: { title: "Where Maya's hour went", labels: ["Waiting", "Status updates", "Discussion", "Deciding", "Off topic"], series: [{ name: "Last Tuesday (minutes)", values: [6, 24, 12, 3, 15] }, { name: "A well-run 25 minutes", values: [0, 3, 12, 8, 2] }], source: "Maya's tally of one meeting (a fictional example)" } },
      { type: "statement", variant: "band", content: { text: "<p>If a meeting has no decision to make, it might be an email.</p>" } },
      { type: "quote", variant: "carousel", content: { text: "<p>I've stopped preparing. Nothing gets decided anyway.</p>", name: "Ana", role: "Product", more: [
        { text: "<p>I answer email for most of it. My part takes two minutes.</p>", name: "Sam", role: "Finance" },
        { text: "<p>I had the delivery numbers. Nobody asked.</p>", name: "Priya", role: "Logistics" },
        { text: "<p>Honestly? It's the only time I see everyone.</p>", name: "Jordan", role: "Operations" },
      ] } },
      { type: "note", variant: "info", content: { title: "Jordan has a point", body: "<p>Meetings also build trust. Keep five minutes for people to catch up, but don't confuse catching up with getting work done. Fix one without losing the other.</p>", icon: "users" } },
      { type: "knowledge-check", content: { kind: "single", question: "<p>Most of Maya's hour is status updates. What's the best first fix?</p>", choices: [
        choice("Move status to a short written update, and meet only when there's something to decide", true),
        choice("Keep the updates, but ask everyone to talk faster"),
        choice("Cancel the meeting altogether"),
      ], feedback: { correct: "<p>Right. Status travels well in writing; meetings are for discussion and decisions.</p>", incorrect: "<p>Status updates are the problem, not their speed, and cancelling loses the decisions the team still needs to make together.</p>" } } },
    ],
  },
  {
    title: "Plan it in ten minutes",
    section: "The fix",
    blocks: [
      { type: "hero", variant: "split", content: { eyebrow: "Lesson 2 · Plan", heading: "Ten minutes of planning saves an hour of wandering", body: "<p>Before Maya sends another invitation, she answers three questions.</p>", image: img("whiteboard-plan.jpg", "A person sketching a plan on a large whiteboard") } },
      { type: "cards", variant: "icon", content: { columns: 3, items: [
        { title: "Why are we meeting?", body: "<p>Write the outcome as a sentence: “By the end, we'll have decided…”</p>", icon: "target" },
        { title: "Who needs to be there?", body: "<p>Only people who decide, contribute or must hear it first-hand.</p>", icon: "users" },
        { title: "What do they need first?", body: "<p>Send the reading ahead, so the meeting is for discussion.</p>", icon: "book" },
      ] } },
      { type: "tabs", variant: "pills", content: { heading: "Pick the right kind of meeting", items: [
        { title: "Decision", body: "<p>Ends with a choice and an owner. Send the options ahead and invite the people who decide. <strong>Maya's supplier meeting is this kind.</strong></p>", media: img("meeting-notes.jpg", "A small group meeting around a table with notebooks") },
        { title: "Problem-solving", body: "<p>Ends with a plan to test. Keep it small (five people or fewer) and work it out visually.</p>", media: img("whiteboard-graph.jpg", "A person drawing a workflow on a whiteboard") },
        { title: "One-to-one", body: "<p>Their agenda first, yours second. It's the meeting that most deserves protecting.</p>", media: img("cafe-meeting.jpg", "Coffee and a notebook on a café table during a conversation") },
        { title: "Team update", body: "<p>Often better written. If you keep it, make it short and standing-room only.</p>", media: img("hallway-chat.jpg", "Three colleagues talking on their feet") },
      ] } },
      { type: "before-after", variant: "slider", content: { before: img("invite-before.jpg", "The old invitation: 'Weekly sync', an hour long, nine guests, no description, agenda or pre-read"), after: img("invite-after.jpg", "The new invitation: 'Supplier decision', 25 minutes, a one-sentence outcome, a three-item agenda with owners and times, five guests with roles, and a six-minute pre-read"), beforeLabel: "Old invitation", afterLabel: "New invitation", start: 0.55, caption: "Drag to compare Maya's old invitation with her new one" } },
      inviteCanvas(),
      { type: "process", variant: "steps", content: { heading: "How Maya built it", items: [
        { title: "Set the outcome", body: "<p>One sentence: what will be different when the meeting ends?</p>" },
        { title: "Build the agenda", body: "<p>Topics as questions, each with an owner and a time box.</p>" },
        { title: "Invite with purpose", body: "<p>Say why each person is invited. Make others optional.</p>" },
        { title: "Share the pre-read", body: "<p>Send it at least a day ahead, and say how long it takes to read.</p>" },
      ] } },
      { type: "list", variant: "checklist", content: { heading: "Before you hit send", items: [
        { text: "The outcome is one sentence" },
        { text: "Every agenda item is a question with an owner and a time" },
        { text: "Everyone invited knows why they're there" },
        { text: "The pre-read goes out a day ahead" },
      ] } },
      { type: "code-snippet", content: { language: "markdown", filename: "supplier-decision-agenda.md", code: "# Supplier decision: choose for Q3\n\n**Outcome:** a supplier, and an owner for the switch, by 10:25\n\n1. Recap the numbers (Sam, 5 min)\n2. Which risks matter most? (Ana, 10 min)\n3. Decide and assign owners (everyone, 10 min)\n\n**Pre-read:** supplier-options.pdf (6 minutes, sent Monday)" } },
      { type: "note", variant: "tip", content: { title: "Questions, not topics", body: "<p>Write agenda items as questions (“Which supplier do we choose?”), not topics (“Suppliers”). A question tells everyone what done looks like.</p>" } },
      { type: "divider", variant: "ornament", content: {} },
      { type: "math", variant: "display", content: { latex: "\\text{Cost} = \\text{people} \\times \\text{hours} \\times \\text{hourly rate}", caption: "What a meeting really costs" } },
      calculator,
      { type: "accordion", variant: "cards", content: { heading: "But what about…", items: [
        { title: "…people who'll feel left out?", body: "<p>Say why they're optional, and promise the notes within the hour. Most people are relieved to get the time back.</p>" },
        { title: "…a boss who wants a status meeting?", body: "<p>Offer a trial: two weeks of written updates, with a short meeting only for decisions. Let the results make the case.</p>" },
        { title: "…meetings someone else organises?", body: "<p>Ask the organiser one question before you accept: “What will we decide?” It's a gentle nudge that spreads.</p>" },
      ] } },
      { type: "knowledge-check", content: { kind: "multiple", question: "<p>Which of these belong on Maya's agenda? Select all that apply.</p>", choices: [
        choice("A time box for each item", true), choice("An owner for each item", true), choice("Items phrased as questions", true), choice("Every topic anyone might raise"),
      ], feedback: { correct: "<p>Yes: time boxes, owners and questions keep the meeting moving.</p>", incorrect: "<p>An agenda that tries to cover everything decides nothing. Keep it to what matters today.</p>" } } },
      { type: "attachment", content: { title: "Meeting planner", description: "<p>A one-page planner for your next meeting: outcome, agenda, people, pre-read and the close.</p>", file: { src: "/golden/meeting-planner.pdf", name: "meeting-planner.pdf", type: "application/pdf", size: 33561 } } },
    ],
  },
  {
    title: "Run the room",
    blocks: [
      { type: "hero", variant: "full-bleed", content: { eyebrow: "Lesson 3 · Run", heading: "The first five minutes decide the rest", body: "<p>A good plan only works if the room follows it. Here's how Maya keeps hers on track.</p>", image: { ...img("cafe-silhouettes.jpg", "Silhouettes of people at long tables in front of tall bright windows"), focal: { x: 0.5, y: 0.7 } } } },
      { type: "scrollytelling", variant: "side", content: { heading: "Maya's first five minutes", steps: [
        { text: "<p><strong>Start on time.</strong> Waiting for latecomers teaches everyone that start times don't matter. Maya starts at 10:00 with whoever's there.</p>", image: img("writing-group.jpg", "People already working through papers and pens at a table") },
        { text: "<p><strong>Say the outcome out loud.</strong> “By 10:25, we'll have chosen a supplier.” Now everyone's steering the same way.</p>", image: img("flipchart.jpg", "A flip chart with sticky notes and markers") },
        { text: "<p><strong>Agree the rules.</strong> Laptops closed, one conversation, and a <a href=\"#term:parking-lot\">parking lot</a> for anything off topic.</p>", image: img("sticky-wall.jpg", "A wall covered in colourful handwritten sticky notes") },
      ] } },
      { type: "labeled-graphic", variant: "numbered", content: { image: img("meeting-room.jpg", "A small meeting room with a white table, dark chairs, a wall screen and a clock"), markers: [
        { x: 0.592, y: 0.237, title: "A clock everyone can see", body: "<p>The timekeeper's best friend. Nobody needs to check a phone to know where you are.</p>" },
        { x: 0.5, y: 0.45, title: "The agenda on screen", body: "<p>When it's visible, anyone can point to it: “We're still on item two.”</p>" },
        { x: 0.505, y: 0.318, title: "Remote people count too", body: "<p>Camera on the room, microphone in the middle. Ask remote people first, so they're not an afterthought.</p>" },
        { x: 0.508, y: 0.69, title: "One conversation", body: "<p>Devices down and one speaker at a time. Side conversations are a sign the meeting has lost someone.</p>" },
        { x: 0.12, y: 0.78, title: "Only the chairs you need", body: "<p>Five people, five chairs. A small room says “we're here to decide”.</p>" },
      ] } },
      { type: "tabs", variant: "underline", content: { heading: "Three roles that keep meetings on track", items: [
        { title: "Facilitator", body: "<p>Guides the conversation, keeps to the agenda and makes sure quieter voices are heard. Rarely the most senior person.</p>" },
        { title: "Timekeeper", body: "<p>Calls time on each item, kindly but firmly: “Two minutes left on this one.”</p>" },
        { title: "Note-taker", body: "<p>Records decisions, owners and dates, not a transcript. Shares them within the hour.</p>" },
      ] } },
      { type: "flashcards", variant: "grid", content: { heading: "Six techniques to try", items: [
        { front: { text: "<p><strong>Round-robin</strong></p>" }, back: { text: "<p>Ask everyone in turn. The quickest way to hear from the Priyas in the room.</p>" } },
        { front: { text: "<p><strong>Silent start</strong></p>" }, back: { text: "<p>Two minutes of writing before talking gives better, more varied ideas.</p>" } },
        { front: { text: "<p><strong>Fist to five</strong></p>" }, back: { text: "<p>A show of hands from 0 (no) to 5 (fully in). Anything under three gets a question.</p>" } },
        { front: { text: "<p><strong>Parking lot</strong></p>" }, back: { text: "<p>Capture off-topic points visibly, then decide where each one goes before you leave.</p>" } },
        { front: { text: "<p><strong>Decision rule</strong></p>" }, back: { text: "<p>Agree up front how you'll decide: everyone agrees, a majority, or one person decides after hearing everyone.</p>" } },
        { front: { text: "<p><strong>Last call</strong></p>" }, back: { text: "<p>Before you close, ask: “Is there anything we haven't said that we should have?”</p>" } },
      ] } },
      { type: "quote", variant: "on-image", content: { text: "<p>The first time I started without the latecomers, it felt rude. By the third week, everyone was early.</p>", name: "Maya", role: "Team lead", image: img("note-taker.jpg", "Hands taking notes beside a laptop in a meeting") } },
      { type: "continue", content: { label: "Ready to run the room yourself?" } },
      scenario,
      { type: "sorting", content: { instructions: "<p>Maya's inbox is full of meeting requests. Sort each one: does it need a meeting, or would a written update do?</p>", categories: [{ id: "meet", title: "Needs a meeting" }, { id: "write", title: "Write it instead" }], items: [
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
    title: "Close the loop",
    blocks: [
      { type: "hero", variant: "split", content: { eyebrow: "Lesson 4 · Close", heading: "A meeting ends when the actions start", body: "<p>The last five minutes decide whether anything happens next.</p>", image: img("hands-together.jpg", "A team stacking hands together") } },
      { type: "interactive-video", variant: "default", content: { src: "/golden/five-minute-close.mp4", poster: { src: "/golden/five-minute-close-poster.jpg", alt: "", decorative: true }, title: "The five-minute close: three moves to end a meeting", captions: [{ src: "/golden/five-minute-close.vtt", label: "English", lang: "en" }], transcript: "<p>The five-minute close: Maya's last five minutes, in three moves.</p><p>One. Read back the decisions: “We're switching to supplier B from 1 July.”</p><p>Two. One owner per action: names, not teams. Ana drafts the new contract, Jordan tells our customers, Priya plans the warehouse handover.</p><p>Three. A date for everything. Ask: “By when?”</p><p>Then send the notes within the hour: decisions, owners and dates.</p>", chapters: [{ time: 0, title: "Intro" }, { time: 3.5, title: "Decisions" }, { time: 10, title: "Owners" }, { time: 16.5, title: "Dates" }, { time: 23, title: "Notes" }], hotspots: [{ start: 10.6, end: 15.8, x: 0.76, y: 0.6, label: "Why names, not teams?", body: "<p>“Marketing will tell customers” means nobody will. One named person per action makes it real.</p>" }], questions: [{ time: 22.4, kind: "single", question: "<p>Which action is ready to leave the room?</p>", choices: [choice("Ana drafts the contract by Friday 12 July", true), choice("Someone looks into the contract"), choice("Legal sorts out the contract soon")], feedback: { correct: "<p>Yes: one owner, one date. Anyone can check whether it happened.</p>", incorrect: "<p>Look for one named owner and a date. Without both, actions quietly disappear.</p>" } }], endChoices: [{ label: "Watch it again", action: { kind: "seek", time: 0 } }] } },
      { type: "table", variant: "striped", content: { caption: "What to capture before people leave", header: true, rows: [
        { cells: ["What", "Maya's example"] },
        { cells: ["The decision", "Supplier B from 1 July"] },
        { cells: ["Who owns each action", "Ana drafts the contract"] },
        { cells: ["By when", "Friday 12 July"] },
        { cells: ["Who else needs to know", "Finance and the warehouse team"] },
      ] } },
      { type: "process", variant: "timeline", content: { heading: "After the meeting", items: [
        { date: "10:20", title: "The last five minutes", body: "<p>Read back decisions and owners. Check everyone agrees.</p>" },
        { date: "By 11:20", title: "Notes go out", body: "<p>Decisions, actions, owners, dates. Nothing else.</p>" },
        { date: "Next Tuesday", title: "Start with last week's actions", body: "<p>Two minutes to check progress before anything new.</p>" },
      ] } },
      { type: "image", variant: "image-text", content: { image: img("notepad.jpg", "A notepad and pen on a meeting table"), imageSide: "right", heading: "Notes that fit on a phone screen", body: "<p><strong>Supplier decision, Tue 9 July</strong></p><p>Decided: supplier B from 1 July.<br>Ana: draft contract, Fri 12 Jul.<br>Jordan: email customers, Mon 15 Jul.<br>Priya: handover plan, Wed 17 Jul.<br>Parked: office move (Monday's team meeting).</p>" } },
      { type: "knowledge-check", content: { kind: "ordering", question: "<p>Put the end of a meeting in order.</p>", sequence: [{ text: "Read back the decisions" }, { text: "Confirm owners and dates" }, { text: "Send the notes" }, { text: "Check actions at the next meeting" }], feedback: { correct: "<p>That's the loop: agree, own, share, follow up.</p>", incorrect: "<p>Decisions come first, then owners; notes go out afterwards, and the next meeting checks progress.</p>" } } },
      { type: "text", variant: "heading-paragraph", content: { heading: "Three months later", body: "<p>Maya's Tuesday meeting still happens. It just looks different.</p>" } },
      { type: "stats", variant: "row", content: { items: [
        { value: 25, suffix: " min", label: "instead of sixty", icon: "clock" },
        { value: 5, label: "people, each with a reason to be there", icon: "users" },
        { value: 3, label: "decisions a week, on average", icon: "check" },
      ] } },
      { type: "quote", variant: "large", content: { text: "<p>Our Tuesday meeting used to eat the morning. Now it's twenty-five minutes, and people ask to come.</p>", name: "Maya", role: "Team lead" } },
      { type: "survey", content: { title: "Before you go", intro: "<p>Two quick questions about your own meetings.</p>", questions: [
        { kind: "sentiment", prompt: "<p>How do you feel about your own meetings right now?</p>" },
        { kind: "choice", prompt: "<p>Which fix will you try first?</p>", choices: [{ text: "Writing the outcome as one sentence" }, { text: "Inviting fewer people" }, { text: "A parking lot" }, { text: "Ending with owners and dates" }] },
      ], thanks: "<p>Thanks! Pick one meeting this week and try it.</p>" } },
      { type: "button", variant: "stack", content: { heading: "Built with CourseForge", body: "<p>Every block in this course came from the same open-source editor, and an AI assistant can build one like it with you.</p>", items: [
        { label: "See how this course was built", action: { kind: "url", url: "https://github.com/32bitcolor/courseforge" } },
      ] } },
    ],
  },
  {
    title: "Check your understanding",
    section: "Prove it",
    type: "quiz",
    quiz: {
      passingScore: 80,
      questions: [
        { kind: "single", question: "<p>What should every meeting invitation say first?</p>", choices: [choice("The outcome the meeting is for", true), choice("The list of attendees"), choice("The video-call link")], feedback: { correct: "<p>Yes: the outcome tells people why to come and how to prepare.</p>", incorrect: "<p>Start with the outcome: it tells people why to come and how to prepare.</p>" } },
        { kind: "multiple", question: "<p>Which are good reasons to invite someone? Select all that apply.</p>", choices: [choice("They'll make the decision", true), choice("They have information others need", true), choice("They might be offended if left out")], feedback: { correct: "<p>Right: invite people who decide or contribute.</p>", incorrect: "<p>Invite people who decide or contribute. Others can read the notes.</p>" } },
        { kind: "hotspot", question: "<p>Select the part of the room that helps the timekeeper most.</p>", image: img("meeting-room.jpg", "A small meeting room with a table, chairs, a wall screen and a clock"), regions: [
          { label: "The clock on the wall", x: 0.55, y: 0.17, w: 0.09, h: 0.13, correct: true },
          { label: "The screen", x: 0.39, y: 0.33, w: 0.24, h: 0.21 },
          { label: "The device on the table", x: 0.44, y: 0.64, w: 0.14, h: 0.1 },
          { label: "The chairs", x: 0.0, y: 0.56, w: 0.25, h: 0.42 },
        ], feedback: { correct: "<p>Yes: a clock everyone can see keeps time without phones.</p>", incorrect: "<p>Look for the clock: it lets everyone see the time without checking a phone.</p>" } },
        { kind: "fill-in", question: "<p>Off-topic ideas go on a visible list called the ________ lot.</p>", answers: ["parking"], feedback: { correct: "<p>Yes: the parking lot keeps good ideas without derailing the meeting.</p>", incorrect: "<p>It's the parking lot: a visible list for ideas that belong elsewhere.</p>" } },
        { kind: "single", question: "<p>Ten minutes before the end, someone raises an important topic that isn't on the agenda. What do you do?</p>", choices: [choice("Park it visibly and agree when it will be discussed", true), choice("Discuss it now: it's important"), choice("Tell them it's not on the agenda")], feedback: { correct: "<p>Right: parked with a home, so it isn't lost and today's decision still happens.</p>", incorrect: "<p>Parking it keeps today's decision on track without dismissing the person or the point.</p>" } },
        { kind: "matching", question: "<p>Match each role to its job.</p>", pairs: [{ prompt: "Facilitator", match: "Guides the conversation" }, { prompt: "Timekeeper", match: "Calls time on each item" }, { prompt: "Note-taker", match: "Records decisions and owners" }], feedback: { correct: "<p>All matched.</p>", incorrect: "<p>Facilitators guide, timekeepers call time, note-takers record decisions.</p>" } },
        { kind: "numeric", question: "<p>Nine people meet for 60 minutes every week. How many person-hours is that each week?</p>", numeric: { answer: 9, tolerance: 0, unit: "hours" }, feedback: { correct: "<p>Right: 9 people × 1 hour = 9 person-hours, every week.</p>", incorrect: "<p>9 people × 1 hour = 9 person-hours, every week.</p>" } },
      ],
    },
  },
];

const course = await call("create_course", { title: "Meetings that matter", description: "<p>Follow Maya as she turns a wandering weekly meeting into twenty-five minutes that decide things, and learn to plan, run and close meetings people are glad they came to.</p>", theme: { preset: "atelier" }, cover: { layout: "full-bleed", image: { ...img("long-table.jpg", "A long wooden café table with two cups of coffee"), focal: { x: 0.7, y: 0.6 } }, estimatedMinutes: 25 }, lessons });
await call("update_course", {
  course_id: course.id,
  glossary: [
    { id: "agenda", term: "Agenda", definition: "<p>The list of questions a meeting will answer, each with an owner and a time box.</p>" },
    { id: "parking-lot", term: "Parking lot", definition: "<p>A visible list for good ideas that don't belong in the current meeting, reviewed at the end.</p>" },
    { id: "pre-read", term: "Pre-read", definition: "<p>Material sent ahead so the meeting can be spent discussing it, not presenting it. Say how long it takes to read.</p>" },
    { id: "facilitator", term: "Facilitator", definition: "<p>The person who guides the conversation and keeps it to the agenda. Not necessarily the most senior person in the room.</p>" },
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
