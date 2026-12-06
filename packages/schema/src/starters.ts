import {
  AccordionBlock, ContinueBlock, DividerBlock, FlashcardsBlock, ImageBlock, KnowledgeCheckBlock, ListBlock, NoteBlock, ProcessBlock,
  QuoteBlock, StatementBlock, StatsBlock, TabsBlock, TextBlock, GalleryBlock, ButtonBlock, VideoBlock, TableBlock, AudioBlock, EmbedBlock, AttachmentBlock, StorylineBlock,
  CodeSnippetBlock, LabeledGraphicBlock, SortingBlock, ScenarioBlock, ChartBlock, CodeBlockBlock, MathBlock, BeforeAfterBlock, CardsBlock, HeroBlock, ScrollytellingBlock, InteractiveVideoBlock, CanvasBlock, SurveyBlock, type BlockInput, type BlockType,
} from "./blocks.ts";
import type { QuestionInput, QuestionKind } from "./questions.ts";

/** Per-type Zod schemas (used by the editor's generated inspector and by MCP tool docs). */
export const BLOCK_SCHEMAS = {
  survey: SurveyBlock,
  text: TextBlock,
  statement: StatementBlock,
  note: NoteBlock,
  quote: QuoteBlock,
  list: ListBlock,
  image: ImageBlock,
  divider: DividerBlock,
  continue: ContinueBlock,
  accordion: AccordionBlock,
  tabs: TabsBlock,
  flashcards: FlashcardsBlock,
  process: ProcessBlock,
  stats: StatsBlock,
  gallery: GalleryBlock,
  button: ButtonBlock,
  video: VideoBlock,
  "knowledge-check": KnowledgeCheckBlock,
  table: TableBlock,
  audio: AudioBlock,
  embed: EmbedBlock,
  attachment: AttachmentBlock,
  storyline: StorylineBlock,
  "code-snippet": CodeSnippetBlock,
  "labeled-graphic": LabeledGraphicBlock,
  sorting: SortingBlock,
  scenario: ScenarioBlock,
  chart: ChartBlock,
  "code-block": CodeBlockBlock,
  math: MathBlock,
  "before-after": BeforeAfterBlock,
  cards: CardsBlock,
  hero: HeroBlock,
  scrollytelling: ScrollytellingBlock,
  "interactive-video": InteractiveVideoBlock,
  canvas: CanvasBlock,
} as const;

/** Example content for a new question of a kind (also used to fill the fields when an author switches kind). */
export function starterQuestion(kind: QuestionKind): Omit<QuestionInput, "id"> {
  switch (kind) {
    case "fill-in":
      return { kind, question: "<p>Complete the sentence: the opposite of hot is …</p>", answers: ["cold"] };
    case "matching":
      return { kind, question: "<p>Match each term to its meaning.</p>", pairs: [{ id: uid(), prompt: "Term one", match: "Meaning one" }, { id: uid(), prompt: "Term two", match: "Meaning two" }, { id: uid(), prompt: "Term three", match: "Meaning three" }] };
    case "ordering":
      return { kind, question: "<p>Put these steps in the right order.</p>", sequence: ["First step", "Second step", "Third step"].map((text) => ({ id: uid(), text })) };
    case "hotspot":
      return {
        kind,
        question: "<p>Click the part of the picture that answers the question.</p>",
        image: PLACEHOLDER_IMAGE,
        regions: [
          { id: uid(), label: "The mountain peaks", x: 0.3, y: 0.12, w: 0.4, h: 0.3, correct: true },
          { id: uid(), label: "The lake", x: 0.1, y: 0.62, w: 0.8, h: 0.28 },
        ],
      };
    case "numeric":
      return { kind, question: "<p>Roughly what percentage of … ? Give your best estimate.</p>", numeric: { answer: 40, tolerance: 5, input: "slider", min: 0, max: 100, step: 1, unit: "%" } };
    case "likert":
      return { kind, question: "<p>I feel confident applying this on the job.</p>", scale: { points: 5, low: "Strongly disagree", high: "Strongly agree" } };
    case "reflection":
      return { kind, question: "<p>Think of a recent situation where this applied. What would you do differently now?</p>", sampleAnswer: "<p>A strong answer names the situation, the specific change, and why it would help.</p>" };
    case "multiple":
      return { kind, question: "<p>Which of these apply? Select all that are correct.</p>", choices: [{ id: uid(), text: "<p>A correct answer</p>", correct: true }, { id: uid(), text: "<p>Another correct answer</p>", correct: true }, { id: uid(), text: "<p>A plausible distractor</p>" }] };
    default:
      return { kind: "single", question: "<p>Ask a question about what learners just read.</p>", choices: [{ id: uid(), text: "<p>The correct answer</p>", correct: true }, { id: uid(), text: "<p>A plausible distractor</p>" }, { id: uid(), text: "<p>Another plausible distractor</p>" }], feedback: { correct: "<p>Explain why this is right.</p>", incorrect: "<p>Point learners back to the key idea.</p>" } };
  }
}

/** Switch a question's kind, keeping its text and filling the new kind's fields if they're empty. */
export function withKind<T extends { kind?: QuestionKind; question?: string; choices?: unknown[]; answers?: unknown[]; pairs?: unknown[]; sequence?: unknown[]; regions?: unknown[]; image?: unknown }>(q: T, kind: QuestionKind): T {
  const s = starterQuestion(kind) as Record<string, unknown>;
  const out: Record<string, unknown> = { ...q, kind };
  for (const f of ["choices", "answers", "pairs", "sequence", "regions"] as const) if (!(q[f] as unknown[] | undefined)?.length && s[f]) out[f] = s[f];
  // A hotspot needs a picture to click on; the numeric and scale settings are replaced with sensible examples.
  if (kind === "hotspot" && !q.image) out.image = s.image;
  const n = (q as { numeric?: { answer?: number; unit?: string } }).numeric;
  if (kind === "numeric" && !n?.answer && !n?.unit) out.numeric = s.numeric;
  if (kind === "likert" && !(q as { scale?: unknown }).scale) out.scale = s.scale;
  if (kind === "reflection" && !(q as Record<string, unknown>).sampleAnswer) out.sampleAnswer = s.sampleAnswer;
  // Single choice needs exactly one correct answer; keep the first.
  if (kind === "single" && Array.isArray(out.choices)) {
    let seen = false;
    out.choices = (out.choices as { correct?: boolean }[]).map((c) => {
      const correct = !!c.correct && !seen;
      if (correct) seen = true;
      return { ...c, correct };
    });
  }
  return out as T;
}

const PLACEHOLDER_IMAGE = { src: "/golden/valley.jpg", alt: "Mountains above a lake at dusk", focal: { x: 0.5, y: 0.5 } };
const uid = () => Math.random().toString(36).slice(2, 9);

/**
 * Starter content for a newly inserted block: realistic enough to show the
 * layout, obviously placeholder so authors replace it.
 */
export function starterBlock(type: BlockType): Omit<BlockInput, "id"> {
  switch (type) {
    case "text":
      return { type, variant: "heading-paragraph", content: { heading: "Section heading", body: "<p>Write your content here. Keep paragraphs short and focused on one idea.</p>" } };
    case "statement":
      return { type, variant: "bold", content: { text: "<p>One key idea your learners must remember.</p>" } };
    case "note":
      return { type, variant: "tip", content: { title: "Tip", body: "<p>Add a helpful aside or practical tip.</p>" } };
    case "quote":
      return { type, variant: "classic", content: { text: "<p>A memorable quote from an expert or learner.</p>", name: "Name Surname", role: "Role" } };
    case "survey":
      return {
        type,
        variant: "default",
        content: {
          title: "Quick feedback",
          questions: [
            { id: uid(), kind: "scale", prompt: "<p>How useful was this lesson?</p>", points: 5, lowLabel: "Not useful", highLabel: "Very useful", required: true },
            { id: uid(), kind: "long", prompt: "<p>What would make it better?</p>" },
          ],
        },
      };
    case "list":
      return { type, variant: "bulleted", content: { items: [1, 2, 3].map((n) => ({ id: uid(), text: `<p>Point ${n}</p>` })) } };
    case "image":
      return { type, variant: "centered", content: { image: PLACEHOLDER_IMAGE, caption: "Add a caption" } };
    case "divider":
      return { type, variant: "line", content: {} };
    case "continue":
      return { type, variant: "button", content: { label: "Continue" } };
    case "accordion":
      return { type, variant: "default", content: { items: ["First topic", "Second topic", "Third topic"].map((t) => ({ id: uid(), title: t, body: "<p>Details for this topic.</p>" })) } };
    case "tabs":
      return { type, variant: "underline", content: { items: ["First", "Second", "Third"].map((t) => ({ id: uid(), title: t, body: `<p>Content for the ${t.toLowerCase()} tab.</p>` })) } };
    case "flashcards":
      return { type, variant: "grid", content: { items: [1, 2, 3].map((n) => ({ id: uid(), front: { text: `<p>Term ${n}</p>` }, back: { text: `<p>Definition ${n}</p>` } })) } };
    case "process":
      return { type, variant: "steps", content: { items: ["Plan", "Do", "Review"].map((t) => ({ id: uid(), title: t, body: `<p>Describe the ${t.toLowerCase()} step.</p>` })) } };
    case "stats":
      return { type, variant: "row", content: { items: [{ id: uid(), value: 87, suffix: "%", label: "Describe what this number means" }, { id: uid(), value: 3, suffix: "×", label: "Another headline figure" }] } };
    case "gallery":
      return {
        type,
        variant: "carousel",
        content: {
          items: [
            { id: uid(), image: { src: "/golden/valley.jpg", alt: "Mountains above a lake at dusk" }, caption: "First image" },
            { id: uid(), image: { src: "/golden/canoe.jpg", alt: "Two people in a canoe on a misty lake" }, caption: "Second image" },
            { id: uid(), image: { src: "/golden/waterfall.jpg", alt: "A person in front of a waterfall with a rainbow" }, caption: "Third image" },
          ],
        },
      };
    case "button":
      return { type, variant: "single", content: { items: [{ id: uid(), label: "Open the resource", action: { kind: "url", url: "https://example.com" } }] } };
    case "video":
      return { type, variant: "default", content: { source: "embed", src: "", title: "", caption: "Paste a YouTube or Vimeo link, or upload a video, in the block settings." } };
    case "knowledge-check":
      return {
        type,
        variant: "default",
        style: { surface: "subtle" },
        content: {
          kind: "single",
          question: "<p>Ask a question about what learners just read.</p>",
          choices: [
            { id: uid(), text: "<p>The correct answer</p>", correct: true },
            { id: uid(), text: "<p>A plausible distractor</p>" },
            { id: uid(), text: "<p>Another plausible distractor</p>" },
          ],
          feedback: { correct: "<p>Explain why this is right.</p>", incorrect: "<p>Point learners back to the key idea.</p>" },
        },
      } as Omit<BlockInput, "id">;
    case "table":
      return {
        type, variant: "striped",
        content: { caption: "How the plans compare", header: true, sortable: false, rows: [["Plan", "Users", "Support"], ["Starter", "Up to 10", "Email"], ["Team", "Up to 100", "Chat and email"], ["Enterprise", "Unlimited", "Dedicated manager"]].map((cells) => ({ id: uid(), cells: cells.map((c) => `<p>${c}</p>`) })) },
      };
    case "audio":
      return { type, variant: "default", content: { src: "", title: "", caption: "Upload an audio file in the block settings." } };
    case "embed":
      return { type, variant: "default", content: { url: "", title: "", aspect: "16:9", height: 480, caption: "Paste the address of the page to embed in the block settings." } };
    case "storyline":
      return { type, variant: "default", content: { package: { src: "", name: "" }, title: "", aspect: "16:9", height: 600, caption: "Upload the Storyline web publish (.zip) in the block settings." } };
    case "attachment":
      return { type, variant: "default", content: { file: { src: "", name: "" }, title: "Download the job aid", description: "<p>Keep this one-page summary handy.</p>" } };
    case "code-snippet":
      return { type, variant: "default", content: { language: "javascript", filename: "greet.js", code: 'function greet(name) {\n  return `Hello, ${name}!`;\n}\n\nconsole.log(greet("world"));' } };
    case "labeled-graphic":
      return {
        type, variant: "numbered",
        content: { image: PLACEHOLDER_IMAGE, markers: [{ id: uid(), x: 0.32, y: 0.4, title: "First point", body: "<p>Explain what this part is and why it matters.</p>" }, { id: uid(), x: 0.68, y: 0.62, title: "Second point", body: "<p>Describe the next detail.</p>" }] },
      };
    case "sorting": {
      const a = uid();
      const b = uid();
      return {
        type, variant: "default", style: { surface: "subtle" },
        content: {
          instructions: "<p>Sort each item into the right category.</p>",
          categories: [{ id: a, title: "Fruit" }, { id: b, title: "Vegetable" }],
          items: [["Apple", a], ["Carrot", b], ["Banana", a], ["Broccoli", b]].map(([text, categoryId]) => ({ id: uid(), text: text!, categoryId: categoryId! })),
          feedback: { correct: "<p>All sorted correctly.</p>", incorrect: "<p>Some items are in the wrong place. Try moving them.</p>" },
        },
      };
    }
    case "scenario": {
      const s1 = uid();
      const s2 = uid();
      const s3 = uid();
      return {
        type, variant: "default",
        content: {
          title: "A difficult conversation",
          start: s1,
          scenes: [
            { id: s1, character: { name: "Sam" }, text: "<p>I don't think the deadline is realistic, and nobody asked me.</p>", choices: [{ id: uid(), text: "That sounds frustrating. What would make it work?", next: s2 }, { id: uid(), text: "The deadline is fixed, I'm afraid.", next: s3 }] },
            { id: s2, character: { name: "Sam" }, text: "<p>Thanks for asking. If we cut the reporting feature, we can make it.</p>", choices: [], ending: "good" },
            { id: s3, character: { name: "Sam" }, text: "<p>OK… I'll try.</p>", choices: [], ending: "bad" },
          ],
        },
      };
    }
    case "chart":
      return {
        type, variant: "column",
        content: { title: "Course completions by quarter", labels: ["Q1", "Q2", "Q3", "Q4"], series: [{ id: uid(), name: "2025", values: [120, 180, 210, 260] }, { id: uid(), name: "2026", values: [160, 230, 290, 340] }], source: "Illustrative data" },
      };
    case "code-block":
      return {
        type, variant: "default",
        content: {
          title: "Click counter",
          height: 240,
          html: '<button id="b">Click me</button>\n<p id="out">0 clicks</p>',
          css: "body { font-family: system-ui; display: grid; place-items: center; height: 100vh; margin: 0; }\nbutton { font: inherit; padding: 0.6em 1.2em; }",
          js: 'let n = 0;\ndocument.getElementById("b").onclick = () => {\n  document.getElementById("out").textContent = `${++n} clicks`;\n  if (n === 3) window.parent.postMessage({ type: "complete" }, "*");\n};',
        },
      };
    case "math":
      return { type, variant: "display", content: { latex: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}", caption: "The quadratic formula" } };
    case "before-after":
      return { type, variant: "slider", content: { before: { src: "/golden/desk.jpg", alt: "The desk before" }, after: { src: "/golden/laptop.jpg", alt: "The desk after" }, caption: "Drag the divider to compare" } };
    case "cards":
      return {
        type,
        variant: "icon",
        content: {
          heading: "Three things to remember",
          columns: 3,
          items: [
            { id: uid(), title: "First idea", body: "<p>One sentence that explains it.</p>", icon: "lightbulb" },
            { id: uid(), title: "Second idea", body: "<p>One sentence that explains it.</p>", icon: "target" },
            { id: uid(), title: "Third idea", body: "<p>One sentence that explains it.</p>", icon: "users" },
          ],
        },
      };
    case "scrollytelling":
      return {
        type,
        variant: "side",
        content: {
          heading: "How it works",
          steps: [
            { id: uid(), text: "<p><strong>Step one.</strong> Set the scene: what are we looking at?</p>", image: { ...PLACEHOLDER_IMAGE } },
            { id: uid(), text: "<p><strong>Step two.</strong> Point out the first thing that matters.</p>" },
            { id: uid(), text: "<p><strong>Step three.</strong> Show what changes, and why it matters.</p>", image: { src: "/golden/desk.jpg", alt: "A tidy desk" } },
          ],
        },
      };
    case "interactive-video":
      return {
        type,
        variant: "default",
        content: {
          src: "",
          title: "",
          chapters: [{ id: uid(), time: 0, title: "Introduction" }],
          questions: [{ id: uid(), time: 5, kind: "single", question: "<p>What did you just see?</p>", choices: [{ id: uid(), text: "<p>The right answer</p>", correct: true }, { id: uid(), text: "<p>A plausible distractor</p>" }], feedback: { correct: "<p>Explain why.</p>", incorrect: "<p>Rewatch the last few seconds.</p>" } }],
        },
      };
    case "canvas": {
      // A click-to-reveal starter: three buttons, each showing its card; seeing all three completes the block.
      const [img, title, done] = [uid(), uid(), uid()];
      const spots = [
        { label: "The desk", text: "<p><strong>The desk.</strong> Clear surfaces make it easier to focus.</p>", y: 30 },
        { label: "The light", text: "<p><strong>The light.</strong> Daylight from the side avoids glare on the screen.</p>", y: 44 },
        { label: "The plants", text: "<p><strong>The plants.</strong> A little green makes a space feel calmer.</p>", y: 58 },
      ].map((x) => ({ ...x, btn: uid(), card: uid(), v: uid() }));
      const look = { textSize: "m" as const, align: "start" as const, valign: "center" as const };
      return {
        type,
        variant: "default",
        content: {
          title: "Explore the workspace",
          aspect: "16:9",
          small: "stack",
          variables: spots.map((x) => ({ id: x.v, name: x.label.replace(/^The /, ""), initial: 0 })),
          elements: [
            { id: img, name: "Photo", kind: "image", frame: { x: 0, y: 0, w: 48, h: 100 }, image: { ...PLACEHOLDER_IMAGE, alt: "A bright, tidy workspace" }, entrance: { effect: "fade", delay: 0, duration: 0.8 } },
            { id: title, name: "Heading", kind: "text", frame: { x: 53, y: 8, w: 44, h: 16 }, text: "<p><strong>Explore the workspace</strong></p><p>Select each part to find out more.</p>", textSize: "m", entrance: { effect: "rise", delay: 0.2, duration: 0.6 } },
            ...spots.map((x, i) => ({ id: x.btn, name: `Button: ${x.label}`, kind: "button" as const, frame: { x: 53, y: x.y, w: 19, h: 10 }, text: x.label, shape: "pill" as const, surface: "brand" as const, align: "center" as const, valign: "center" as const, states: { hover: { scale: 1.04 }, visited: { surface: "brand-tint" as const } }, entrance: { effect: "rise" as const, delay: 0.4 + i * 0.12, duration: 0.5 } })),
            ...spots.map((x) => ({ id: x.card, name: `Card: ${x.label}`, kind: "shape" as const, frame: { x: 75, y: 30, w: 22, h: 38 }, text: x.text, surface: "raised" as const, shadow: true, hidden: true, ...look })),
            { id: done, name: "Done message", kind: "shape", frame: { x: 53, y: 76, w: 44, h: 14 }, text: "<p>Nice work: you've explored the whole space.</p>", surface: "brand-tint", hidden: true, ...look },
          ],
          triggers: [
            ...spots.map((x) => ({
              id: uid(),
              on: "click" as const,
              element: x.btn,
              actions: [
                ...spots.map((y) => ({ do: y === x ? ("show" as const) : ("hide" as const), target: y.card })),
                { do: "set-variable" as const, variableId: x.v, value: 1 },
              ],
            })),
            { id: uid(), on: "variable", when: spots.map((x) => ({ variableId: x.v, op: "eq" as const, value: 1 })), actions: [{ do: "show", target: done }, { do: "complete" }] },
          ],
        },
      };
    }
    case "hero":
      return { type, variant: "full-bleed", style: { surface: "inverse" }, content: { eyebrow: "Module 1", heading: "A heading that sets the scene", body: "<p>One or two sentences on what learners will get from this.</p>", image: { ...PLACEHOLDER_IMAGE } } };
  }
}
