import type { BlockInput } from "@courseforge/schema";

/**
 * Built-in canvas layouts (Rise's custom-block template gallery): comparisons, prompts, core concepts,
 * testimonials and diagrams. Each is an ordinary canvas block; instantiate() gives it fresh ids and keeps
 * trigger references pointing at the right elements.
 */
type El = Record<string, unknown> & { id: string; kind: string; frame: { x: number; y: number; w: number; h: number } };
const el = (id: string, kind: string, frame: [number, number, number, number], patch: Record<string, unknown> = {}): El => ({
  id,
  kind,
  frame: { x: frame[0], y: frame[1], w: frame[2], h: frame[3] },
  ...patch,
});
const rise = (delay: number) => ({ entrance: { effect: "rise", delay, duration: 0.5 } });
const fade = (delay: number) => ({ entrance: { effect: "fade", delay, duration: 0.6 } });
const centred = { align: "center", valign: "center" } as const;

const canvas = (id: string, title: string, elements: El[], extra: Record<string, unknown> = {}): BlockInput =>
  ({ id, type: "canvas", variant: "default", content: { title, aspect: "16:9", small: "stack", variables: [], triggers: [], elements, ...extra } }) as unknown as BlockInput;

export const CANVAS_CATEGORIES = ["Title", "Core concept", "Comparison", "Process", "Prompt", "Testimonial", "Diagram", "Explore"] as const;
export type CanvasCategory = (typeof CANVAS_CATEGORIES)[number];

const img = (src: string, alt: string, focal = { x: 0.5, y: 0.5 }) => ({ image: { src: `/golden/${src}`, alt, decorative: false, focal } });
const pill = { shape: "pill", surface: "brand", ...centred, states: { hover: { scale: 1.04 } } } as const;
const arrow = (color = "accent") => ({ line: { direction: "horizontal", dash: "solid", weight: 3, color, start: "none", end: "arrow" } });

export const CANVAS_TEMPLATES: { id: string; name: string; description: string; category: CanvasCategory; blocks: () => BlockInput[] }[] = [
  {
    id: "builtin:canvas-compare",
    category: "Comparison",
    name: "Canvas · Do and don't",
    description: "Comparison: what to do and what not to, side by side under a heading.",
    blocks: () => [
      canvas("c1", "Do and don't", [
        el("h", "text", [6, 6, 88, 12], { text: "<p><strong>Giving feedback</strong></p>", textSize: "xl", ...rise(0) }),
        el("lc", "shape", [6, 26, 42, 44], { surface: "brand-tint", textSize: "l", text: "<p><strong>Do</strong></p><p>Describe what you saw and its effect. Ask how they see it.</p>", ...rise(0.15) }),
        el("rc", "shape", [52, 26, 42, 44], { surface: "subtle", textSize: "l", text: "<p><strong>Don't</strong></p><p>Guess at motives or save it all up for the annual review.</p>", ...rise(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-prompt",
    category: "Prompt",
    name: "Canvas · Prompt and reveal",
    description: "Prompt: a question to think about, and a button that reveals an answer.",
    blocks: () => [
      canvas(
        "c2",
        "Think about it",
        [
          el("bg", "shape", [0, 0, 100, 100], { gradient: { from: "#1e3a8a", to: "#0e7490", angle: 135 } }),
          el("q", "shape", [10, 14, 80, 36], { surface: "raised", shadow: true, textSize: "l", ...centred, text: "<p>A customer is angry about a late delivery. What do you say first?</p>", ...rise(0) }),
          el("b", "button", [38, 56, 24, 11], { text: "Reveal an answer", surface: "brand", shape: "pill", ...centred, states: { hover: { scale: 1.04 } }, ...rise(0.2) }),
          el("a", "shape", [10, 72, 80, 20], { surface: "brand-tint", ...centred, hidden: true, text: "<p>Acknowledge it before explaining: “I'm sorry it's late. Let's sort it out.”</p>" }),
        ],
        { triggers: [{ id: "t1", on: "click", element: "b", actions: [{ do: "show", target: "a" }, { do: "complete" }] }] },
      ),
    ],
  },
  {
    id: "builtin:canvas-steps",
    category: "Process",
    name: "Canvas · Three steps",
    description: "Core concept: three numbered step cards joined by arrows.",
    blocks: () => [
      canvas(
        "c3",
        "Three steps",
        [
          el("h", "text", [6, 6, 88, 12], { text: "<p><strong>How the process works</strong></p>", textSize: "xl", align: "center", ...rise(0) }),
          ...[
            ["Plan", "Agree what good looks like."],
            ["Do", "Try it on something small."],
            ["Review", "Keep what worked."],
          ].map(([t, d], i) =>
            el(`s${i}`, "shape", [5 + i * 31, 26, 28, 60], { surface: i === 1 ? "brand" : "brand-tint", shadow: i === 1, ...centred, textSize: "l", text: `<p>Step ${i + 1}</p><p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.15 + i * 0.25) }),
          ),
          el("a1", "line", [33.5, 53, 2.5, 6], { line: { direction: "horizontal", dash: "solid", weight: 3, color: "accent", start: "none", end: "arrow" }, ...fade(0.35) }),
          el("a2", "line", [64.5, 53, 2.5, 6], { line: { direction: "horizontal", dash: "solid", weight: 3, color: "accent", start: "none", end: "arrow" }, ...fade(0.6) }),
        ],
      ),
    ],
  },
  {
    id: "builtin:canvas-testimonial",
    category: "Testimonial",
    name: "Canvas · Testimonial",
    description: "Testimonial: a portrait, a speech bubble with the quote, and who said it.",
    blocks: () => [
      canvas("c4", "What people say", [
        el("p", "image", [8, 16, 26, 46], { shape: "circle", image: { src: "/golden/portrait.jpg", alt: "Portrait of the speaker", decorative: false, focal: { x: 0.5, y: 0.35 } }, ...fade(0) }),
        el("n", "text", [6, 66, 30, 16], { align: "center", text: "<p><strong>Sam Rivera</strong></p><p>Team lead, Operations</p>", textSize: "s", ...fade(0.2) }),
        el("q", "shape", [40, 12, 54, 58], { shape: "speech", surface: "raised", shadow: true, textSize: "l", valign: "center", text: "<p>“The weekly check-ins changed how our team works. Problems come up in days, not months.”</p>", ...rise(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-hub",
    category: "Diagram",
    name: "Canvas · Hub and spokes",
    description: "Diagram: a central idea with four connected parts.",
    blocks: () => [
      canvas("c5", "Hub and spokes", [
        el("l1", "line", [30, 22, 16, 24], { line: { direction: "down", dash: "dashed", weight: 2, color: "muted", start: "none", end: "none" } }),
        el("l2", "line", [54, 22, 16, 24], { line: { direction: "up", dash: "dashed", weight: 2, color: "muted", start: "none", end: "none" } }),
        el("l3", "line", [30, 54, 16, 24], { line: { direction: "up", dash: "dashed", weight: 2, color: "muted", start: "none", end: "none" } }),
        el("l4", "line", [54, 54, 16, 24], { line: { direction: "down", dash: "dashed", weight: 2, color: "muted", start: "none", end: "none" } }),
        el("c", "shape", [38, 30, 24, 40], { shape: "circle", surface: "brand", textSize: "l", ...centred, text: "<p><strong>Customer</strong></p>", ...rise(0) }),
        ...[
          ["s1", 4, 6, "Listen"],
          ["s2", 70, 6, "Respond"],
          ["s3", 4, 74, "Follow up"],
          ["s4", 70, 74, "Learn"],
        ].map(([id, x, y, label], i) => el(id as string, "shape", [x as number, y as number, 26, 20], { shape: "pill", surface: "raised", outline: true, textSize: "l", ...centred, text: `<p>${label}</p>`, ...rise(0.2 + i * 0.15) })),
      ]),
    ],
  },
  {
    id: "builtin:canvas-stat",
    category: "Core concept",
    name: "Canvas · Big number",
    description: "Core concept: one striking number on a gradient, with what it means.",
    blocks: () => [
      canvas("c6", "Key figure", [
        el("bg", "shape", [0, 0, 100, 100], { gradient: { from: "#4c1d95", to: "#be185d", angle: 120 } }),
        el("n", "shape", [8, 18, 42, 60], { shape: "burst", surface: "raised", textSize: "display", ...centred, text: "<p>72%</p>", ...rise(0) }),
        el("t", "shape", [54, 26, 40, 44], { surface: "raised", valign: "center", textSize: "l", text: "<p>of new starters say a buddy made their first month easier.</p>", ...rise(0.25) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-myth",
    category: "Prompt",
    name: "Canvas · Myth or fact",
    description: "Prompt: a statement to judge, two buttons, and feedback for each.",
    blocks: () => [
      canvas(
        "c7",
        "Myth or fact",
        [
          el("s", "shape", [8, 8, 84, 30], { surface: "raised", shadow: true, textSize: "l", ...centred, text: "<p>“Multitasking makes you more productive.”</p>", ...rise(0) }),
          el("bm", "button", [26, 44, 22, 11], { text: "Myth", surface: "brand", shape: "pill", ...centred, states: { hover: { scale: 1.04 } }, ...rise(0.15) }),
          el("bf", "button", [52, 44, 22, 11], { text: "Fact", surface: "brand", shape: "pill", ...centred, states: { hover: { scale: 1.04 } }, ...rise(0.25) }),
          el("fm", "shape", [8, 62, 84, 30], { surface: "brand-tint", ...centred, hidden: true, text: "<p><strong>Right: it's a myth.</strong> Switching tasks costs time and attention every time.</p>" }),
          el("ff", "shape", [8, 62, 84, 30], { surface: "subtle", ...centred, hidden: true, text: "<p><strong>Not quite: it's a myth.</strong> Switching tasks costs time and attention every time.</p>" }),
        ],
        {
          triggers: [
            { id: "t1", on: "click", element: "bm", actions: [{ do: "hide", target: "ff" }, { do: "show", target: "fm" }, { do: "complete" }] },
            { id: "t2", on: "click", element: "bf", actions: [{ do: "hide", target: "fm" }, { do: "show", target: "ff" }, { do: "complete" }] },
          ],
        },
      ),
    ],
  },
  {
    id: "builtin:canvas-video-notes",
    category: "Core concept",
    name: "Canvas · Video with notes",
    description: "A short video beside the three things to look out for.",
    blocks: () => [
      canvas("c8", "Watch and notice", [
        el("v", "video", [4, 8, 56, 84], { video: "/golden/sbi-intro.mp4", captionsSrc: "/golden/sbi-intro.vtt", label: "Introduction video", ...fade(0) }),
        el("h", "text", [64, 8, 32, 12], { text: "<p><strong>Look out for</strong></p>", textSize: "l", ...rise(0.2) }),
        ...["How the situation is described", "The behaviour, not the person", "The impact it had"].map((t, i) =>
          el(`p${i}`, "shape", [64, 24 + i * 23, 32, 19], { surface: "subtle", valign: "center", text: `<p>${t}</p>`, ...rise(0.3 + i * 0.15) }),
        ),
      ]),
    ],
  },
  /* ------------------------------------------------------------------ Title */
  {
    id: "builtin:canvas-title-photo",
    category: "Title",
    name: "Canvas · Title on a photo",
    description: "Title: a full-width photo with the title on a dark panel.",
    blocks: () => [
      canvas("t1", "Lesson title", [
        el("p", "image", [0, 0, 100, 100], { ...img("meeting-room.jpg", "An empty meeting room"), ...fade(0) }),
        el("panel", "shape", [5, 52, 58, 40], { surface: "inverse", valign: "center", textSize: "l", text: "<p>Module 2</p><p><strong>Meetings worth having</strong></p>", ...rise(0.2) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-title-split",
    category: "Title",
    name: "Canvas · Split title",
    description: "Title: a label, a big title and an introduction beside a photo.",
    blocks: () => [
      canvas("t2", "Lesson title", [
        el("p", "image", [54, 0, 46, 100], { ...img("writing-group.jpg", "A group writing notes together"), ...fade(0) }),
        el("eyebrow", "text", [6, 16, 42, 8], { textSize: "s", text: "<p><strong>LESSON 1</strong></p>", ...rise(0.1) }),
        el("title", "text", [6, 26, 44, 32], { textSize: "display", text: "<p>Start with why</p>", ...rise(0.2) }),
        el("intro", "text", [6, 62, 42, 24], { text: "<p>Why this matters, and what you'll be able to do by the end.</p>", ...rise(0.35) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-title-gradient",
    category: "Title",
    name: "Canvas · Title card",
    description: "Title: a centred card on a colour gradient.",
    blocks: () => [
      canvas("t3", "Lesson title", [
        el("bg", "shape", [0, 0, 100, 100], { gradient: { from: "#0f766e", to: "#1d4ed8", angle: 140 } }),
        el("card", "shape", [18, 20, 64, 60], { surface: "raised", shadow: true, ...centred, textSize: "xl", text: "<p>The first ninety days</p>", ...rise(0) }),
        el("sub", "text", [24, 62, 52, 10], { align: "center", textSize: "s", surface: "raised", text: "<p>A guide for new team leads</p>", ...rise(0.2) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-title-chapter",
    category: "Title",
    name: "Canvas · Chapter opener",
    description: "Title: a large chapter number, the title and a rule.",
    blocks: () => [
      canvas("t4", "Chapter opener", [
        el("n", "text", [6, 10, 30, 50], { textSize: "display", text: "<p><strong>02</strong></p>", ...rise(0) }),
        el("rule", "line", [6, 60, 30, 4], { line: { direction: "horizontal", dash: "solid", weight: 4, color: "accent", start: "none", end: "none" }, ...fade(0.2) }),
        el("title", "text", [40, 18, 54, 22], { textSize: "xl", text: "<p>Running the meeting</p>", ...rise(0.25) }),
        el("intro", "text", [40, 44, 52, 30], { textSize: "l", text: "<p>Keep it on time, on topic, and make sure every voice is heard.</p>", ...rise(0.4) }),
      ]),
    ],
  },
  /* ----------------------------------------------------------- Core concept */
  {
    id: "builtin:canvas-definition",
    category: "Core concept",
    name: "Canvas · Definition",
    description: "Core concept: a term, what it means, and an example.",
    blocks: () => [
      canvas("k1", "Definition", [
        el("term", "text", [6, 8, 88, 14], { textSize: "xl", text: "<p>Psychological safety</p>", ...rise(0) }),
        el("def", "shape", [6, 28, 52, 62], { surface: "brand-tint", textSize: "l", valign: "center", text: "<p><strong>What it means</strong></p><p>Believing you won't be punished for speaking up with ideas, questions or mistakes.</p>", ...rise(0.15) }),
        el("ex", "shape", [62, 28, 32, 62], { surface: "subtle", valign: "center", text: "<p><strong>For example</strong></p><p>A new starter says “I don't follow” in a meeting, and the team slows down.</p>", ...rise(0.3) }),
        el("i", "icon", [86, 31, 6, 10], { icon: "lightbulb", ...fade(0.4) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-three-icons",
    category: "Core concept",
    name: "Canvas · Three ideas",
    description: "Core concept: three columns, each with an icon, a heading and a line of text.",
    blocks: () => [
      canvas("k2", "Three ideas", [
        el("h", "text", [6, 6, 88, 12], { textSize: "xl", align: "center", text: "<p>What makes a good check-in</p>", ...rise(0) }),
        ...[
          ["calendar", "Regular", "Same time each week, so it never needs arranging."],
          ["message", "Two-way", "They bring the agenda; you mostly listen."],
          ["target", "Focused", "One or two things that matter this week."],
        ].flatMap(([icon, t, d], i) => [
          el(`i${i}`, "icon", [14 + i * 29, 26, 14, 20], { icon, ...rise(0.15 + i * 0.15) }),
          el(`t${i}`, "text", [6 + i * 30, 50, 28, 40], { align: "center", text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.2 + i * 0.15) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-takeaway",
    category: "Core concept",
    name: "Canvas · Key takeaway",
    description: "Core concept: one sentence to remember, beside a photo.",
    blocks: () => [
      canvas("k3", "Key takeaway", [
        el("p", "image", [0, 0, 44, 100], { ...img("sticky-wall.jpg", "A wall of sticky notes"), ...fade(0) }),
        el("label", "text", [50, 18, 44, 8], { textSize: "s", text: "<p><strong>KEY TAKEAWAY</strong></p>", ...rise(0.1) }),
        el("t", "shape", [50, 30, 44, 52], { surface: "brand", textSize: "xl", valign: "center", text: "<p>Write it down where everyone can see it.</p>", ...rise(0.25) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-numbers",
    category: "Core concept",
    name: "Canvas · Three numbers",
    description: "Core concept: three figures that tell the story, with what each means.",
    blocks: () => [
      canvas("k4", "By the numbers", [
        el("h", "text", [6, 8, 88, 12], { textSize: "xl", text: "<p>By the numbers</p>", ...rise(0) }),
        ...[
          ["4×", "more likely to act on specific feedback"],
          ["48 h", "while feedback still feels relevant"],
          ["72%", "want more of it from their manager"],
        ].map(([n, d], i) =>
          el(`n${i}`, "shape", [6 + i * 30, 30, 28, 58], { surface: i === 1 ? "brand" : "raised", shadow: i !== 1, valign: "center", textSize: "l", text: `<p><strong>${n}</strong></p><p>${d}</p>`, ...rise(0.15 + i * 0.15) }),
        ),
      ]),
    ],
  },
  /* ------------------------------------------------------------- Comparison */
  {
    id: "builtin:canvas-before-after",
    category: "Comparison",
    name: "Canvas · Before and after",
    description: "Comparison: how it was, an arrow, and how it is now.",
    blocks: () => [
      canvas("m1", "Before and after", [
        el("b", "shape", [6, 18, 38, 64], { surface: "subtle", valign: "center", textSize: "l", text: "<p><strong>Before</strong></p><p>Hour-long status meetings where most people just listen.</p>", ...rise(0) }),
        el("a", "line", [46, 46, 8, 8], { ...arrow(), ...fade(0.3) }),
        el("n", "shape", [56, 18, 38, 64], { surface: "brand-tint", outline: true, valign: "center", textSize: "l", text: "<p><strong>After</strong></p><p>A shared update doc, and fifteen minutes for real problems.</p>", ...rise(0.45) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-pros-cons",
    category: "Comparison",
    name: "Canvas · Pros and cons",
    description: "Comparison: what's good and what to watch for, side by side.",
    blocks: () => [
      canvas("m2", "Pros and cons", [
        el("h", "text", [6, 6, 88, 12], { textSize: "xl", text: "<p>Working fully remote</p>", ...rise(0) }),
        el("pi", "icon", [6, 24, 5, 9], { icon: "check", ...rise(0.1) }),
        el("ph", "text", [12, 25, 30, 8], { text: "<p><strong>Pros</strong></p>", ...rise(0.1) }),
        el("pl", "shape", [6, 36, 42, 56], { surface: "brand-tint", text: "<ul><li>No commute</li><li>Fewer interruptions</li><li>Hire from anywhere</li></ul>", ...rise(0.2) }),
        el("ci", "icon", [52, 24, 5, 9], { icon: "alert", ...rise(0.25) }),
        el("ch", "text", [58, 25, 30, 8], { text: "<p><strong>Watch for</strong></p>", ...rise(0.25) }),
        el("cl", "shape", [52, 36, 42, 56], { surface: "subtle", text: "<ul><li>Isolation</li><li>Meetings that sprawl</li><li>Time zones</li></ul>", ...rise(0.35) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-options",
    category: "Comparison",
    name: "Canvas · Three options",
    description: "Comparison: three choices, with the recommended one highlighted.",
    blocks: () => [
      canvas("m3", "Choose a format", [
        el("h", "text", [6, 6, 88, 12], { textSize: "xl", align: "center", text: "<p>Which format fits?</p>", ...rise(0) }),
        ...[
          ["Email", "For news nobody needs to discuss."],
          ["Stand-up", "For quick updates and blockers. <strong>Most teams start here.</strong>"],
          ["Workshop", "For decisions that need everyone."],
        ].map(([t, d], i) =>
          el(`o${i}`, "shape", [6 + i * 30, i === 1 ? 24 : 28, 28, i === 1 ? 68 : 60], { surface: i === 1 ? "brand" : "raised", shadow: true, outline: i === 1, ...centred, text: `<p><strong>${t}</strong></p><p>${d}</p>`, ...rise(0.15 + i * 0.15) }),
        ),
      ]),
    ],
  },
  /* ---------------------------------------------------------------- Process */
  {
    id: "builtin:canvas-timeline",
    category: "Process",
    name: "Canvas · Timeline",
    description: "Process: four milestones along a line.",
    blocks: () => [
      canvas("p1", "Timeline", [
        el("h", "text", [6, 6, 88, 12], { textSize: "xl", text: "<p>Your first month</p>", ...rise(0) }),
        el("line", "line", [8, 47, 84, 6], { line: { direction: "horizontal", dash: "solid", weight: 3, color: "muted", start: "none", end: "arrow" }, ...fade(0.1) }),
        ...[
          ["Day 1", "Meet your buddy"],
          ["Week 1", "Shadow the team"],
          ["Week 2", "Your first project"],
          ["Week 4", "Check-in with your lead"],
        ].flatMap(([when, what], i) => [
          el(`d${i}`, "shape", [12 + i * 22, 45, 3.4, 6], { shape: "circle", surface: "brand", ...fade(0.2 + i * 0.2) }),
          el(`t${i}`, "text", [6 + i * 22, i % 2 ? 58 : 22, 20, 18], { align: "center", text: `<p><strong>${when}</strong></p><p>${what}</p>`, ...rise(0.25 + i * 0.2) }),
        ]),
      ]),
    ],
  },
  {
    id: "builtin:canvas-cycle",
    category: "Process",
    name: "Canvas · Cycle",
    description: "Process: four stages that repeat, joined by arrows.",
    blocks: () => [
      canvas("p2", "The cycle", [
        ...[
          [38, 4, "Plan"],
          [68, 38, "Do"],
          [38, 72, "Check"],
          [8, 38, "Adjust"],
        ].map(([x, y, t], i) => el(`s${i}`, "shape", [x as number, y as number, 24, 22], { shape: "pill", surface: i === 0 ? "brand" : "raised", outline: i !== 0, ...centred, textSize: "l", text: `<p>${t}</p>`, ...rise(i * 0.2) })),
        el("a0", "line", [62, 18, 10, 18], { line: { direction: "down", dash: "solid", weight: 3, color: "accent", start: "none", end: "arrow" }, ...fade(0.3) }),
        el("a1", "line", [62, 62, 10, 14], { line: { direction: "up", dash: "solid", weight: 3, color: "accent", start: "arrow", end: "none" }, ...fade(0.5) }),
        el("a2", "line", [28, 62, 10, 14], { line: { direction: "down", dash: "solid", weight: 3, color: "accent", start: "arrow", end: "none" }, ...fade(0.7) }),
        el("a3", "line", [28, 18, 10, 18], { line: { direction: "up", dash: "solid", weight: 3, color: "accent", start: "none", end: "arrow" }, ...fade(0.9) }),
        el("c", "text", [36, 42, 28, 14], { align: "center", textSize: "s", text: "<p>Repeat every sprint</p>", ...fade(1) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-click-steps",
    category: "Process",
    name: "Canvas · Step by step",
    description: "Process: numbered buttons; each shows its step in the panel.",
    blocks: () => {
      const steps = [
        ["Notice", "Spot the moment: what happened, and when."],
        ["Describe", "Say what you saw, not what you think it means."],
        ["Explain", "Share the effect it had on you or the team."],
        ["Ask", "Hear their side before agreeing next steps."],
      ];
      return [
        canvas(
          "p3",
          "Step by step",
          [
            el("h", "text", [6, 6, 88, 12], { textSize: "xl", text: "<p>Four steps to useful feedback</p>", ...rise(0) }),
            ...steps.map(([t], i) => el(`b${i}`, "button", [6, 24 + i * 18, 30, 14], { ...pill, surface: "raised", outline: true, text: `${i + 1}. ${t}`, states: { hover: { scale: 1.03 }, visited: { surface: "brand-tint", outline: false } }, ...rise(0.1 + i * 0.1) })),
            el("hint", "shape", [42, 24, 52, 68], { surface: "subtle", ...centred, text: "<p>Select a step.</p>" }),
            ...steps.map(([t, d], i) => el(`p${i}`, "shape", [42, 24, 52, 68], { surface: "brand-tint", valign: "center", textSize: "l", hidden: true, text: `<p><strong>${i + 1}. ${t}</strong></p><p>${d}</p>` })),
          ],
          {
            triggers: steps.map((_, i) => ({
              id: `t${i}`,
              on: "click",
              element: `b${i}`,
              actions: [{ do: "hide", target: "hint" }, ...steps.map((__, j) => ({ do: j === i ? "show" : "hide", target: `p${j}` }))],
            })),
          },
        ),
      ];
    },
  },
  /* ----------------------------------------------------------------- Prompt */
  {
    id: "builtin:canvas-reflect",
    category: "Prompt",
    name: "Canvas · Reflect",
    description: "Prompt: a question to think about, then what experienced people say.",
    blocks: () => [
      canvas(
        "r1",
        "Reflect",
        [
          el("i", "icon", [6, 10, 7, 12], { icon: "message", ...rise(0) }),
          el("q", "text", [15, 10, 79, 26], { textSize: "xl", text: "<p>Think of the best meeting you've been to. What made it work?</p>", ...rise(0.1) }),
          el("b", "button", [15, 42, 30, 11], { ...pill, text: "See what others said", ...rise(0.25) }),
          el("a", "shape", [15, 60, 79, 32], { surface: "subtle", valign: "center", hidden: true, text: "<p>“Everyone knew why they were there.” “It ended early.” “We left with a decision.”</p>" }),
        ],
        { triggers: [{ id: "t1", on: "click", element: "b", actions: [{ do: "show", target: "a" }, { do: "complete" }] }] },
      ),
    ],
  },
  {
    id: "builtin:canvas-what-first",
    category: "Prompt",
    name: "Canvas · What would you do?",
    description: "Prompt: a situation, three choices, and feedback for each.",
    blocks: () => {
      const options = [
        ["Reply to the email with the fix", "Quick, but the customer still doesn't know you understand the problem."],
        ["Call the customer", "Best: a voice shows you care, and you can ask what they need."],
        ["Escalate to your manager", "Only if you can't help: it adds a delay for the customer."],
      ];
      return [
        canvas(
          "r2",
          "What would you do?",
          [
            el("s", "shape", [6, 6, 88, 22], { surface: "raised", shadow: true, valign: "center", textSize: "l", text: "<p>A long-standing customer emails, upset that an order arrived broken. What do you do first?</p>", ...rise(0) }),
            ...options.map(([t], i) => el(`o${i}`, "button", [6, 34 + i * 13, 42, 11], { ...pill, surface: "raised", outline: true, text: t, states: { hover: { scale: 1.02 }, selected: { surface: "brand" } }, ...rise(0.15 + i * 0.1) })),
            ...options.map(([, f], i) => el(`f${i}`, "shape", [52, 34, 42, 37], { surface: i === 1 ? "brand-tint" : "subtle", valign: "center", hidden: true, text: `<p>${f}</p>` })),
          ],
          {
            triggers: options.map((_, i) => ({
              id: `t${i}`,
              on: "click",
              element: `o${i}`,
              actions: [...options.flatMap((__, j) => (j === i ? [{ do: "show", target: `f${j}` }, { do: "set-state", target: `o${j}`, state: "selected" }] : [{ do: "hide", target: `f${j}` }, { do: "set-state", target: `o${j}`, state: "normal" }])), { do: "complete" }],
            })),
          },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-conversation",
    category: "Prompt",
    name: "Canvas · Conversation",
    description: "Prompt: a photo, what someone says to you, and two ways to reply.",
    blocks: () => [
      canvas(
        "r3",
        "Conversation",
        [
          el("p", "image", [0, 0, 40, 100], { ...img("hallway-chat.jpg", "Two colleagues talking in a hallway", { x: 0.5, y: 0.4 }), ...fade(0) }),
          el("say", "shape", [44, 6, 52, 28], { shape: "speech", surface: "raised", shadow: true, valign: "center", text: "<p>“Have you got a minute? I'm not sure I can hit Friday's deadline.”</p>", ...rise(0.2) }),
          el("a", "button", [44, 40, 52, 11], { ...pill, surface: "raised", outline: true, text: "“What's getting in the way?”", ...rise(0.35) }),
          el("b", "button", [44, 54, 52, 11], { ...pill, surface: "raised", outline: true, text: "“It has to be Friday, sorry.”", ...rise(0.45) }),
          el("fa", "shape", [44, 70, 52, 24], { surface: "brand-tint", valign: "center", hidden: true, text: "<p><strong>Good choice.</strong> Asking keeps them talking, and you may find a fix together.</p>" }),
          el("fb", "shape", [44, 70, 52, 24], { surface: "subtle", valign: "center", hidden: true, text: "<p><strong>Try again.</strong> Closing it down means you'll hear about the next problem late.</p>" }),
        ],
        {
          triggers: [
            { id: "t1", on: "click", element: "a", actions: [{ do: "hide", target: "fb" }, { do: "show", target: "fa" }, { do: "complete" }] },
            { id: "t2", on: "click", element: "b", actions: [{ do: "hide", target: "fa" }, { do: "show", target: "fb" }] },
          ],
        },
      ),
    ],
  },
  /* ------------------------------------------------------------ Testimonial */
  {
    id: "builtin:canvas-big-quote",
    category: "Testimonial",
    name: "Canvas · Big quote",
    description: "Testimonial: one quote set large, and who said it.",
    blocks: () => [
      canvas("q1", "Quote", [
        el("bg", "shape", [0, 0, 100, 100], { surface: "brand-tint" }),
        el("i", "icon", [8, 10, 8, 14], { icon: "sparkles", ...fade(0) }),
        el("q", "text", [8, 28, 84, 44], { textSize: "xl", text: "<p>The best feedback I ever got took thirty seconds, and I still think about it.</p>", ...rise(0.15) }),
        el("who", "text", [8, 76, 60, 14], { text: "<p><strong>Priya Shah</strong> · Product designer</p>", ...rise(0.3) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-voices",
    category: "Testimonial",
    name: "Canvas · Three voices",
    description: "Testimonial: three short quotes, each with a portrait.",
    blocks: () => [
      canvas("q2", "What people say", [
        ...[
          ["portrait.jpg", "“I finally know what my manager expects.”", "Jo, Support"],
          ["note-taker.jpg", "“Check-ins went from dreaded to useful.”", "Ade, Engineering"],
          ["cafe-meeting.jpg", "“Problems come up early now.”", "Lin, Sales"],
        ].flatMap(([src = "", q, who = ""], i) => [
          el(`p${i}`, "image", [12 + i * 30, 8, 16, 28], { shape: "circle", ...img(src, `Portrait of ${who.split(",")[0]}`, { x: 0.5, y: 0.35 }), ...fade(i * 0.15) }),
          el(`q${i}`, "shape", [5 + i * 30, 40, 30, 52], { surface: "raised", shadow: true, ...centred, text: `<p>${q}</p><p><strong>${who}</strong></p>`, ...rise(0.1 + i * 0.15) }),
        ]),
      ]),
    ],
  },
  /* ---------------------------------------------------------------- Diagram */
  {
    id: "builtin:canvas-venn",
    category: "Diagram",
    name: "Canvas · Overlap",
    description: "Diagram: two overlapping circles and what sits between them.",
    blocks: () => [
      canvas("g1", "Where they meet", [
        el("a", "shape", [14, 8, 42, 76], { shape: "circle", surface: "brand-tint", opacity: 0.9, valign: "center", textSize: "l", text: "<p><strong>What you enjoy</strong></p>", ...rise(0) }),
        el("b", "shape", [44, 8, 42, 76], { shape: "circle", surface: "subtle", opacity: 0.9, valign: "center", align: "end", textSize: "l", text: "<p><strong>What the team needs</strong></p>", ...rise(0.2) }),
        el("m", "shape", [41, 38, 18, 16], { shape: "pill", surface: "brand", ...centred, text: "<p><strong>Your focus</strong></p>", ...rise(0.45) }),
        el("cap", "text", [10, 88, 80, 9], { align: "center", textSize: "s", text: "<p>Look for work in the overlap: it's where people do their best.</p>", ...fade(0.6) }),
      ]),
    ],
  },
  {
    id: "builtin:canvas-funnel",
    category: "Diagram",
    name: "Canvas · Funnel",
    description: "Diagram: stages that narrow from many to few.",
    blocks: () => [
      canvas("g2", "Funnel", [
        ...[
          ["Ideas", "everything anyone suggests"],
          ["Shortlist", "worth a closer look"],
          ["Trials", "tested with real users"],
          ["Launch", "what ships"],
        ].map(([t, d], i) => el(`f${i}`, "shape", [8 + i * 9, 6 + i * 23, 84 - i * 18, 19], { shape: "pill", surface: i === 3 ? "brand" : i % 2 ? "subtle" : "brand-tint", ...centred, text: `<p><strong>${t}</strong>: ${d}</p>`, ...rise(i * 0.18) })),
      ]),
    ],
  },
  /* ---------------------------------------------------------------- Explore */
  {
    id: "builtin:canvas-hotspots",
    category: "Explore",
    name: "Canvas · Explore a photo",
    description: "Explore: numbered markers on a photo; each shows a note beside it.",
    blocks: () => {
      const spots = [
        [24, 24, "The agenda", "On the wall where everyone can see it, not in someone's inbox."],
        [46, 50, "The timekeeper", "One person watches the clock, so the chair can listen."],
        [12, 70, "The parking board", "Good ideas that are off-topic go here for later."],
      ] as const;
      return [
        canvas(
          "x1",
          "Explore the room",
          [
            el("p", "image", [0, 0, 64, 100], { ...img("round-table.jpg", "A team around a table in a meeting room"), ...fade(0) }),
            ...spots.map(([x, y, t], i) => el(`m${i}`, "button", [x, y, 6, 10.5], { shape: "circle", surface: "brand", ...centred, text: `${i + 1}`, label: t, states: { hover: { scale: 1.12 }, visited: { surface: "inverse" } }, ...rise(0.3 + i * 0.12) })),
            el("hint", "shape", [68, 8, 28, 84], { surface: "subtle", ...centred, text: "<p>Select a number on the photo.</p>" }),
            ...spots.map(([, , t, d], i) => el(`n${i}`, "shape", [68, 8, 28, 84], { surface: "raised", shadow: true, valign: "center", hidden: true, text: `<p><strong>${i + 1}. ${t}</strong></p><p>${d}</p>` })),
          ],
          {
            triggers: spots.map((_, i) => ({ id: `t${i}`, on: "click", element: `m${i}`, actions: [{ do: "hide", target: "hint" }, ...spots.map((__, j) => ({ do: j === i ? "show" : "hide", target: `n${j}` }))] })),
          },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-flip",
    category: "Explore",
    name: "Canvas · Flip cards",
    description: "Explore: three cards; select one to turn it over.",
    blocks: () => {
      const cards = [
        ["Agenda", "Sent a day before, with the decision you need."],
        ["Timebox", "Every item gets minutes, and someone watches them."],
        ["Actions", "Who does what by when, written down before you leave."],
      ];
      return [
        canvas(
          "x2",
          "Flip cards",
          [
            el("h", "text", [6, 6, 88, 12], { textSize: "xl", text: "<p>Three habits of good meetings</p>", ...rise(0) }),
            ...cards.flatMap(([front, back], i) => [
              el(`f${i}`, "button", [6 + i * 30, 26, 28, 64], { surface: "brand", ...centred, textSize: "l", text: front, label: `${front}: turn over`, states: { hover: { scale: 1.03 } }, ...rise(0.15 + i * 0.12) }),
              el(`b${i}`, "button", [6 + i * 30, 26, 28, 64], { surface: "raised", outline: true, ...centred, hidden: true, text: back, label: `${back} (turn back)` }),
            ]),
          ],
          {
            triggers: cards.flatMap((_, i) => [
              { id: `tf${i}`, on: "click", element: `f${i}`, actions: [{ do: "hide", target: `f${i}` }, { do: "show", target: `b${i}` }] },
              { id: `tb${i}`, on: "click", element: `b${i}`, actions: [{ do: "hide", target: `b${i}` }, { do: "show", target: `f${i}` }] },
            ]),
          },
        ),
      ];
    },
  },
  {
    id: "builtin:canvas-tabs",
    category: "Explore",
    name: "Canvas · Tabs",
    description: "Explore: three buttons across the top switch what the panel shows.",
    blocks: () => {
      const tabs = [
        ["Before", "Send the agenda a day ahead, and say what you need decided."],
        ["During", "Keep to time, and park anything off-topic for later."],
        ["After", "Share the actions the same day, with a name and a date on each."],
      ];
      return [
        canvas(
          "x3",
          "Before, during, after",
          [
            ...tabs.map(([t], i) => el(`b${i}`, "button", [6 + i * 30, 6, 28, 11], { ...pill, surface: "raised", outline: true, text: t, states: { hover: { scale: 1.03 }, selected: { surface: "brand", outline: false } }, ...rise(i * 0.1) })),
            el("p", "image", [6, 24, 40, 70], { ...img("flipchart.jpg", "A flip chart with meeting notes"), ...fade(0.2) }),
            ...tabs.map(([t, d], i) => el(`d${i}`, "shape", [50, 24, 44, 70], { surface: "subtle", valign: "center", textSize: "l", hidden: i !== 0, text: `<p><strong>${t}</strong></p><p>${d}</p>` })),
          ],
          {
            triggers: [{ id: "start", on: "enter-view", actions: [{ do: "set-state", target: "b0", state: "selected" }] }, ...tabs.map((_, i) => ({
              id: `t${i}`,
              on: "click",
              element: `b${i}`,
              actions: tabs.flatMap((__, j) => [
                { do: j === i ? "show" : "hide", target: `d${j}` },
                { do: "set-state", target: `b${j}`, state: j === i ? "selected" : "normal" },
              ]),
            }))],
          },
        ),
      ];
    },
  },
];
