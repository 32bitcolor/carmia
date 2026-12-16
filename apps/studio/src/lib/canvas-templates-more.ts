import { arrow, canvas, centred, closeVideo, coachAudio, el, fade, img, pill, rise, sbiVideo } from "./canvas-kit";
import type { CanvasTemplate } from "./canvas-templates";

/**
 * The second half of the built-in canvas layouts: with canvas-templates.ts there is an equivalent for every template in
 * Rise's custom-block gallery (audio guides, presenter videos, conversations, personas, organization, mixed media…).
 * Same rule as the first half: text or an icon placed on a card gets that card's surface, so its contrast is solved.
 */

/** Show one of several panels (and mark its button selected) from each button: tabs, choices, hotspots. */
const pick = (buttons: string[], panels: string[], extra: Record<string, unknown>[] = [], hide: string[] = [], states = true) =>
  buttons.map((b, i) => ({
    id: `t${i}`,
    on: "click",
    element: b,
    actions: [
      ...hide.map((h) => ({ do: "hide", target: h })),
      ...panels.flatMap((p, j) => (j === i ? [{ do: "show", target: p }] : [{ do: "hide", target: p }])),
      ...(states ? buttons.map((bb, j) => ({ do: "set-state", target: bb, state: j === i ? "selected" : "normal" })) : []),
      ...extra,
    ],
  }));

const reveal = (button: string, show: string, hide?: string) => [
  { id: "t1", on: "click", element: button, actions: [...(hide ? [{ do: "hide", target: hide }] : []), { do: "show", target: show }, { do: "complete" }] },
];

const choice = { ...pill, surface: "raised", outline: true, states: { hover: { scale: 1.02 }, selected: { surface: "brand", outline: false } } } as const;

export const MORE_CANVAS_TEMPLATES: CanvasTemplate[] = [
  /* ----------------------------------------------------------- Audio guide */
  {
    id: "builtin:canvas-audio-coach",
    category: "Audio guide",
    name: "Canvas · Coach check-in",
    description: "Audio guide: a coach's photo and voice note beside an encouraging message.",
    blocks: () => [
      canvas("a1", "Coach check-in", [
        el("card", "shape", [6, 8, 40, 84], { surface: "raised", shadow: true, ...fade(0) }),
        el("p", "image", [10, 14, 13, 23], { shape: "circle", ...img("portrait.jpg", "Dana, your coach", { x: 0.5, y: 0.35 }), ...fade(0.1) }),
        el("who", "text", [25, 16, 19, 18], { surface: "raised", textSize: "s", valign: "center", text: "<p>Your coach</p><p><strong>Dana Okafor</strong></p>", ...fade(0.15) }),
        el("au", "audio", [9, 46, 34, 14], { ...coachAudio(), ...fade(0.2) }),
        el("cap", "text", [10, 66, 32, 20], { surface: "raised", textSize: "s", text: "<p>One minute, before your next meeting.</p>", ...fade(0.25) }),
        el("msg", "shape", [50, 8, 44, 60], { surface: "brand-tint", valign: "center", textSize: "l", text: "<p><strong>Hey there.</strong></p><p>A good meeting starts before anyone walks in. Listen to this quick check-in, then try it before your next one.</p>", ...rise(0.3) }),
        el("end", "shape", [50, 72, 44, 20], { surface: "brand", valign: "center", text: "<p><strong>One sentence, and the right people.</strong></p>", ...rise(0.45) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-audio-progress",
    category: "Audio guide",
    name: "Canvas · Guided progress check",
    description: "Audio guide: how far the learner has come, a progress bar and a voice note.",
    blocks: () => [
      canvas("a2", "Progress check", [
        el("bg", "shape", [6, 8, 88, 84], { surface: "brand-tint", outline: true, ...fade(0) }),
        el("p", "image", [10, 14, 13, 23], { shape: "circle", ...img("portrait.jpg", "Dana, your coach", { x: 0.5, y: 0.35 }), ...fade(0.1) }),
        el("t", "text", [26, 15, 40, 10], { surface: "brand-tint", textSize: "l", text: "<p><strong>Progress check</strong></p>", ...rise(0.1) }),
        el("pct", "text", [70, 12, 20, 16], { surface: "brand-tint", align: "end", textSize: "l", text: "<p><strong>50%</strong> complete</p>", ...rise(0.15) }),
        el("track", "shape", [26, 29, 64, 5], { shape: "pill", surface: "raised", ...fade(0.2) }),
        el("fill", "shape", [26, 29, 32, 5], { shape: "pill", surface: "brand", entrance: { effect: "slide-right", delay: 0.4, duration: 0.8 } }),
        el("au", "audio", [10, 46, 80, 14], { ...coachAudio(), ...fade(0.3) }),
        el("msg", "text", [10, 66, 80, 20], { surface: "brand-tint", textSize: "l", text: "<p>You're halfway there. Three lessons down, three to go.</p>", ...rise(0.4) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-audio-takeaways",
    category: "Audio guide",
    name: "Canvas · Key takeaways (audio)",
    description: "Audio guide: three numbered takeaways with a voice note that sums them up.",
    blocks: () => [
      canvas("a3", "Key takeaways", [
        el("i", "icon", [6, 5, 5, 9], { icon: "lightbulb", ...fade(0) }),
        el("l", "text", [12, 6, 40, 8], { textSize: "s", text: "<p><strong>KEY TAKEAWAYS</strong></p>", ...fade(0) }),
        el("h", "text", [6, 15, 88, 11], { textSize: "l", text: "<p><strong>Meetings worth having</strong></p>", ...rise(0.1) }),
        ...["Write the outcome at the top of the agenda.", "Invite the people who decide; send notes to the rest.", "End with owners and dates, not “let's catch up”."].map((t, i) =>
          el(`r${i}`, "shape", [6, 29 + i * 16, 88, 13], { surface: "raised", outline: true, valign: "center", text: `<p><strong>${i + 1}</strong>  ${t}</p>`, ...rise(0.2 + i * 0.12) }),
        ),
        el("p", "image", [6, 80, 8, 14], { shape: "circle", ...img("portrait.jpg", "Dana, your coach", { x: 0.5, y: 0.35 }), ...fade(0.5) }),
        el("au", "audio", [16, 80, 78, 14], { ...coachAudio(), ...fade(0.5) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-audio-reflect",
    category: "Audio guide",
    name: "Canvas · Reflection (audio)",
    description: "Audio guide: a question to sit with, and a voice note to listen to first.",
    blocks: () => [
      canvas("a4", "Reflect", [
        el("bg", "shape", [10, 6, 80, 88], { surface: "brand-tint", ...fade(0) }),
        el("i", "icon", [15, 12, 5, 9], { icon: "message", surface: "brand-tint", ...fade(0.1) }),
        el("l", "text", [21, 13, 30, 8], { surface: "brand-tint", text: "<p><strong>Reflect</strong></p>", ...fade(0.1) }),
        el("q", "text", [15, 27, 70, 32], { surface: "brand-tint", textSize: "xl", text: "<p>When did a meeting last end without anyone knowing what was decided?</p>", ...rise(0.2) }),
        el("bar", "shape", [15, 65, 70, 22], { shape: "pill", surface: "raised", ...rise(0.35) }),
        el("p", "image", [17, 67, 10, 18], { shape: "circle", ...img("portrait.jpg", "Dana, your coach", { x: 0.5, y: 0.35 }), ...fade(0.45) }),
        el("au", "audio", [29, 69, 53, 14], { ...coachAudio(), ...fade(0.45) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-audio-simple",
    category: "Audio guide",
    name: "Canvas · Simple voice note",
    description: "Audio guide: just a face and a voice note, for a quick word from a coach.",
    blocks: () => [
      canvas("a5", "Quick check-in", [
        el("h", "text", [20, 12, 60, 12], { textSize: "l", text: "<p><strong>A quick word before you start</strong></p>", ...rise(0) }),
        el("p", "image", [20, 32, 16, 28], { shape: "circle", ...img("portrait.jpg", "Dana, your coach", { x: 0.5, y: 0.35 }), ...fade(0.1) }),
        el("au", "audio", [39, 36, 42, 14], { ...coachAudio(), ...fade(0.2) }),
        el("cap", "text", [39, 54, 42, 10], { textSize: "s", text: "<p>Dana Okafor · Your coach</p>", ...fade(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-audio-story",
    category: "Audio guide",
    name: "Canvas · Story time",
    description: "Audio guide: a short narrated story with its scene and opening lines.",
    blocks: () => [
      canvas("a6", "Story time", [
        el("tag", "shape", [6, 5, 18, 9], { shape: "pill", surface: "brand", ...centred, textSize: "s", text: "<p><strong>Story time</strong></p>", ...fade(0) }),
        el("card", "shape", [6, 18, 88, 78], { surface: "raised", shadow: true, ...rise(0.1) }),
        el("t", "text", [10, 22, 60, 10], { surface: "raised", textSize: "l", text: "<p><strong>The Monday meeting</strong></p>", ...rise(0.15) }),
        el("p", "image", [10, 34, 7, 12.5], { shape: "circle", ...img("portrait.jpg", "Dana, the narrator", { x: 0.5, y: 0.35 }), ...fade(0.2) }),
        el("by", "text", [19, 36, 40, 8], { surface: "raised", textSize: "s", text: "<p>Narrated by Dana Okafor</p>", ...fade(0.2) }),
        el("au", "audio", [10, 50, 80, 14], { ...coachAudio("The Monday meeting (audio)"), ...fade(0.25) }),
        el("scene", "text", [10, 66, 80, 7], { surface: "raised", textSize: "s", text: "<p><strong>Scene:</strong> a small office, nine o'clock on a Monday.</p>", ...fade(0.3) }),
        el("story", "text", [10, 74, 80, 18], { surface: "raised", text: "<p><em>Maya looked at the invite list: eleven names for a decision two people could make. She opened the agenda and typed one sentence at the top…</em></p>", ...fade(0.35) }),
      ]),
    ],
  },
  /* ------------------------------------------------------- Presenter video */
  {
    id: "builtin:canvas-video-intro",
    category: "Presenter video",
    name: "Canvas · Course introduction (video)",
    description: "Presenter video: a welcome video, the course title and what it covers.",
    blocks: () => [
      canvas("v1", "Welcome", [
        el("v", "video", [5, 6, 52, 66], { ...closeVideo, label: "Welcome to the course (video)", ...fade(0) }),
        el("t", "text", [61, 8, 34, 20], { textSize: "xl", text: "<p>Meetings worth having</p>", ...rise(0.15) }),
        el("d", "text", [61, 32, 34, 38], { text: "<p>Four short lessons on planning, running and following up meetings people are glad they went to.</p>", ...rise(0.25) }),
        ...["Plan", "Run", "Decide", "Follow up"].map((t, i) =>
          el(`c${i}`, "shape", [5 + i * 23, 80, 21, 12], { shape: "pill", surface: "brand-tint", outline: true, ...centred, text: `<p>${i + 1}. ${t}</p>`, ...rise(0.35 + i * 0.08) }),
        ),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-dialogue",
    category: "Presenter video",
    name: "Canvas · Video dialogue",
    description: "Presenter video: two people's videos, each with what they said in a speech bubble.",
    blocks: () => [
      canvas("v2", "Dialogue", [
        el("v1", "video", [4, 6, 42, 42], { ...sbiVideo, ...fade(0) }),
        el("s1", "shape", [50, 8, 46, 36], { shape: "speech", surface: "raised", shadow: true, valign: "center", text: "<p>“I noticed you jumped in twice while Lin was presenting. She stopped sharing ideas after that.”</p>", ...rise(0.2) }),
        el("s2", "shape", [4, 56, 46, 36], { shape: "speech", surface: "brand", valign: "center", text: "<p>“I didn't realise. I was trying to help, but I can see how it came across.”</p>", ...rise(0.4) }),
        el("v2", "video", [54, 52, 42, 42], { ...closeVideo, ...fade(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-quotes",
    category: "Presenter video",
    name: "Canvas · Video quotes",
    description: "Presenter video: two short videos, each above a quote and the speaker's name.",
    blocks: () => [
      canvas("v3", "In their words", [
        ...[
          [sbiVideo, "“Specific feedback is the kindest kind. Vague praise doesn't help anyone grow.”", "Amara Hughes", "Operations manager"],
          [closeVideo, "“Our meetings got shorter the week we started writing decisions down.”", "Julian Soto", "Customer support lead"],
        ].flatMap(([v, q, n, r], i) => [
          el(`v${i}`, "video", [6 + i * 46, 6, 42, 46], { ...(v as object), ...fade(i * 0.15) }),
          el(`q${i}`, "shape", [6 + i * 46, 56, 42, 38], { surface: "brand-tint", outline: true, valign: "center", text: `<p><em>${q}</em></p><p><strong>${n}</strong> · ${r}</p>`, ...rise(0.2 + i * 0.15) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-infographic",
    category: "Presenter video",
    name: "Canvas · Video with infographic",
    description: "Presenter video: a presenter's video and quote beside four numbered steps.",
    blocks: () => [
      canvas("v4", "Video with steps", [
        el("v", "video", [4, 6, 44, 50], { ...sbiVideo, ...fade(0) }),
        el("who", "text", [4, 58, 44, 8], { textSize: "s", text: "<p><strong>Maya Chen</strong> · Team lead</p>", ...fade(0.1) }),
        el("q", "shape", [4, 68, 44, 26], { surface: "brand-tint", valign: "center", text: "<p><em>“Feedback lands when it's about one moment, not a whole month.”</em></p>", ...rise(0.2) }),
        ...[
          ["Situation", "Name the one moment you mean."],
          ["Behaviour", "Describe what a camera would have seen."],
          ["Impact", "Say what it changed for you or the team."],
          ["Ask", "Then listen to their side."],
        ].flatMap(([t, d], i) => [
          el(`n${i}`, "shape", [53, 8 + i * 22, 6, 10.7], { shape: "circle", surface: "brand", ...centred, textSize: "s", text: `<p>0${i + 1}</p>`, ...rise(0.25 + i * 0.12) }),
          el(`d${i}`, "text", [61, 6 + i * 22, 35, 19], { text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.3 + i * 0.12) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-laptop",
    category: "Presenter video",
    name: "Canvas · Video on a laptop",
    description: "Presenter video: a video framed on a laptop screen, with a caption.",
    blocks: () => [
      canvas("v5", "Laptop", [
        el("bg", "shape", [0, 0, 100, 100], { surface: "subtle" }),
        el("bezel", "shape", [21, 6, 58, 70], { surface: "inverse", shadow: true, ...fade(0) }),
        el("v", "video", [23.5, 10, 53, 62], { ...closeVideo, ...fade(0.15) }),
        el("base", "shape", [13, 76, 74, 5], { shape: "pill", surface: "inverse", ...fade(0) }),
        el("cap", "text", [13, 85, 74, 10], { surface: "subtle", align: "center", text: "<p>Watch Maya close a meeting in five minutes.</p>", ...rise(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-tv",
    category: "Presenter video",
    name: "Canvas · Video on a screen",
    description: "Presenter video: a video on a screen in a meeting-room photo.",
    blocks: () => [
      canvas("v6", "On screen", [
        el("p", "image", [0, 0, 100, 100], { ...img("meeting-room.jpg", "A meeting room"), ...fade(0) }),
        el("bezel", "shape", [26, 10, 48, 56], { surface: "inverse", shadow: true, ...fade(0.1) }),
        el("v", "video", [27.5, 12.5, 45, 51], { ...sbiVideo, ...fade(0.2) }),
        el("cap", "shape", [26, 72, 48, 16], { surface: "raised", ...centred, text: "<p>Before the meeting: what good feedback sounds like.</p>", ...rise(0.35) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-situation",
    category: "Presenter video",
    name: "Canvas · Video situation",
    description: "Presenter video: a situation on video, then two possible responses to watch and compare.",
    blocks: () => [
      canvas("v7", "Situation", [
        el("h", "text", [6, 4, 88, 9], { textSize: "l", text: "<p><strong>Situation</strong> · A teammate keeps interrupting</p>", ...rise(0) }),
        el("v", "video", [6, 16, 50, 78], { ...sbiVideo, label: "The situation (video)", ...fade(0.1) }),
        el("a", "text", [60, 16, 34, 8], { textSize: "s", text: "<p><strong>A</strong> · Raise it in the moment</p>", ...fade(0.25) }),
        el("va", "video", [60, 24, 34, 28], { ...closeVideo, label: "Response A (video)", ...fade(0.25) }),
        el("b", "text", [60, 56, 34, 8], { textSize: "s", text: "<p><strong>B</strong> · Talk one-to-one afterwards</p>", ...fade(0.35) }),
        el("vb", "video", [60, 64, 34, 28], { ...sbiVideo, label: "Response B (video)", ...fade(0.35) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-overview",
    category: "Presenter video",
    name: "Canvas · Course overview (video)",
    description: "Presenter video: the course's parts in order, each with a short video.",
    blocks: () => [
      canvas("v8", "Course overview", [
        ...[
          ["Introduction", "Why so many meetings feel like a waste, and what to do about it."],
          ["The agenda", "One sentence at the top that changes everything."],
          ["The close", "Decisions, owners and dates in the last five minutes."],
        ].flatMap(([t, d], i) => [
          el(`r${i}`, "shape", [6, 5 + i * 31, 88, 28], { surface: i === 0 ? "brand-tint" : "raised", outline: true, ...rise(i * 0.15) }),
          el(`n${i}`, "shape", [9, 13 + i * 31, 11, 11], { shape: "pill", surface: "brand", ...centred, textSize: "s", text: `<p>Part ${i + 1}</p>`, ...rise(i * 0.15) }),
          el(`t${i}`, "text", [22, 8 + i * 31, 44, 22], { surface: i === 0 ? "brand-tint" : "raised", valign: "center", text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.05 + i * 0.15) }),
          el(`v${i}`, "video", [68, 7 + i * 31, 24, 24], { ...(i === 1 ? sbiVideo : closeVideo), label: `${t} (video)`, ...fade(0.1 + i * 0.15) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-video-steps",
    category: "Presenter video",
    name: "Canvas · Video step guide",
    description: "Presenter video: a how-to video beside the steps it walks through.",
    blocks: () => [
      canvas("v9", "Step guide", [
        el("v", "video", [4, 6, 54, 88], { ...closeVideo, ...fade(0) }),
        ...["Read back the decisions.", "One owner for each action.", "A date for everything.", "Send the notes within the hour."].flatMap((t, i) => [
          el(`n${i}`, "shape", [62, 7 + i * 22, 6, 10.7], { shape: "circle", surface: "brand", ...centred, text: `<p>${i + 1}</p>`, ...rise(0.2 + i * 0.12) }),
          el(`s${i}`, "shape", [70, 5 + i * 22, 26, 15], { surface: "subtle", valign: "center", text: `<p>${t}</p>`, ...rise(0.25 + i * 0.12) }),
        ]),
      ]),
    ],
  },
  /* ------------------------------------------------------------- Comparison */
  {
    id: "builtin:canvas-cause-effect",
    category: "Comparison",
    name: "Canvas · Cause and effect",
    description: "Comparison: two causes, each with an arrow to what it leads to.",
    blocks: () => [
      canvas("m4", "Cause and effect", [
        el("h", "text", [6, 5, 88, 11], { textSize: "xl", text: "<p>Small habits, big effects</p>", ...rise(0) }),
        ...[
          ["The agenda goes out an hour before.", "People arrive unprepared, and the decision slips a week."],
          ["Actions are agreed but not written down.", "Two people do the same task, and another never happens."],
        ].flatMap(([c, e], i) => [
          el(`c${i}`, "shape", [6, 22 + i * 39, 38, 33], { surface: "subtle", ...centred, text: `<p>${c}</p>`, ...rise(0.15 + i * 0.3) }),
          el(`a${i}`, "line", [46, 35 + i * 39, 8, 7], { ...arrow(), ...fade(0.3 + i * 0.3) }),
          el(`e${i}`, "shape", [56, 22 + i * 39, 38, 33], { surface: "brand", ...centred, text: `<p>${e}</p>`, ...rise(0.4 + i * 0.3) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-myth-fact",
    category: "Comparison",
    name: "Canvas · Myth and fact",
    description: "Comparison: a common belief beside what's actually true.",
    blocks: () => [
      canvas("m5", "Myth and fact", [
        el("mc", "shape", [8, 18, 40, 72], { surface: "subtle", ...centred, textSize: "l", text: "<p>Inviting more people makes for a better decision.</p>", ...rise(0.1) }),
        el("ml", "shape", [16, 8, 24, 14], { surface: "inverse", ...centred, textSize: "l", text: "<p><strong>Myth</strong></p>", ...rise(0) }),
        el("fc", "shape", [52, 18, 40, 72], { surface: "brand-tint", ...centred, textSize: "l", text: "<p>Past a handful of people, each extra person adds talk, not insight. Send them the notes instead.</p>", ...rise(0.35) }),
        el("fl", "shape", [60, 8, 24, 14], { surface: "brand", ...centred, textSize: "l", text: "<p><strong>Fact</strong></p>", ...rise(0.25) }),
      ]),
    ],
  },
  /* ----------------------------------------------------------- Conversation */
  {
    id: "builtin:canvas-chat",
    category: "Conversation",
    name: "Canvas · Chat feedback",
    description: "Conversation: a thread of short messages from different people, like a team chat.",
    blocks: () => [
      canvas("n1", "What the team said", [
        ...[
          ["portrait.jpg", "Jo", "The agenda the day before made a real difference."],
          ["note-taker.jpg", "Ade", "Fifteen minutes felt rushed at first. Now I like it."],
          ["cafe-meeting.jpg", "Lin", "Could the notes come out a bit sooner?"],
          ["hallway-chat.jpg", "Sam", "A meeting that ended early. Is that allowed?"],
          ["writing-group.jpg", "Priya", "Can we take turns to chair?"],
        ].flatMap(([src, who, m], i) => {
          const right = i % 2 === 1;
          return [
            el(`p${i}`, "image", [right ? 88 : 6, 4 + i * 19, 6, 10.7], { shape: "circle", ...img(src ?? "", who ?? ""), ...fade(i * 0.2) }),
            el(`m${i}`, "shape", [right ? 44 : 14, 4 + i * 19, 42, 14], { surface: right ? "brand-tint" : "subtle", valign: "center", text: `<p>${m}</p>`, ...rise(0.05 + i * 0.2) }),
          ];
        }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-dialogue",
    category: "Conversation",
    name: "Canvas · Dialogue",
    description: "Conversation: two speech bubbles, one from each side of a conversation.",
    blocks: () => [
      canvas("n2", "Dialogue", [
        el("s1", "shape", [6, 6, 56, 40], { shape: "speech", surface: "brand", valign: "center", textSize: "l", text: "<p>“You handled the client's questions really well. One thing: the numbers slide went by fast.”</p>", ...rise(0) }),
        el("w1", "text", [6, 48, 40, 8], { textSize: "s", text: "<p><strong>Ana</strong> · Team lead</p>", ...fade(0.1) }),
        el("s2", "shape", [38, 52, 56, 38], { shape: "speech", surface: "raised", shadow: true, valign: "center", textSize: "l", text: "<p>“Thanks. I'll slow down there next time, and leave space for questions.”</p>", ...rise(0.4) }),
        el("w2", "text", [54, 91, 40, 8], { align: "end", textSize: "s", text: "<p><strong>Tom</strong> · Account manager</p>", ...fade(0.5) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-qa",
    category: "Conversation",
    name: "Canvas · Questions and answers",
    description: "Conversation: a learner's questions and the expert's answers, as a thread.",
    blocks: () => [
      canvas("n3", "Questions and answers", [
        ...[
          ["Kelly", "Do I really need an agenda for a fifteen-minute call?"],
          ["Coach", "Yes, but it can be one line: what you need to decide by the end."],
          ["Kelly", "What if someone brings up something off-topic?"],
          ["Coach", "Thank them, write it on the parking board, and come back to it at the end."],
        ].flatMap(([who, m], i) => {
          const asker = i % 2 === 0;
          return [
            el(`w${i}`, "text", [asker ? 54 : 6, 2 + i * 24.5, 40, 6], { align: asker ? "end" : "start", textSize: "s", text: `<p><strong>${who}</strong></p>`, ...fade(i * 0.25) }),
            el(`m${i}`, "shape", [asker ? 38 : 6, 8 + i * 24.5, 56, 16], { surface: asker ? "brand" : "subtle", valign: "center", text: `<p>${m}</p>`, ...rise(i * 0.25) }),
          ];
        }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-question-wall",
    category: "Conversation",
    name: "Canvas · Question wall",
    description: "Conversation: six questions people often ask, as a wall of speech bubbles.",
    blocks: () => [
      canvas("n4", "Questions people ask", [
        ...[
          "Do I need an agenda for a short call?",
          "Who should take the notes?",
          "How many people is too many?",
          "Is it rude to leave a meeting early?",
          "What if nobody speaks up?",
          "When should I cancel a recurring meeting?",
        ].map((q, i) =>
          el(`q${i}`, "shape", [5 + (i % 3) * 31, 6 + Math.floor(i / 3) * 47, 28, 40], { shape: "speech", surface: i % 2 ? "brand-tint" : "raised", shadow: i % 2 === 0, ...centred, textSize: "l", text: `<p>${q}</p>`, ...rise(i * 0.1) }),
        ),
      ]),
    ],
  },
  {
    id: "builtin:canvas-reviews",
    category: "Conversation",
    name: "Canvas · Reviews",
    description: "Conversation: three reviews, each with a photo, a name, a rating and what they said.",
    blocks: () => [
      canvas("n5", "Reviews", [
        ...[
          ["portrait.jpg", "Lynn Carter", 4, "The agenda template alone saved our team an hour a week. Clear, practical, and short."],
          ["note-taker.jpg", "Cass Moyo", 4, "Good examples and nothing wasted. I'd like a version for remote meetings too."],
          ["cafe-meeting.jpg", "Ravi Iyer", 3, "Solid ideas. It took a few weeks before my team really changed its habits."],
        ].flatMap(([src, who, stars, r], i) => [
          el(`p${i}`, "image", [6, 6 + i * 31, 8, 14], { shape: "circle", ...img(src as string, who as string), ...fade(i * 0.15) }),
          el(`r${i}`, "text", [17, 5 + i * 31, 77, 27], { text: `<p><strong>${who}</strong> · ${"★".repeat(stars as number)}${"☆".repeat(5 - (stars as number))} (${stars} out of 5)</p><p>${r}</p>`, ...rise(0.05 + i * 0.15) }),
        ]),
      ]),
    ],
  },
  /* ----------------------------------------------------------- Core concept */
  {
    id: "builtin:canvas-tip",
    category: "Core concept",
    name: "Canvas · Tip",
    description: "Core concept: one practical tip with a lightbulb.",
    blocks: () => [
      canvas("k5", "Tip", [
        el("bg", "shape", [6, 20, 88, 60], { surface: "brand-tint", ...rise(0) }),
        el("i", "icon", [11, 31, 13, 23], { icon: "lightbulb", shape: "circle", surface: "brand", ...rise(0.15) }),
        el("t", "text", [29, 26, 60, 48], { surface: "brand-tint", valign: "center", textSize: "l", text: "<p><strong>Tip</strong></p><p>If a meeting has no decision to make, try a short written update instead.</p>", ...rise(0.25) }),
      ]),
    ],
  },
  /* ---------------------------------------------------------------- Diagram */
  {
    id: "builtin:canvas-milestones",
    category: "Diagram",
    name: "Canvas · Milestones",
    description: "Diagram: dates down a centre line, with what happened on alternate sides.",
    blocks: () => [
      canvas("g3", "Milestones", [
        el("line", "line", [48, 3, 4, 94], { line: { direction: "vertical", dash: "solid", weight: 3, color: "muted", start: "none", end: "none" }, ...fade(0) }),
        ...[
          ["2019", "The weekly all-hands becomes a written update."],
          ["2021", "Every meeting invite needs an outcome."],
          ["2023", "Wednesday afternoons are meeting-free."],
          ["2025", "Half the meetings, and better decisions."],
        ].flatMap(([y, d], i) => [
          el(`d${i}`, "shape", [48.3, 8 + i * 23, 3.4, 6], { shape: "circle", surface: "brand", ...fade(0.15 + i * 0.2) }),
          el(`t${i}`, "text", [i % 2 ? 56 : 6, 4 + i * 23, 38, 18], { align: i % 2 ? "start" : "end", text: `<p><strong>${y}</strong></p><p>${d}</p>`, ...rise(0.2 + i * 0.2) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-pyramid",
    category: "Diagram",
    name: "Canvas · Pyramid",
    description: "Diagram: five levels, from the broad base to the narrow top.",
    blocks: () => [
      canvas("g4", "Pyramid", [
        ...["Decide", "Solve problems", "Discuss options", "Share information", "Build trust"].map((t, i) => {
          const w = 22 + i * 17;
          return el(`l${i}`, "shape", [(100 - w) / 2, 5 + i * 18.4, w, 16], { surface: i % 2 ? "brand-tint" : "brand", ...centred, text: `<p><strong>${t}</strong></p>`, ...rise((4 - i) * 0.15) });
        }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-four-steps",
    category: "Diagram",
    name: "Canvas · Four-step grid",
    description: "Diagram: four numbered steps in a two-by-two grid.",
    blocks: () => [
      canvas("g5", "Four steps", [
        ...[
          ["Read the handbook", "How the team works, and why."],
          ["Meet the team", "Half an hour with each person you'll work with."],
          ["Shadow", "Sit in on three meetings and take notes."],
          ["Run one", "Chair a short meeting, with your buddy there."],
        ].map(([t, d], i) =>
          el(`s${i}`, "shape", [6 + (i % 2) * 46, 6 + Math.floor(i / 2) * 47, 42, 41], { surface: i < 2 ? "brand-tint" : "brand", shadow: i >= 2, ...centred, text: `<p><strong>${i + 1}. ${t}</strong></p><p>${d}</p>`, ...rise(i * 0.18) }),
        ),
      ]),
    ],
  },
  {
    id: "builtin:canvas-process-vertical",
    category: "Diagram",
    name: "Canvas · Steps down the page",
    description: "Diagram: six steps stacked in order, getting stronger towards the last.",
    blocks: () => [
      canvas(
        "g6",
        "Steps",
        ["Pick the decision you need", "Invite the people who make it", "Send the agenda the day before", "Start on time", "Park anything off-topic", "Close with owners and dates"].map((t, i) =>
          el(`s${i}`, "shape", [15, 3 + i * 16, 70, 13], { shape: "pill", surface: i === 5 ? "brand" : i % 2 ? "subtle" : "brand-tint", ...centred, text: `<p><strong>Step ${i + 1}</strong> · ${t}</p>`, ...rise(i * 0.12) }),
        ),
        { aspect: "4:3" },
      ),
    ],
  },
  {
    id: "builtin:canvas-stepped",
    category: "Diagram",
    name: "Canvas · Stepped path",
    description: "Diagram: five steps down a dotted line, each with an icon and a line of text.",
    blocks: () => [
      canvas(
        "g7",
        "Stepped path",
        [
          el("line", "line", [9, 6, 4, 86], { line: { direction: "vertical", dash: "dotted", weight: 3, color: "muted", start: "none", end: "none" }, ...fade(0) }),
          ...[
            ["search", "Learn the landscape", "Find out what the team does, and for whom."],
            ["message", "Ask", "Questions now are cheaper than mistakes later."],
            ["handshake", "Connect", "Coffee with someone from another team."],
            ["flag", "Take one thing on", "Something small you can finish this month."],
            ["sparkles", "Look back", "What worked? Keep doing that."],
          ].flatMap(([icon, t, d], i) => [
            el(`i${i}`, "icon", [6, 4 + i * 19, 10, 15], { icon, shape: "circle", surface: i === 4 ? "brand" : "brand-tint", ...rise(i * 0.15) }),
            el(`t${i}`, "text", [19, 3 + i * 19, 75, 17], { valign: "center", text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.05 + i * 0.15) }),
          ]),
        ],
        { aspect: "4:3" },
      ),
    ],
  },
  {
    id: "builtin:canvas-quadrant",
    category: "Diagram",
    name: "Canvas · Quadrant chart",
    description: "Diagram: two axes, four quadrants and items placed where they belong.",
    blocks: () => [
      canvas("g8", "Effort and value", [
        el("box", "shape", [14, 4, 80, 80], { surface: "raised", outline: true, ...fade(0) }),
        el("vx", "line", [53, 4, 2, 80], { line: { direction: "vertical", dash: "dashed", weight: 2, color: "muted", start: "none", end: "none" }, ...fade(0.1) }),
        el("hx", "line", [14, 43, 80, 2], { line: { direction: "horizontal", dash: "dashed", weight: 2, color: "muted", start: "none", end: "none" }, ...fade(0.1) }),
        ...[
          [16, 6, "Quick wins"],
          [70, 6, "Big bets"],
          [16, 75, "Fill-ins"],
          [70, 75, "Time sinks"],
        ].map(([x, y, t], i) => el(`q${i}`, "shape", [x as number, y as number, 22, 7], { shape: "pill", surface: "brand-tint", ...centred, textSize: "s", text: `<p><strong>${t}</strong></p>`, ...fade(0.2) })),
        ...[
          [28, 22, "Shared agenda"],
          [60, 26, "New meeting tool"],
          [24, 54, "Room booking rules"],
          [66, 60, "Daily status call"],
          [40, 32, "Fewer attendees"],
        ].flatMap(([x, y, t], i) => [
          el(`d${i}`, "shape", [x as number, y as number, 3.4, 6], { shape: "circle", surface: "brand", ...fade(0.4 + i * 0.1) }),
          el(`l${i}`, "text", [(x as number) + 4.4, (y as number) - 1, 20, 8], { surface: "raised", textSize: "s", text: `<p>${t}</p>`, ...fade(0.45 + i * 0.1) }),
        ]),
        el("ya", "text", [0, 30, 13, 20], { align: "end", valign: "center", textSize: "s", text: "<p><strong>Value</strong> ↑</p>", ...fade(0.2) }),
        el("xa", "text", [14, 87, 80, 8], { align: "center", textSize: "s", text: "<p><strong>Effort</strong> →</p>", ...fade(0.2) }),
      ]),
    ],
  },
  /* ------------------------------------------------------------ Interactive */
  {
    id: "builtin:canvas-milestones-click",
    category: "Interactive",
    name: "Canvas · Interactive milestones",
    description: "Interactive: milestones along a line; select one to read about it.",
    blocks: () => {
      const ms = [
        ["Week 1", "Know the team", "Meet everyone you'll work with, and ask what they need from you."],
        ["Month 1", "Know the work", "Shadow the main processes and write down what confuses you."],
        ["Month 2", "Make a change", "Pick one small thing to improve, and finish it."],
        ["Month 3", "Know the customer", "Sit in on customer calls and bring back three insights."],
      ];
      return [
        canvas(
          "x4",
          "Your first quarter",
          [
            el("h", "text", [6, 3, 88, 12], { textSize: "xl", text: "<p>Your first quarter</p>", ...rise(0) }),
            el("line", "line", [8, 26, 84, 4], { line: { direction: "horizontal", dash: "solid", weight: 3, color: "muted", start: "none", end: "none" }, ...fade(0.1) }),
            ...ms.flatMap(([when, t], i) => [
              el(`b${i}`, "button", [14 + i * 22, 20, 9, 16], { shape: "circle", surface: "brand", ...centred, text: `${i + 1}`, label: `${when}: ${t}`, states: { hover: { scale: 1.1 }, visited: { surface: "inverse" } }, ...rise(0.15 + i * 0.1) }),
              el(`w${i}`, "text", [8.5 + i * 22, 38, 20, 7], { align: "center", textSize: "s", text: `<p><strong>${when}</strong></p>`, ...fade(0.2 + i * 0.1) }),
            ]),
            el("hint", "shape", [6, 50, 88, 44], { surface: "subtle", ...centred, text: "<p>Select a milestone.</p>" }),
            ...ms.map(([when, t, d], i) => el(`p${i}`, "shape", [6, 50, 88, 44], { surface: "brand-tint", valign: "center", textSize: "l", hidden: true, text: `<p><strong>${when}: ${t}</strong></p><p>${d}</p>` })),
          ],
          { triggers: pick(ms.map((_, i) => `b${i}`), ms.map((_, i) => `p${i}`), [], ["hint"], false) },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-listen-reflect",
    category: "Interactive",
    name: "Canvas · Listen and reflect",
    description: "Interactive: listen to a clip, think about a question, then show an answer.",
    blocks: () => [
      canvas(
        "x5",
        "Listen and reflect",
        [
          el("l", "text", [6, 4, 40, 7], { textSize: "s", text: "<p><strong>LISTEN FIRST</strong></p>", ...fade(0) }),
          el("q", "text", [6, 11, 88, 18], { textSize: "l", text: "<p>Your coach mentions two things to fix before your next meeting. What are they?</p>", ...rise(0.1) }),
          el("au", "audio", [6, 31, 88, 14], { ...coachAudio(), ...fade(0.2) }),
          el("b", "button", [6, 50, 28, 11], { ...pill, text: "Show the answer", ...rise(0.3) }),
          el("wait", "shape", [6, 66, 88, 28], { surface: "subtle", ...centred, text: "<p>Think it through, then show the answer.</p>", ...fade(0.35) }),
          el("a", "shape", [6, 66, 88, 28], { surface: "brand-tint", valign: "center", hidden: true, text: "<p>Write the outcome at the top of the agenda in one sentence, and invite only the people who need to be there.</p>" }),
        ],
        { triggers: reveal("b", "a", "wait") },
      ),
    ],
  },
  {
    id: "builtin:canvas-quote-markers",
    category: "Interactive",
    name: "Canvas · Quote markers",
    description: "Interactive: markers on a photo; select one to see what that person was thinking.",
    blocks: () => {
      const people = [
        [27, 36, [6, 6, 40, 30], "“I hope they don't notice I haven't read the report.”"],
        [64, 40, [54, 6, 40, 30], "“If I ask a question now, will I look like I wasn't listening?”"],
      ] as const;
      return [
        canvas(
          "x6",
          "What they were thinking",
          [
            el("p", "image", [0, 0, 100, 100], { ...img("hallway-chat.jpg", "Two colleagues talking"), ...fade(0) }),
            ...people.map(([x, y], i) => el(`m${i}`, "button", [x, y, 6, 10.7], { shape: "circle", surface: "brand", ...centred, text: "+", label: `What person ${i + 1} was thinking`, states: { hover: { scale: 1.12 }, visited: { surface: "inverse" } }, ...rise(0.3 + i * 0.12) })),
            ...people.map(([, , f, q], i) => el(`q${i}`, "shape", [f[0], f[1], f[2], f[3]], { shape: "speech", surface: "raised", shadow: true, valign: "center", hidden: true, text: `<p>${q}</p>` })),
            el("hint", "shape", [6, 84, 54, 11], { surface: "raised", valign: "center", textSize: "s", text: "<p>Select a + to see what each person was thinking.</p>", ...fade(0.4) }),
          ],
          { triggers: people.map((_, i) => ({ id: `t${i}`, on: "click", element: `m${i}`, actions: [{ do: "toggle", target: `q${i}` }] })) },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-read-reflect",
    category: "Interactive",
    name: "Canvas · Read and reflect",
    description: "Interactive: a question and a picture to think about, then a reveal.",
    blocks: () => [
      canvas(
        "x7",
        "Read and reflect",
        [
          el("l", "text", [6, 6, 52, 7], { textSize: "s", text: "<p><strong>CHECK YOUR UNDERSTANDING</strong></p>", ...fade(0) }),
          el("q", "text", [6, 14, 52, 30], { textSize: "l", text: "<p>Two sets of notes cover the same meeting. What makes one of them useful a week later?</p>", ...rise(0.1) }),
          el("p", "image", [62, 6, 32, 42], { ...img("meeting-notes.jpg", "Handwritten meeting notes"), ...fade(0.15) }),
          el("b", "button", [6, 48, 28, 11], { ...pill, text: "Show the answer", ...rise(0.25) }),
          el("wait", "shape", [6, 64, 88, 30], { surface: "subtle", ...centred, text: "<p>Think it through, then show the answer.</p>", ...fade(0.3) }),
          el("a", "shape", [6, 64, 88, 30], { surface: "brand-tint", valign: "center", hidden: true, text: "<p>It records decisions, owners and dates, not a transcript of who said what.</p>" }),
        ],
        { triggers: reveal("b", "a", "wait") },
      ),
    ],
  },
  {
    id: "builtin:canvas-watch-reflect",
    category: "Interactive",
    name: "Canvas · Watch and reflect",
    description: "Interactive: watch a clip, think about a question, then show an answer.",
    blocks: () => [
      canvas(
        "x8",
        "Watch and reflect",
        [
          el("l", "text", [6, 4, 40, 7], { textSize: "s", text: "<p><strong>WATCH FIRST</strong></p>", ...fade(0) }),
          el("q", "text", [6, 11, 88, 10], { textSize: "l", text: "<p>Maya has five minutes left. What does she do before anyone leaves?</p>", ...rise(0.1) }),
          el("v", "video", [6, 25, 48, 70], { ...closeVideo, ...fade(0.15) }),
          el("b", "button", [58, 25, 30, 11], { ...pill, text: "Show the answer", ...rise(0.25) }),
          el("wait", "shape", [58, 41, 36, 54], { surface: "subtle", ...centred, text: "<p>Watch, think, then show the answer.</p>", ...fade(0.3) }),
          el("a", "shape", [58, 41, 36, 54], { surface: "brand-tint", valign: "center", hidden: true, text: "<p>She reads back the decisions, gives each action one owner and a date, and sends the notes within the hour.</p>" }),
        ],
        { triggers: reveal("b", "a", "wait") },
      ),
    ],
  },
  /* ----------------------------------------------------------- Introduction */
  {
    id: "builtin:canvas-difficulty",
    category: "Introduction",
    name: "Canvas · Difficulty level",
    description: "Introduction: the lesson title and summary, with its level, length and audience.",
    blocks: () => [
      canvas("t5", "About this lesson", [
        el("t", "text", [6, 10, 54, 16], { textSize: "xl", text: "<p>Running better meetings</p>", ...rise(0) }),
        el("d", "text", [6, 30, 54, 50], { textSize: "l", text: "<p>Practical habits for meetings that end with a decision, and a team that's glad it came.</p>", ...rise(0.15) }),
        el("card", "shape", [66, 10, 28, 80], { surface: "raised", shadow: true, ...rise(0.25) }),
        el("lv", "text", [69, 14, 22, 7], { surface: "raised", textSize: "s", text: "<p><strong>LEVEL</strong></p>", ...fade(0.3) }),
        ...[0, 1, 2].map((i) => el(`bar${i}`, "shape", [69 + i * 7.6, 23, 6.6, 4], { shape: "pill", surface: i < 2 ? "brand" : "subtle", outline: i === 2, ...fade(0.35 + i * 0.1) })),
        el("lvl", "text", [69, 31, 22, 8], { surface: "raised", text: "<p><strong>Intermediate</strong></p>", ...fade(0.4) }),
        el("ic", "icon", [69, 46, 4.4, 8], { icon: "clock", surface: "raised", ...fade(0.45) }),
        el("tc", "text", [75, 46, 17, 8], { surface: "raised", valign: "center", text: "<p>20 minutes</p>", ...fade(0.45) }),
        el("iu", "icon", [69, 60, 4.4, 8], { icon: "users", surface: "raised", ...fade(0.5) }),
        el("tu", "text", [75, 60, 17, 8], { surface: "raised", valign: "center", text: "<p>Team leads</p>", ...fade(0.5) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-key-words",
    category: "Introduction",
    name: "Canvas · Key words",
    description: "Introduction: four terms the lesson uses, each with a short definition.",
    blocks: () => [
      canvas("t6", "Key words", [
        el("h", "text", [6, 5, 88, 11], { textSize: "xl", text: "<p>Key words in this lesson</p>", ...rise(0) }),
        ...[
          ["Outcome", "What the meeting must decide or produce."],
          ["Owner", "The one person who makes sure an action happens."],
          ["Parking board", "Where off-topic ideas wait for later."],
          ["Timebox", "Minutes set aside for one item, and kept to."],
        ].map(([t, d], i) =>
          el(`k${i}`, "shape", [6 + (i % 2) * 45, 22 + Math.floor(i / 2) * 38, 43, 33], { surface: "raised", outline: true, valign: "center", text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.15 + i * 0.1) }),
        ),
      ]),
    ],
  },
  {
    id: "builtin:canvas-contents",
    category: "Introduction",
    name: "Canvas · Table of contents",
    description: "Introduction: a photo beside the lessons ahead, numbered, with how long each takes.",
    blocks: () => [
      canvas("t7", "In this course", [
        el("p", "image", [0, 0, 38, 100], { ...img("whiteboard-plan.jpg", "A plan sketched on a whiteboard"), ...fade(0) }),
        el("h", "text", [44, 6, 50, 11], { textSize: "xl", text: "<p>In this course</p>", ...rise(0.1) }),
        ...[
          ["Why meetings go wrong", "5 min"],
          ["The one-line agenda", "4 min"],
          ["Who to invite", "6 min"],
          ["Running the room", "8 min"],
          ["The five-minute close", "5 min"],
        ].flatMap(([t, m], i) => [
          el(`n${i}`, "shape", [44, 22 + i * 15, 5, 9], { shape: "circle", surface: "brand", ...centred, textSize: "s", text: `<p>${i + 1}</p>`, ...rise(0.2 + i * 0.08) }),
          el(`t${i}`, "text", [51, 22 + i * 15, 32, 9], { valign: "center", text: `<p><strong>${t}</strong></p>`, ...rise(0.2 + i * 0.08) }),
          el(`m${i}`, "text", [84, 22 + i * 15, 10, 9], { align: "end", valign: "center", textSize: "s", text: `<p>${m}</p>`, ...fade(0.25 + i * 0.08) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-text-image",
    category: "Introduction",
    name: "Canvas · Text and image",
    description: "Introduction: a heading and a paragraph beside a photo.",
    blocks: () => [
      canvas("t8", "Introduction", [
        el("h", "text", [6, 12, 44, 18], { textSize: "xl", text: "<p>Why meetings matter</p>", ...rise(0) }),
        el("d", "text", [6, 34, 44, 52], { textSize: "l", text: "<p>Most of us spend hours a week in meetings. A few small habits make that time count, for you and everyone in the room.</p>", ...rise(0.15) }),
        el("p", "image", [54, 8, 40, 84], { ...img("cafe.jpg", "People talking around a café table"), ...fade(0.1) }),
      ]),
    ],
  },
  /* ------------------------------------------------------------ Mixed media */
  {
    id: "builtin:canvas-bio",
    category: "Mixed media",
    name: "Canvas · Bio",
    description: "Mixed media: a photo, name and short bio, with a voice note from them.",
    blocks: () => [
      canvas("mm1", "Meet your coach", [
        el("p", "image", [8, 8, 22, 39], { shape: "circle", ...img("portrait.jpg", "Dana Okafor", { x: 0.5, y: 0.35 }), ...fade(0) }),
        el("n", "text", [4, 52, 30, 16], { align: "center", text: "<p><strong>Dana Okafor</strong></p><p>Facilitator and coach</p>", ...rise(0.1) }),
        el("b", "shape", [38, 8, 56, 58], { surface: "raised", shadow: true, valign: "center", text: "<p>Dana has run workshops for teams in twelve countries, and still thinks the best meetings are the short ones. She'll guide you through this course.</p>", ...rise(0.2) }),
        el("au", "audio", [38, 72, 56, 14], { ...coachAudio("A word from Dana (audio)"), ...fade(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-screen-demo",
    category: "Mixed media",
    name: "Canvas · Screen recording",
    description: "Mixed media: a recording framed in a browser window, with a caption.",
    blocks: () => [
      canvas("mm2", "Demo", [
        el("bar", "shape", [8, 4, 84, 9], { surface: "inverse", valign: "center", textSize: "s", text: "<p>● ● ●   Team workspace · Meeting notes</p>", ...fade(0) }),
        el("v", "video", [8, 13, 84, 68], { ...closeVideo, label: "Demo (video)", ...fade(0.1) }),
        el("cap", "text", [8, 84, 84, 11], { text: "<p><strong>Demo:</strong> closing a meeting and sending the notes, start to finish.</p>", ...rise(0.25) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-human-responses",
    category: "Mixed media",
    name: "Canvas · Human responses",
    description: "Mixed media: one question, and three people's photos and answers.",
    blocks: () => [
      canvas("mm3", "We asked", [
        el("h", "text", [6, 4, 88, 12], { textSize: "l", text: "<p><strong>We asked:</strong> what makes a meeting worth your time?</p>", ...rise(0) }),
        ...[
          ["note-taker.jpg", "Ade", "“When I leave knowing exactly what I'm doing next.”"],
          ["cafe-meeting.jpg", "Lin", "“When it's the only way to decide something together.”"],
          ["writing-group.jpg", "Priya", "“When someone has done the thinking beforehand.”"],
        ].flatMap(([src, who, a], i) => [
          el(`p${i}`, "image", [6 + i * 30, 20, 28, 36], { ...img(src ?? "", `${who}, who answered`), ...fade(0.1 + i * 0.12) }),
          el(`a${i}`, "shape", [6 + i * 30, 58, 28, 36], { surface: "raised", shadow: true, valign: "center", text: `<p>${a}</p><p><strong>${who}</strong></p>`, ...rise(0.2 + i * 0.12) }),
        ]),
      ]),
    ],
  },
  /* ----------------------------------------------------------- Organization */
  {
    id: "builtin:canvas-leaders",
    category: "Organization",
    name: "Canvas · Leadership grid",
    description: "Organization: six people in a grid, each with a photo, name and role.",
    blocks: () => [
      canvas("o1", "Who leads what", [
        ...[
          ["portrait.jpg", "Dana Okafor", "Chief executive"],
          ["note-taker.jpg", "Ade Bello", "Engineering"],
          ["cafe-meeting.jpg", "Lin Park", "Sales"],
          ["hallway-chat.jpg", "Sam Rivera", "Operations"],
          ["writing-group.jpg", "Priya Shah", "Design"],
          ["laptop.jpg", "Tom Clarke", "Finance"],
        ].flatMap(([src, n, r], i) => {
          const x = 6 + (i % 3) * 31;
          const y = 4 + Math.floor(i / 3) * 48;
          return [
            el(`p${i}`, "image", [x + 8, y, 12, 21.3], { shape: "circle", ...img(src ?? "", n ?? ""), ...fade(i * 0.08) }),
            el(`n${i}`, "text", [x, y + 23, 28, 16], { align: "center", text: `<p><strong>${n}</strong></p><p>${r}</p>`, ...rise(0.05 + i * 0.08) }),
          ];
        }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-mission",
    category: "Organization",
    name: "Canvas · Mission",
    description: "Organization: the mission statement on a dark panel over a photo.",
    blocks: () => [
      canvas("o2", "Our mission", [
        el("p", "image", [0, 0, 100, 100], { ...img("valley.jpg", "A valley in morning light"), ...fade(0) }),
        el("m", "shape", [6, 14, 58, 72], { surface: "inverse", valign: "center", textSize: "xl", text: "<p>Our mission</p><p><strong>Help every team spend its time together on what only a group can do.</strong></p>", ...rise(0.2) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-mission-vision",
    category: "Organization",
    name: "Canvas · Mission and vision",
    description: "Organization: the mission and the vision side by side, each with an icon.",
    blocks: () => [
      canvas("o3", "Mission and vision", [
        ...[
          ["target", "brand-tint", "Our mission", "Help every team spend its time together on what only a group can do."],
          ["compass", "brand", "Our vision", "A workplace where nobody leaves a meeting wondering why they were there."],
        ].flatMap(([icon, s, t, d], i) => [
          el(`c${i}`, "shape", [6 + i * 46, 10, 42, 80], { surface: s, shadow: i === 1, ...rise(i * 0.2) }),
          el(`i${i}`, "icon", [11 + i * 46, 18, 8, 14], { icon, surface: s, ...rise(0.1 + i * 0.2) }),
          el(`t${i}`, "text", [11 + i * 46, 36, 32, 48], { surface: s, textSize: "l", text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.15 + i * 0.2) }),
        ]),
      ]),
    ],
  },
  /* ---------------------------------------------------------------- Persona */
  {
    id: "builtin:canvas-persona-audio",
    category: "Persona",
    name: "Canvas · Persona with audio",
    description: "Persona: a person's photo, their situation in their own words, and a voice note.",
    blocks: () => [
      canvas("pe1", "Meet Sam", [
        el("p", "image", [0, 0, 40, 100], { ...img("hallway-chat.jpg", "Sam Rivera", { x: 0.4, y: 0.4 }), ...fade(0) }),
        el("n", "text", [44, 6, 50, 12], { textSize: "l", text: "<p><strong>Sam Rivera</strong> · New team lead</p>", ...rise(0.1) }),
        el("q", "shape", [44, 22, 50, 32], { surface: "brand-tint", valign: "center", textSize: "l", text: "<p>“I inherited eleven recurring meetings and no idea which ones mattered.”</p>", ...rise(0.2) }),
        el("au", "audio", [44, 60, 50, 14], { ...coachAudio("Listen: advice for Sam (audio)"), ...fade(0.3) }),
        el("c", "text", [44, 78, 50, 14], { textSize: "s", text: "<p>Listen to the advice Sam got, then think about your own calendar.</p>", ...fade(0.35) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-persona",
    category: "Persona",
    name: "Canvas · Persona",
    description: "Persona: a photo and name beside their goals, frustrations and needs.",
    blocks: () => [
      canvas("pe2", "Persona", [
        el("p", "image", [8, 12, 20, 35.5], { shape: "circle", ...img("note-taker.jpg", "Ade Bello", { x: 0.5, y: 0.35 }), ...fade(0) }),
        el("n", "text", [4, 52, 28, 18], { align: "center", text: "<p><strong>Ade Bello</strong></p><p>Engineer, 3 years on the team</p>", ...rise(0.1) }),
        ...[
          ["brand-tint", "Goals", "<ul><li>More time to build</li><li>Clear priorities</li></ul>"],
          ["subtle", "Frustrations", "<ul><li>Meetings with no agenda</li><li>Decisions that get reopened</li></ul>"],
          ["raised", "Needs", "<ul><li>Notes he can skim</li><li>A say in what matters</li></ul>"],
        ].map(([s, t, d], i) => el(`c${i}`, "shape", [36, 6 + i * 30, 58, 27], { surface: s, outline: s === "raised", valign: "center", text: `<p><strong>${t}</strong></p>${d}`, ...rise(0.2 + i * 0.12) })),
      ]),
    ],
  },
  /* ----------------------------------------------------------------- Prompt */
  {
    id: "builtin:canvas-instead-of",
    category: "Prompt",
    name: "Canvas · Instead of… try…",
    description: "Prompt: three habits to swap, each with a better alternative.",
    blocks: () => [
      canvas("r4", "Instead of… try…", [
        el("hl", "text", [6, 6, 40, 9], { textSize: "l", text: "<p><strong>Instead of…</strong></p>", ...rise(0) }),
        el("hr", "text", [54, 6, 40, 9], { textSize: "l", text: "<p><strong>Try…</strong></p>", ...rise(0) }),
        ...[
          ["“Any updates?”", "“What's blocking you this week?”"],
          ["Inviting the whole team", "Inviting who decides, and sending notes to the rest"],
          ["“Let's take this offline.”", "“Who owns this, and by when?”"],
        ].flatMap(([a, b], i) => [
          el(`a${i}`, "shape", [6, 19 + i * 27, 40, 22], { surface: "subtle", valign: "center", text: `<p>${a}</p>`, ...rise(0.1 + i * 0.2) }),
          el(`x${i}`, "line", [47.5, 27 + i * 27, 5, 6], { ...arrow(), ...fade(0.2 + i * 0.2) }),
          el(`b${i}`, "shape", [54, 19 + i * 27, 40, 22], { surface: "brand-tint", valign: "center", text: `<p>${b}</p>`, ...rise(0.25 + i * 0.2) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-multimedia-exercise",
    category: "Prompt",
    name: "Canvas · Multimedia exercise",
    description: "Prompt: watch a clip, follow three steps, and mark the exercise done.",
    blocks: () => [
      canvas(
        "r5",
        "Your turn",
        [
          el("v", "video", [6, 8, 46, 60], { ...sbiVideo, ...fade(0) }),
          el("task", "shape", [56, 8, 38, 60], { surface: "raised", shadow: true, valign: "center", text: "<p><strong>Your turn</strong></p><ol><li>Watch the clip.</li><li>Think of one piece of feedback you owe someone.</li><li>Write it as situation, behaviour and impact.</li></ol>", ...rise(0.15) }),
          el("b", "button", [56, 74, 38, 11], { ...pill, text: "I've written mine", states: { hover: { scale: 1.04 }, selected: { surface: "inverse" } }, ...rise(0.3) }),
          el("done", "shape", [6, 72, 46, 22], { surface: "brand-tint", valign: "center", hidden: true, text: "<p><strong>Nice.</strong> Deliver it within two days, while it still feels relevant.</p>" }),
        ],
        { triggers: [{ id: "t1", on: "click", element: "b", actions: [{ do: "show", target: "done" }, { do: "set-state", target: "b", state: "selected" }, { do: "complete" }] }] },
      ),
    ],
  },
  {
    id: "builtin:canvas-commitment",
    category: "Prompt",
    name: "Canvas · Personal commitment",
    description: "Prompt: choose one thing to try this week, and see it written as a commitment.",
    blocks: () => {
      const options = ["Send the agenda the day before", "Cancel one meeting that could be an email", "End every meeting with owners and dates"];
      return [
        canvas(
          "r6",
          "My commitment",
          [
            el("h", "text", [6, 5, 88, 12], { textSize: "xl", text: "<p>Pick one thing to try this week</p>", ...rise(0) }),
            ...options.map((t, i) => el(`o${i}`, "button", [6, 24 + i * 16, 44, 12], { ...choice, text: t, ...rise(0.1 + i * 0.1) })),
            el("hint", "shape", [54, 24, 40, 60], { surface: "subtle", ...centred, text: "<p>Choose one to make it yours.</p>" }),
            ...options.map((t, i) => el(`c${i}`, "shape", [54, 24, 40, 60], { surface: "brand", shadow: true, valign: "center", textSize: "l", hidden: true, text: `<p><strong>My commitment</strong></p><p>This week, I will: ${t.toLowerCase()}.</p>` })),
            el("i", "icon", [6, 76, 5, 9], { icon: "flag", ...fade(0.4) }),
            el("n", "text", [12, 76, 38, 12], { textSize: "s", text: "<p>Small and specific beats big and vague.</p>", ...fade(0.4) }),
          ],
          { triggers: pick(options.map((_, i) => `o${i}`), options.map((_, i) => `c${i}`), [{ do: "complete" }], ["hint"]) },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-confidence",
    category: "Prompt",
    name: "Canvas · Progress check-in",
    description: "Prompt: learners rate their confidence from 1 to 5 and get advice for where they are.",
    blocks: () => {
      const advice = [
        "<p><strong>That's a fair start.</strong> Go back to the agenda lesson, then try one habit in a low-stakes meeting.</p>",
        "<p><strong>You're getting there.</strong> Pick the habit that felt hardest and practise it this week.</p>",
        "<p><strong>Great.</strong> Try teaching one habit to your team: it's the best way to make it stick.</p>",
      ];
      const band = (n: number) => (n < 2 ? 0 : n < 3 ? 1 : 2);
      return [
        canvas(
          "r7",
          "How confident are you?",
          [
            el("h", "text", [6, 5, 88, 12], { textSize: "xl", text: "<p>How confident are you running a meeting now?</p>", ...rise(0) }),
            ...[0, 1, 2, 3, 4].map((n) => el(`s${n}`, "button", [14 + n * 15, 24, 11, 19.6], { ...choice, shape: "circle", text: `${n + 1}`, label: `${n + 1} out of 5`, ...rise(0.1 + n * 0.06) })),
            el("lo", "text", [6, 46, 30, 8], { textSize: "s", text: "<p>Not yet</p>", ...fade(0.3) }),
            el("hi", "text", [64, 46, 30, 8], { align: "end", textSize: "s", text: "<p>Very confident</p>", ...fade(0.3) }),
            ...advice.map((a, i) => el(`a${i}`, "shape", [6, 60, 88, 32], { surface: i === 2 ? "brand" : "brand-tint", valign: "center", textSize: "l", hidden: true, text: a })),
          ],
          {
            triggers: [0, 1, 2, 3, 4].map((n) => ({
              id: `t${n}`,
              on: "click",
              element: `s${n}`,
              actions: [...advice.map((_, i) => ({ do: i === band(n) ? "show" : "hide", target: `a${i}` })), ...[0, 1, 2, 3, 4].map((m) => ({ do: "set-state", target: `s${m}`, state: m === n ? "selected" : "normal" }))],
            })),
          },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-team-apply",
    category: "Prompt",
    name: "Canvas · Team application",
    description: "Prompt: three questions to take to your team, and when to bring the answers.",
    blocks: () => [
      canvas("r8", "Take it to your team", [
        el("i", "icon", [6, 6, 6, 11], { icon: "users", ...rise(0) }),
        el("h", "text", [14, 6, 80, 11], { textSize: "xl", text: "<p>Take it to your team</p>", ...rise(0) }),
        ...["Which of our meetings could be a written update?", "Who really needs to be in our weekly meeting?", "How will we know a meeting went well?"].map((q, i) =>
          el(`q${i}`, "shape", [6 + i * 30, 24, 28, 50], { surface: "raised", outline: true, valign: "center", textSize: "l", text: `<p><strong>${i + 1}</strong></p><p>${q}</p>`, ...rise(0.15 + i * 0.12) }),
        ),
        el("n", "shape", [6, 80, 88, 13], { surface: "brand-tint", valign: "center", text: "<p>Bring your team's answers to your next one-to-one.</p>", ...rise(0.5) }),
      ]),
    ],
  },
  /* ------------------------------------------------------------ Testimonial */
  {
    id: "builtin:canvas-bios",
    category: "Testimonial",
    name: "Canvas · Bios",
    description: "Testimonial: three people, each with a photo, a short bio and a line from them.",
    blocks: () => [
      canvas("q3", "Meet the team", [
        ...[
          ["note-taker.jpg", "Ade Bello", "Engineer", "Joined three years ago from a start-up. Runs the team's weekly demo."],
          ["cafe-meeting.jpg", "Lin Park", "Sales lead", "Fifteen years in sales, and a firm believer in short meetings."],
          ["writing-group.jpg", "Priya Shah", "Designer", "Facilitates every workshop the team runs, with a timer in hand."],
        ].flatMap(([src, n, r, b], i) => [
          el(`p${i}`, "image", [6 + i * 30, 6, 28, 38], { ...img(src ?? "", n ?? ""), ...fade(i * 0.12) }),
          el(`b${i}`, "shape", [6 + i * 30, 46, 28, 38], { surface: "raised", shadow: true, text: `<p><strong>${n}</strong> · ${r}</p><p>${b}</p>`, ...rise(0.1 + i * 0.12) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-quote-cards",
    category: "Testimonial",
    name: "Canvas · Quotation cards",
    description: "Testimonial: four short quotes on cards, two by two.",
    blocks: () => [
      canvas("q4", "Quotation cards", [
        ...[
          ["“We cut our weekly meeting from an hour to twenty minutes.”", "Jo, Support"],
          ["“I finally know what's expected of me after a meeting.”", "Ade, Engineering"],
          ["“The parking board alone was worth it.”", "Lin, Sales"],
          ["“We decide things now, instead of talking about deciding.”", "Sam, Operations"],
        ].map(([q, w], i) =>
          el(`c${i}`, "shape", [6 + (i % 2) * 45, 6 + Math.floor(i / 2) * 46, 43, 42], { surface: i === 1 || i === 2 ? "brand" : "brand-tint", valign: "center", textSize: "l", text: `<p>${q}</p><p><strong>${w}</strong></p>`, ...rise(i * 0.12) }),
        ),
      ]),
    ],
  },
  {
    id: "builtin:canvas-two-thirds-quote",
    category: "Testimonial",
    name: "Canvas · Photo and quote",
    description: "Testimonial: a photo across two thirds, and the quote on a coloured third.",
    blocks: () => [
      canvas("q5", "Photo and quote", [
        el("p", "image", [0, 0, 66, 100], { ...img("round-table.jpg", "A team talking around a table"), ...fade(0) }),
        el("q", "shape", [66, 0, 34, 100], { surface: "brand", valign: "center", textSize: "l", text: "<p>“The meeting ended ten minutes early, and everyone knew what to do next. That had never happened before.”</p><p><strong>Sam Rivera</strong> · Operations</p>", ...rise(0.2) }),
      ]),
    ],
  },
];
