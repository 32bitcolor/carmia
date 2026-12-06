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

export const CANVAS_TEMPLATES: { id: string; name: string; description: string; blocks: () => BlockInput[] }[] = [
  {
    id: "builtin:canvas-compare",
    name: "Canvas · Do and don't",
    description: "Comparison: two columns with icons, a divider between them.",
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
];
