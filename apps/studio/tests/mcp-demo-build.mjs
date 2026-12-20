// An agent-style end-to-end build over MCP: a 5-lesson course using only the tools.
// Usage (local stack): node tests/mcp-demo-build.mjs <screenshot-dir>
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { chromium } from "@playwright/test";
import { writeFileSync } from "node:fs";
const base = process.env.STUDIO_URL ?? "http://localhost:3100"; const out = process.argv[2] ?? ".";
const b = await chromium.launch(); const p = await (await b.newContext()).newPage();
await p.goto(base + "/login"); await p.fill("#email", process.env.STUDIO_EMAIL ?? "owner@courseforge.local"); await p.fill("#password", process.env.STUDIO_PASSWORD ?? "dev-password-123"); await p.click("button:has-text('Sign in')"); await p.waitForURL(base + "/");
await p.goto(base + "/settings/connections"); await p.fill("#t-name", "Demo agent"); await p.click("button:has-text('Create token')");
const token = await p.locator('[role="status"] code').first().textContent(); await b.close();
const c = new Client({ name: "demo-agent", version: "1" });
await c.connect(new StreamableHTTPClientTransport(new URL(base + "/mcp"), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
const call = async (name, args = {}) => {
  const r = await c.callTool({ name, arguments: args });
  const t = r.content.find((x) => x.type === "text")?.text ?? "";
  if (r.isError) throw new Error(`${name}: ${t}`);
  const i = Math.min(...["{", "["].map((ch) => (t.indexOf(ch) < 0 ? Infinity : t.indexOf(ch))));
  return { r, data: i === Infinity ? null : JSON.parse(t.slice(i)) };
};

// The agent fetches images first so it can place them with meaningful alt text.
async function image(query, alt) {
  try {
    const s = await call("search_images", { query });
    const pick = s.data.results.find((x) => x.size && Number(x.size.split("×")[0]) >= 1200) ?? s.data.results[0];
    const m = (await call("add_image", { image_id: pick.id })).data;
    return { src: m.src, alt, credit: m.credit };
  } catch (e) {
    console.log("image fallback for", query, "-", e.message.slice(0, 80));
    return { src: "/golden/desk.jpg", alt, credit: "Photo: Galymzhan Abdugalimov / Unsplash" };
  }
}
const [hero, inbox, lock, phone, team] = await Promise.all([
  image("fishing hook", "A fishing hook dangling against a dark background"),
  image("laptop email", "A laptop open on a desk showing an email inbox"),
  image("padlock security", "A closed metal padlock"),
  image("smartphone hand", "A hand holding a smartphone"),
  image("office team meeting", "Colleagues talking around a table in an office"),
]);
console.log("images:", [hero, inbox, lock, phone, team].map((x) => x.credit?.split("(")[1]?.replace(")", "") ?? "?").join(", "));

const kc = (q, choices, ok, no) => ({ type: "knowledge-check", style: { surface: "subtle" }, content: { kind: choices.filter(([, c]) => c).length > 1 ? "multiple" : "single", question: `<p>${q}</p>`, choices: choices.map(([t, c, fb]) => ({ text: `<p>${t}</p>`, correct: !!c, ...(fb ? { feedback: `<p>${fb}</p>` } : {}) })), feedback: { correct: `<p>${ok}</p>`, incorrect: `<p>${no}</p>` } } });

const created = await call("create_course", {
  title: "Spotting Phishing",
  description: "<p>Learn the tell-tale signs of phishing emails, texts and calls, and exactly what to do when something feels off.</p>",
  theme: { preset: "nocturne" },
  cover: { layout: "split", eyebrow: "Security essentials", estimatedMinutes: 20, image: hero },
  lessons: [
    { title: "Why phishing works", description: "<p>Attackers don't hack computers first. They hack attention.</p>", blocks: [
      { type: "image", variant: "hero", content: { image: hero, heading: "One click is all it takes.", body: "<p>Most breaches start with a message that looks perfectly ordinary.</p>" } },
      { type: "text", variant: "heading-paragraph", content: { heading: "The oldest trick, rebuilt for email", body: "<p>Phishing is a message designed to make you act before you think: click a link, open a file, share a code or send money. It works because it borrows trust from people and brands you already know.</p><p>Nobody is immune. Busy, helpful, conscientious people are often the best targets.</p>" } },
      { type: "stats", variant: "row", content: { items: [{ value: 3, suffix: " sec", label: "is often all it takes to decide whether to click" }, { value: 1, label: "convincing message can expose a whole organization" }, { value: 0, label: "legitimate IT teams that will ask for your password" }], source: "Illustrative figures for this course." } },
      { type: "statement", variant: "marker", content: { text: "<p>Phishing targets <em>people</em>, not systems. That's why people are the best defense.</p>" } },
      { type: "accordion", content: { heading: "The levers attackers pull", items: [
        { title: "Urgency", body: "<p>\"Your account will be locked in 30 minutes.\" Pressure stops careful thinking.</p>" },
        { title: "Authority", body: "<p>Messages that appear to come from a CEO, IT or a bank feel hard to question.</p>" },
        { title: "Curiosity and reward", body: "<p>A missed delivery, a surprise refund, a shared document: things you want to open.</p>" },
        { title: "Fear", body: "<p>Unpaid invoices, security alerts and legal threats push you to react quickly.</p>" } ] } },
    ] },
    { title: "Anatomy of a phishing email", description: "<p>Six places to look before you click.</p>", header: { style: "band" }, blocks: [
      { type: "image", variant: "image-text", content: { image: inbox, heading: "Slow down for ten seconds", body: "<p>Most phishing emails give themselves away once you look in the right places. Make it a habit to check the sender, the link and the request before acting.</p>" } },
      { type: "process", variant: "steps", content: { heading: "Check these, in order", items: [
        { title: "The sender's address", body: "<p>Look past the display name. <code>support@micros0ft-help.com</code> is not Microsoft.</p>" },
        { title: "The greeting and tone", body: "<p>Generic greetings, odd phrasing and unusual urgency are red flags.</p>" },
        { title: "Links", body: "<p>Hover (or long-press) to preview the real address before clicking. Does it match the sender?</p>" },
        { title: "Attachments", body: "<p>Unexpected files, especially <code>.zip</code>, <code>.html</code> or macro-enabled documents, deserve suspicion.</p>" },
        { title: "The request", body: "<p>Asking for passwords, codes, gift cards or payment changes is the biggest giveaway.</p>" } ] } },
      { type: "flashcards", variant: "grid", content: { heading: "Real or phishing?", items: [
        { front: { text: "<p>\"Your password expires today. Click to keep your account.\"</p>" }, back: { text: "<p><strong>Phishing.</strong> Password resets happen in your account settings, not via urgent links.</p>" } },
        { front: { text: "<p>An invoice from a supplier you've never used, as a ZIP file.</p>" }, back: { text: "<p><strong>Phishing.</strong> Unexpected archives are a classic malware delivery method.</p>" } },
        { front: { text: "<p>A calendar invite from a colleague for a meeting you discussed.</p>" }, back: { text: "<p><strong>Probably real.</strong> It matches context you already have.</p>" } },
        { front: { text: "<p>The CEO asks you to buy gift cards urgently and keep it quiet.</p>" }, back: { text: "<p><strong>Phishing.</strong> Secrecy plus unusual payment requests is a well-known scam.</p>" } } ] } },
      kc("You hover over a \"Sign in to Microsoft 365\" button and the link shows <code>login-m365.secure-verify.net</code>. What should you do?", [["Click it; the button says Microsoft", false, "The button text can say anything. The link destination is what matters."], ["Don't click; report the email", true], ["Reply to ask if it's real", false, "Replying confirms your address is active and goes to the attacker."]], "Right. The link doesn't go to a Microsoft domain, so report it.", "Check where the link actually goes, not what the button says."),
    ] },
    { title: "Beyond email: texts and calls", blocks: [
      { type: "image", variant: "image-text", content: { image: phone, imageSide: "right", heading: "Smishing and vishing", body: "<p>Phishing has moved to SMS (<em>smishing</em>), messaging apps and phone calls (<em>vishing</em>). The tactics are identical: urgency, authority and a request you shouldn't grant.</p>" } },
      { type: "tabs", content: { heading: "Three common scripts", items: [
        { title: "The delivery text", body: "<p>\"Your parcel is on hold. Pay a small fee here.\" The link leads to a fake payment page.</p>" },
        { title: "The \"IT support\" call", body: "<p>A friendly caller says they're fixing a problem and needs the code that was just texted to you. That code is your multi-factor login.</p>" },
        { title: "The boss on WhatsApp", body: "<p>A new number claims to be your manager on a new phone and asks for a quick favor involving money.</p>" } ] } },
      { type: "note", variant: "warning", content: { title: "Never share one-time codes", body: "<p>A code sent to your phone is the key to your account. Nobody legitimate will ever ask you to read it out.</p>" } },
      { ...kc("Which of these should make you suspicious? Select all that apply.", [["A caller asks for the code just sent to your phone", true], ["A text with a shortened link about a parcel you didn't order", true], ["A message from a known colleague in your usual team chat about today's meeting", false], ["A new number claiming to be your manager asking for gift cards", true]], "Exactly. Each suspicious one asks for something sensitive under pressure.", "Look for requests for codes, payments or links you didn't expect.") },
    ] },
    { title: "What to do if you clicked", description: "<p>Speed matters more than embarrassment.</p>", blocks: [
      { type: "statement", variant: "band", content: { text: "<p>Reporting fast turns a mistake into a <strong>near miss</strong>.</p>" } },
      { type: "list", variant: "numbered", content: { heading: "If you clicked a link or opened a file", items: [{ text: "<p>Disconnect from the network if your device behaves oddly.</p>" }, { text: "<p>Report it to IT or security immediately. Don't wait.</p>" }, { text: "<p>If you entered a password, change it from a trusted device.</p>" }, { text: "<p>Watch for unexpected sign-in or MFA prompts and deny them.</p>" }] } },
      { type: "image", variant: "image-text", content: { image: lock, heading: "Multi-factor authentication helps", body: "<p>Even if a password is stolen, MFA stops most attackers. Never approve a prompt you didn't start.</p>" } },
      { type: "quote", variant: "card", content: { text: "<p>The people who report quickly are our heroes, not the problem. Every report helps us protect everyone else.</p>", name: "Security team", role: "Sample quote" } },
    ] },
    { title: "Build the habit", blocks: [
      { type: "image", variant: "text-on-image", content: { image: team, heading: "Security is a team sport.", body: "<p>A culture where people ask \"is this real?\" is the strongest defense there is.</p>" } },
      { type: "list", variant: "checklist", content: { heading: "Your daily phishing checklist", items: [{ text: "<p>I check the sender's real address, not just the name.</p>" }, { text: "<p>I hover over links before clicking.</p>" }, { text: "<p>I never share passwords or one-time codes.</p>" }, { text: "<p>I verify unusual requests through a separate channel.</p>" }, { text: "<p>I report anything suspicious, even if I'm not sure.</p>" }] } },
      kc("A message from \"Finance\" asks you to update a supplier's bank details today. What's the safest next step?", [["Update them; finance asked", false, "Changing payment details is exactly what attackers want."], ["Call the supplier or finance on a number you already know", true], ["Reply to the email to confirm", false, "If the email is fake, the reply goes to the attacker."]], "Yes. Verify through a channel you trust, not one the message provides.", "Verify unusual requests through a separate, known channel."),
      { type: "button", variant: "stack", content: { heading: "Want a refresher?", body: "<p>Revisit the six things to check before you click.</p>", items: [{ label: "Back to the email checklist", action: { kind: "lesson", lessonId: "__L2__" } }] } },
    ] },
  ],
});
let courseId = created.data.id;
console.log("created:", courseId, created.data.lessons.map((l) => `${l.title} (${l.blocks.length})`).join(" | "));

// Wire the lesson-jump button to the real lesson id, using update_block like an agent would.
const outline = created.data; const l2 = outline.lessons[1].id;
const btn = outline.lessons[4].blocks.find((x) => x.type === "button");
const full = (await call("get_course", { course_id: courseId, detail: "full" })).data;
const btnBlock = full.lessons[4].blocks.find((x) => x.id === btn.id);
await call("update_block", { course_id: courseId, block_id: btn.id, content: { items: btnBlock.content.items.map((it) => ({ ...it, action: { kind: "lesson", lessonId: l2 } })) } });

// Validate, fix, re-validate.
let v = (await call("validate_course", { course_id: courseId })).data;
console.log("validate #1:", JSON.stringify(v.counts), v.issues.slice(0, 6).map((i) => i.code).join(", "));
for (const i of v.issues.filter((x) => x.severity === "error")) console.log("  error:", i.code, i.message);
v = (await call("validate_course", { course_id: courseId })).data;
console.log("validate #2:", JSON.stringify(v.counts), "| stats:", JSON.stringify(v.stats));

// Look at every lesson like an agent checking its work.
for (const [i, l] of outline.lessons.entries()) {
  const r = await call("render_preview", { course_id: courseId, lesson_id: l.id, device: "desktop" });
  const img = r.r.content.find((x) => x.type === "image");
  writeFileSync(`${out}/demo-l${i + 1}.jpg`, Buffer.from(img.data, "base64"));
}
const m = await call("render_preview", { course_id: courseId, lesson_id: outline.lessons[1].id, device: "mobile" });
writeFileSync(`${out}/demo-mobile.jpg`, Buffer.from(m.r.content.find((x) => x.type === "image").data, "base64"));
const ex = (await call("export_course", { course_id: courseId, format: "web" })).data;
const zip = await fetch(ex.url); console.log("export zip:", zip.status, Math.round((await zip.arrayBuffer()).byteLength / 1024), "KB");
console.log("editor:", `${base}/courses/${courseId}`);
await c.close();
