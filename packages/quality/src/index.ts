import { mathAsText } from "@carmia/schema/text-style";
/**
 * Course quality checks: accessibility, broken references, and instructional
 * design heuristics. Pure and deterministic, so AI agents (via MCP) and the
 * studio get the same answers.
 */
export * from "./coverage";
export * from "./pictures";
import { coursePictures, needsAlt } from "./pictures";
import { BLOCK_CATALOG, analyzeCanvas, analyzeScenario, extractText, phraseLanguage, splitPhrases, STORYLINE_SRC, type Block, type Course, type Question } from "@carmia/schema";
import { gateBlocks } from "@carmia/schema/completion";

type QuestionLike = Pick<Question, "kind" | "question" | "choices" | "answers" | "pairs" | "sequence" | "feedback"> & Partial<Pick<Question, "regions" | "image" | "numeric" | "scale">>;

type InlineVideoLike = { source?: string; src?: string; title?: string; captions?: { src?: string }[]; transcript?: string };
/** A video inside a question or an item needs a name, and words for those who can't hear it. */
function videoIssues(v: InlineVideoLike | undefined, what: string, code: string, add: (severity: Severity, code: string, message: string) => void) {
  if (!v?.src) return;
  if (!v.title?.trim()) add("warning", `${code}-title`, `${what}: give its video a title (screen readers announce it).`);
  if (v.source === "file" && !(v.captions ?? []).some((c) => c.src) && !v.transcript) add("error", `${code}-captions`, `${what}: its uploaded video needs captions or a transcript.`);
  if (v.source !== "file" && !/youtu\.?be|vimeo\.com/.test(v.src)) add("error", `${code}-embed`, `${what}: only YouTube and Vimeo links can be shown.`);
}

/** A text block's words, by layout: a heading or subheading on its own has no body, and a paragraph has no heading. */
function textIssues(b: Extract<Block, { type: "text" }>, add: (severity: Severity, code: string, message: string) => void) {
  const { heading, body, columns, columnImages } = b.content;
  if (b.variant === "columns") {
    // Columns left out show the body instead, as the block does.
    const words = columns?.length ? columns : [body];
    if (!words.some((c) => plain(c)) && !columnImages?.some((c) => c.image?.src)) add("error", "text-empty", "A text block with columns is empty.");
    return;
  }
  const small = b.variant === "subheading" || b.variant === "subheading-paragraph";
  const takes = { heading: b.variant !== "paragraph", body: b.variant !== "heading" && b.variant !== "subheading" };
  const has = { heading: takes.heading && !!plain(heading), body: takes.body && !!plain(body) };
  const name = small ? "subheading" : "heading";
  if (!has.heading && !has.body) add("error", "text-empty", takes.body ? "A text block is empty." : `A ${name} block is empty.`);
  else if (takes.heading && !has.heading) add("warning", "heading-empty", `A text block's ${name} is empty. Write one, or use the Paragraph layout.`);
  else if (takes.body && !has.body) add("suggestion", "body-empty", `The ${name} “${plain(heading)}” has no text under it. Write some, or use the ${small ? "Subheading" : "Heading"} layout.`);
}

/** Answer-key sanity for any question (knowledge check, quiz or bank). */
function questionIssues(q: QuestionLike, what: string, add: (severity: Severity, code: string, message: string) => void) {
  if (!plain(q.question)) add("error", "question-empty", `${what} has no question text.`);
  if (q.kind === "single" || q.kind === "multiple") {
    const correct = q.choices.filter((c) => c.correct).length;
    if (correct === 0) add("error", "kc-no-answer", `${what} has no correct answer.`);
    if (q.kind === "single" && correct > 1) add("error", "kc-multiple-correct", `${what} is single-answer but has ${correct} correct answers; switch kind to "multiple".`);
    if (q.choices.some((c) => !plain(c.text))) add("error", "choice-empty", `${what} has an empty answer choice.`);
  }
  if (q.kind === "fill-in" && !q.answers.some((a) => a.trim())) add("error", "fillin-no-answer", `${what} has no accepted answer.`);
  if (q.kind === "matching") {
    if (q.pairs.some((p) => (!p.prompt.trim() && !p.image?.src) || !p.match.trim())) add("error", "matching-empty", `${what} has an incomplete pair.`);
  }
  if (q.kind === "ordering" && q.sequence.some((s) => !s.text.trim())) add("error", "ordering-empty", `${what} has an empty item.`);
  if (q.kind === "hotspot") {
    const regions = q.regions ?? [];
    if (!q.image?.src) add("error", "hotspot-no-image", `${what} is a hotspot question with no image.`);
    if (!regions.some((r) => r.correct)) add("error", "hotspot-no-answer", `${what} has no correct region.`);
    if (regions.length < 2) add("warning", "hotspot-one-region", `${what} has only one region, so any click on it is right. Add distractor regions.`);
    if (regions.some((r) => !r.label.trim())) add("error", "hotspot-label", `${what} has a region without a label (keyboard and screen-reader users choose regions by label).`);
    if (regions.some((r) => r.x + r.w > 1.001 || r.y + r.h > 1.001)) add("warning", "hotspot-bounds", `${what} has a region that runs off the image.`);
  }
  if (q.kind === "numeric" && q.numeric) {
    const n = q.numeric;
    if (n.answer < n.min || n.answer > n.max) add("error", "numeric-range", `${what}: the answer ${n.answer} is outside the allowed range ${n.min}–${n.max}.`);
    if (n.input === "slider" && (n.max - n.min) / n.step > 1000) add("warning", "numeric-step", `${what}: the slider has over 1,000 steps, which is hard to use by keyboard. Use a bigger step or a number field.`);
  }
  // Question media must be accessible like any other media.
  videoIssues((q as { video?: InlineVideoLike }).video, what, "question-video", add);
  const au = (q as { narration?: { src?: string; transcript?: string } }).narration;
  if (au?.src && !au.transcript?.replace(/<[^>]+>/g, "").trim()) add("warning", "question-audio-transcript", `${what}: add a transcript for its audio, for learners who can't hear it.`);
  // Likert and reflection have no right answer, so there's nothing to give feedback on.
  if (q.kind === "likert" || q.kind === "reflection") return;
  const mode = (q as { feedbackMode?: string }).feedbackMode ?? "correctness";
  const any = (q.feedback as { any?: string }).any;
  if (mode === "any" ? !any : mode === "choice" ? q.choices.every((c) => !c.feedback) : !q.feedback.correct && !q.feedback.incorrect && q.choices.every((c) => !c.feedback))
    add("suggestion", "kc-feedback", mode === "choice" ? `${what} shows feedback by choice, but no answer has any. Add feedback to its answers.` : mode === "any" ? `${what} shows one message for any response, but it's empty. Write it.` : `Add feedback to ${what.toLowerCase()} so learners understand why an answer is right or wrong.`);
}

/** Languages not written in the Latin alphabet, so a Latin or mixed phrase in them says nothing. */
const OTHER_ALPHABET = new Set(["ar", "he", "fa", "ur", "ps", "yi", "ug", "ckb", "sd", "ru", "uk", "be", "bg", "mk", "sr", "kk", "ky", "mn", "tg", "zh", "ja", "ko", "th", "lo", "my", "km", "hi", "mr", "ne", "bn", "pa", "gu", "ta", "te", "kn", "ml", "si", "ka", "hy", "am", "el", "bo", "dv"]);
const FOREIGN = /[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Devanagari}](?:[\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Devanagari}\p{M}\s]*[\p{L}\p{M}])/u;

type Severity = "error" | "warning" | "suggestion";
export interface Issue {
  severity: Severity;
  code: string;
  message: string;
  lessonId?: string;
  blockId?: string;
  /** Dot path inside the block, e.g. "content.items.2.image". */
  path?: string;
}
export interface Report {
  ok: boolean;
  counts: Record<Severity, number>;
  issues: Issue[];
  stats: { lessons: number; blocks: number; words: number; minutes: number; knowledgeChecks: number; interactive: number };
}

const INTERACTIVE = new Set(["accordion", "tabs", "flashcards", "process", "knowledge-check", "gallery", "button", "video", "audio", "labeled-graphic", "sorting", "scenario", "code-block", "chart"]);
const words = (html = "") => html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const plain = (html = "") => mathAsText(html).replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();

function blockText(b: Block): number {
  return words(JSON.stringify(b.content).replace(/"(id|src|variant|kind|url|lessonId|lang)":"[^"]*"/g, ""));
}

/** WCAG contrast ratio between two #rrggbb colors. */
function contrast(a: string, b: string) {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

export function validateCourse(course: Course): Report {
  const issues: Issue[] = [];
  const add = (severity: Severity, code: string, message: string, at: Partial<Issue> = {}) => issues.push({ severity, code, message, ...at });
  const lessonIds = new Set(course.lessons.map((l) => l.id));
  let totalWords = 0;
  let kcs = 0;
  let interactive = 0;

  for (const g of course.glossary) {
    if (!g.term.trim()) add("error", "glossary-term", "A glossary entry has no term.");
    if (!plain(g.definition)) add("error", "glossary-definition", `Glossary term "${g.term}" has no definition.`);
  }
  const terms = new Map<string, number>();
  for (const g of course.glossary) terms.set(g.term.trim().toLowerCase(), (terms.get(g.term.trim().toLowerCase()) ?? 0) + 1);
  for (const [t, n] of terms) if (n > 1 && t) add("warning", "glossary-duplicate", `"${t}" is in the glossary ${n} times.`);
  const allText = JSON.stringify(course.lessons);
  for (const f of course.footnotes) if (!plain(f.text)) add("error", "footnote-empty", "A footnote has no text.");
  for (const f of course.footnotes) if (!allText.includes(`#fn:${f.id}\\"`)) add("suggestion", "footnote-unused", `A footnote ("${plain(f.text).slice(0, 40)}") isn't cited anywhere.`);
  for (const p of coursePictures(course)) {
    if (!needsAlt(p)) continue;
    const at = { ...("lessonId" in p.owner && { lessonId: p.owner.lessonId }), ...("blockId" in p.owner && { blockId: p.owner.blockId }), path: p.path };
    add("error", "alt-missing", p.owner.kind === "cover" ? "The cover image has no alt text." : `${p.place}: a picture has no alt text (or mark it decorative).`, at);
  }
  if (course.format === "microlearning" && course.lessons.length > 1)
    add("warning", "micro-lessons", `This microlearning has ${course.lessons.length} lessons, but only the first one shows. Move what you need into it, or switch the format to Course in Design.`);
  if (course.format === "deck") deckIssues(course, add);
  if (course.tracking.completeBy === "storyline") {
    const sls = course.lessons.flatMap((l) => l.blocks.filter((b) => b.type === "storyline").map((b) => ({ lessonId: l.id, blockId: b.id })));
    if (!sls.length) add("error", "tracking-storyline-missing", "LMS tracking is set to finish by a Storyline block, but the course has none. Add one, or choose another way to finish in Export for an LMS.");
    else if (course.tracking.storylineBlockId && !sls.some((x) => x.blockId === course.tracking.storylineBlockId))
      add("warning", "tracking-storyline-gone", "The Storyline block chosen to decide the course result was deleted: the first Storyline block decides it now. Check Export for an LMS.", sls[0]);
  }
  if (!course.description || !plain(course.description)) add("suggestion", "course-description", "Add a course description; it appears on the cover and helps learners decide to start.");

  // A phrase in another alphabet that nobody marked: a screen reader spells it out or skips it (WCAG 3.1.2). Only
  // where the course's own alphabet is Latin, and only other alphabets, so there are no false alarms. (Greek letters
  // are left out: they're usually symbols.)
  if (!OTHER_ALPHABET.has((course.locale ?? "en").toLowerCase().split("-")[0]!)) {
    const told = new Set<string>();
    for (const u of extractText(course, { labels: false })) {
      const rich = u.kind === "rich";
      // Of the plain texts, only ones people see as text (not alt text or settings).
      if (!rich && !/(^|\.)(title|heading|eyebrow|label|caption|term|name)$/.test(u.id)) continue;
      const rest = rich ? u.text.replace(/<span lang=[^>]*>[\s\S]*?<\/span>/g, " ").replace(/<[^>]*>/g, " ") : splitPhrases(u.text, course.phrases).map((p) => (p.lang ? " " : p.text)).join("");
      const found = FOREIGN.exec(rest)?.[0];
      const [, lessonId, blockId] = /^lessons\[([^\]]+)\](?:\.blocks\[([^\]]+)\])?/.exec(u.id) ?? [];
      const key = `${lessonId}/${blockId}`;
      if (!found || told.has(key)) continue;
      told.add(key);
      add("suggestion", "phrase-language", `“${found.trim().slice(0, 40)}” is in another language. ${rich ? "Select it and choose Language in the formatting toolbar" : "Add it under Glossary and notes → Words in other languages"}, so screen readers say it properly.`, { ...(lessonId && { lessonId }), ...(blockId && { blockId }) });
    }
  }
  for (const p of course.phrases) if (p.text.trim() && !phraseLanguage(p.lang)) add("warning", "phrase-code", `“${p.text}” has no language yet. Choose one under Glossary and notes → Words in other languages.`);

  const titles = new Map<string, number>();
  for (const lesson of course.lessons) {
    const at = { lessonId: lesson.id };
    titles.set(lesson.title.trim().toLowerCase(), (titles.get(lesson.title.trim().toLowerCase()) ?? 0) + 1);
    if (lesson.type === "quiz") {
      const quiz = lesson.quiz;
      if (!quiz) add("error", "quiz-settings", `Quiz "${lesson.title}" has no quiz settings.`, at);
      else {
        let drawn = 0;
        for (const d of quiz.draws) {
          const bank = course.banks.find((b) => b.id === d.bankId);
          if (!bank) add("error", "quiz-bank-missing", `Quiz "${lesson.title}" draws from a question bank that doesn't exist.`, at);
          else if (bank.questions.length < d.count) add("warning", "quiz-bank-small", `Quiz "${lesson.title}" draws ${d.count} questions from "${bank.title}", which has only ${bank.questions.length}.`, at);
          drawn += Math.min(d.count, bank?.questions.length ?? 0);
        }
        const total = quiz.questions.length + drawn;
        if (total === 0) add("error", "quiz-empty", `Quiz "${lesson.title}" has no questions.`, at);
        else if (total < 3) add("suggestion", "quiz-short", `Quiz "${lesson.title}" has only ${total} question${total === 1 ? "" : "s"}; a pass mark means little with so few.`, at);
        quiz.questions.forEach((q, i) => questionIssues(q, `Question ${i + 1} of quiz "${lesson.title}"`, (sev, code, msg) => add(sev, code, msg, { ...at, path: `quiz.questions.${i}` })));
        if (quiz.timeLimit > 0 && quiz.moreTime === false)
          add("suggestion", "quiz-strict-time", `Quiz "${lesson.title}" has a time limit learners can't extend. Some people need longer (WCAG 2.2.1): keep it only if the limit is part of what the quiz measures.`, at);
        if (quiz.attempts > 0 && quiz.requirePass && course.navigation.restricted && quiz.passingScore > 0)
          add("suggestion", "quiz-dead-end", `Quiz "${lesson.title}" requires a pass with limited attempts in a restricted course; learners who run out of attempts can't continue.`, at);
      }
    } else if (lesson.blocks.length === 0) add("error", "lesson-empty", `Lesson "${lesson.title}" has no blocks.`, at);
    if (lesson.blocks.length > 18) add("warning", "lesson-long", `Lesson "${lesson.title}" has ${lesson.blocks.length} blocks; consider splitting it (8–15 is typical).`, at);
    if (lesson.blocks.at(-1)?.type === "continue") add("warning", "continue-last", `Lesson "${lesson.title}" ends with a Continue block, which gates nothing.`, { ...at, blockId: lesson.blocks.at(-1)!.id });
    lesson.blocks.forEach((b, i) => {
      if (b.type === "continue" && b.content.requireCorrect && lesson.blocks[i - 1]?.type !== "knowledge-check")
        add("warning", "continue-correct", `A Continue block in "${lesson.title}" requires a correct answer, but the block directly above it isn't a knowledge check, so that setting does nothing.`, { ...at, blockId: b.id });
      // It waits for nothing: the block above can't say when it's finished (a YouTube video, plain text).
      if (b.type === "continue" && (b.content.requireAll || b.content.requireCompletion) && !gateBlocks(lesson.blocks, i, course.banks).length)
        add("warning", "continue-waits", `A Continue block in "${lesson.title}" waits for ${b.content.requireAll ? "every activity above it, but there are none learners can finish" : "the block above it, but learners can't finish that kind of block"}, so it's never locked.${lesson.blocks[i - 1]?.type === "video" ? " YouTube and Vimeo can't say when a video has been watched; an uploaded video can." : ""}`, { ...at, blockId: b.id });
    });

    let textRun = 0;
    let statements = 0;
    for (const b of lesson.blocks) {
      const bat = { lessonId: lesson.id, blockId: b.id };
      const parts = b.type === "accordion" || b.type === "tabs" || b.type === "process" ? b.content.items : b.type === "labeled-graphic" ? b.content.markers : [];
      for (const x of parts) videoIssues(x.video, `“${x.title || "Untitled"}” in "${lesson.title}"`, "item-video", (s, code, m) => add(s, code, m, bat));
      // Audio-only content needs a text alternative (WCAG 1.2.1).
      if (b.narration && !plain(b.narration.transcript ?? "")) add("warning", "narration-transcript", "This block's narration has no transcript. Add one so learners who can't hear it can read it.", bat);
      if (b.style?.backgroundImage && (b.style.overlayOpacity ?? 0.86) < 0.7)
        add("suggestion", "background-image-legibility", `The color over this block's background image is ${Math.round((b.style.overlayOpacity ?? 0) * 100)}%, so text on it may be hard to read. Raise it to 70% or more, or use a calmer image.`, bat);
      totalWords += blockText(b);
      if (INTERACTIVE.has(b.type)) interactive++;
      textRun = b.type === "text" ? textRun + 1 : 0;
      if (textRun === 4) add("suggestion", "text-wall", `Lesson "${lesson.title}" has four text blocks in a row; break it up with media or an interaction.`, bat);
      if (b.type === "statement") statements++;

      // Glossary and footnote references must point at entries that exist.
      for (const m of JSON.stringify(b.content).matchAll(/#(term|fn):([A-Za-z0-9_-]+)/g)) {
        const list = m[1] === "term" ? course.glossary : course.footnotes;
        if (!list.some((x) => x.id === m[2])) add("error", m[1] === "term" ? "term-missing" : "footnote-missing", `${BLOCK_CATALOG[b.type].label} block: a link points to a ${m[1] === "term" ? "glossary term" : "footnote"} ("${m[2]}") that doesn't exist.`, bat);
      }
      if (b.type === "hero" && lesson.blocks[0]?.id !== b.id) add("suggestion", "hero-position", `The hero in "${lesson.title}" isn't the first block; heroes work best as a lesson's opening.`, bat);
      if (b.type === "hero" && lesson.blocks.filter((x) => x.type === "hero").length > 1 && lesson.blocks.find((x) => x.type === "hero")!.id !== b.id) add("warning", "hero-many", `Lesson "${lesson.title}" has more than one hero; use one per lesson.`, bat);
      if (b.type === "cards" && b.variant !== "icon" && b.content.items.some((it) => !it.image)) add("warning", "cards-image", `Some cards in "${lesson.title}" have no image, but the "${b.variant}" variant shows images. Add images or switch to the icon variant.`, bat);
      if (b.type === "cards" && b.content.items.length === 1) add("suggestion", "cards-one", `A cards block in "${lesson.title}" has a single card; a note or text block may suit it better.`, bat);
      if (b.type === "before-after" && b.content.before.src === b.content.after.src) add("error", "before-after-same", `The before/after block in "${lesson.title}" shows the same image twice.`, bat);
      for (const it of b.type === "cards" ? b.content.items : [])
        if (it.link?.kind === "lesson" && (!it.link.lessonId || !lessonIds.has(it.link.lessonId))) add("error", "cards-lesson", `Card "${it.title}" links to a lesson that doesn't exist.`, bat);
      if (b.type === "hero" && b.content.cta?.action.kind === "lesson" && (!b.content.cta.action.lessonId || !lessonIds.has(b.content.cta.action.lessonId))) add("error", "hero-lesson", "The hero's button jumps to a lesson that doesn't exist.", bat);

      if (b.type === "scrollytelling") {
        if (!b.content.steps[0]?.image) add("error", "scrolly-first-image", `The scrollytelling block in "${lesson.title}" needs an image on its first step.`, bat);
        if (b.content.steps.some((st) => !plain(st.text))) add("error", "scrolly-empty-step", `A scrollytelling step in "${lesson.title}" has no text.`, bat);
        if (b.content.steps.length > 8) add("suggestion", "scrolly-long", `The scrollytelling block in "${lesson.title}" has ${b.content.steps.length} steps; 3–6 keep it moving.`, bat);
      }
      if (b.type === "canvas") {
        const c = b.content;
        const where = `the canvas in "${lesson.title}"`;
        if (!c.title.trim()) add("error", "canvas-title", `Give ${where} a title for screen readers.`, bat);
        if (c.elements.length === 0) add("error", "canvas-empty", `${where[0]!.toUpperCase()}${where.slice(1)} has nothing on it.`, bat);
        for (const p of analyzeCanvas(c)) add(p.severity, p.code, `${p.message.replace(/\.$/, "")} (${where}).`, bat);
        for (const t of c.triggers)
          for (const a of t.actions) if (a.do === "go-to-lesson" && (!a.lessonId || !lessonIds.has(a.lessonId))) add("error", "canvas-lesson", `A trigger in ${where} goes to a lesson that doesn't exist.`, bat);
      }
      if (b.type === "interactive-video") {
        const c = b.content;
        if (!c.src) add("error", "ivideo-src", `The interactive video in "${lesson.title}" has no video file.`, bat);
        if (!c.title.trim()) add("error", "ivideo-title", `Give the interactive video in "${lesson.title}" a title for screen readers.`, bat);
        if (!c.transcript && !c.captions.some((x) => x.src)) add("warning", "ivideo-captions", `The interactive video in "${lesson.title}" has no captions or transcript.`, bat);
        c.questions.forEach((q, i) => questionIssues(q, `Question ${i + 1} in the interactive video in "${lesson.title}"`, (sev, code, msg) => add(sev, code, msg, { ...bat, path: `content.questions.${i}` })));
        c.hotspots.forEach((h, i) => h.end <= h.start && add("error", "ivideo-hotspot-time", `Hotspot "${h.label}" in "${lesson.title}" ends before it starts.`, { ...bat, path: `content.hotspots.${i}` }));
        for (const ch of c.endChoices) {
          if (ch.action.kind === "lesson" && (!ch.action.lessonId || !lessonIds.has(ch.action.lessonId))) add("error", "ivideo-lesson", `End choice "${ch.label}" goes to a lesson that doesn't exist.`, bat);
          if (ch.action.kind === "url" && !/^https?:\/\//i.test(ch.action.url ?? "")) add("error", "ivideo-url", `End choice "${ch.label}" has no valid web address.`, bat);
        }
        const times = c.questions.map((q) => q.time);
        if (new Set(times).size !== times.length) add("warning", "ivideo-question-time", `Two questions in the interactive video in "${lesson.title}" pause at the same moment.`, bat);
      }

      switch (b.type) {
        case "text":
          textIssues(b, (sev, code, msg) => add(sev, code, msg, bat));
          if (words(b.content.body) > 180) add("suggestion", "text-long", `A text block has ${words(b.content.body)} words; aim for under 150 per block.`, bat);
          break;
        case "knowledge-check": {
          kcs++;
          if (b.content.bankId) {
            const bank = course.banks.find((x) => x.id === b.content.bankId);
            if (!bank) add("error", "kc-bank-missing", "Knowledge check draws from a question bank that doesn't exist.", bat);
            else if (!bank.questions.length) add("error", "kc-bank-empty", `Knowledge check draws from "${bank.title}", which is empty.`, bat);
          } else questionIssues(b.content, "Knowledge check", (sev, code, msg) => add(sev, code, msg, bat));
          break;
        }
        case "list":
          b.content.items.forEach((it, i) => !plain(it.text) && add("error", "item-empty", "List item is empty.", { ...bat, path: `content.items.${i}` }));
          break;
        case "button":
          b.content.items.forEach((it, i) => {
            const a = it.action;
            const path = `content.items.${i}.action`;
            if (a.kind === "lesson" && (!a.lessonId || !lessonIds.has(a.lessonId))) add("error", "button-lesson", `Button "${it.label}" jumps to a lesson that doesn't exist.`, { ...bat, path });
            if (a.kind === "url" && !/^https?:\/\//i.test(a.url ?? "")) add("error", "button-url", `Button "${it.label}" has no valid web address.`, { ...bat, path });
            if (a.kind === "email" && !/@/.test(a.email ?? "")) add("error", "button-email", `Button "${it.label}" has no valid email address.`, { ...bat, path });
          });
          break;
        case "video":
          if (!b.content.src) add("error", "video-src", "Video block has no video.", bat);
          else if (b.content.source === "embed" && !/youtu\.?be|vimeo\.com/.test(b.content.src)) add("error", "video-embed", "Only YouTube and Vimeo links can be embedded.", bat);
          if (!b.content.title.trim()) add("warning", "video-title", "Give the video a title for screen-reader users.", bat);
          if (b.content.source === "file" && b.content.captions.filter((c) => c.src).length === 0) add("warning", "video-captions", "Uploaded video has no captions.", bat);
          if (!b.content.transcript) add("suggestion", "video-transcript", "Add a transcript so the video is accessible without audio.", bat);
          break;
        case "table": {
          const widths = new Set(b.content.rows.map((r) => r.cells.length));
          if (widths.size > 1) add("warning", "table-ragged", "Table rows have different numbers of cells.", bat);
          if (!b.content.caption?.trim()) add("suggestion", "table-caption", "Give the table a caption so screen-reader users know what it shows.", bat);
          if (b.content.rows.every((r) => r.cells.every((c) => !plain(c)))) add("error", "table-empty", "Table is empty.", bat);
          break;
        }
        case "audio":
          if (!b.content.src) add("error", "audio-src", "Audio block has no audio file.", bat);
          if (!b.content.title.trim()) add("warning", "audio-title", "Give the audio a title for screen-reader users.", bat);
          if (!b.content.transcript) add("warning", "audio-transcript", "Add a transcript so the audio is accessible without sound.", bat);
          break;
        case "embed":
          if (!/^https:\/\//i.test(b.content.url)) add("error", "embed-url", "Embed needs an https:// address.", bat);
          if (!b.content.title.trim()) add("error", "embed-title", "Give the embedded content a title (frames need one for screen readers).", bat);
          break;
        case "storyline":
          if (!STORYLINE_SRC.test(b.content.package.src)) add("error", "storyline-package", "Storyline block has no uploaded package. Upload the Storyline web publish (.zip) in the editor's block settings.", bat);
          if (!b.content.title.trim()) add("error", "storyline-title", "Give the Storyline content a title (frames need one for screen readers).", bat);
          break;
        case "attachment":
          if (!b.content.file.src) add("error", "attachment-file", "Attachment block has no file.", bat);
          break;
        case "code-snippet":
          if (!b.content.code.trim()) add("error", "code-empty", "Code snippet is empty.", bat);
          break;
        case "code-block":
          if (!b.content.html.trim() && !b.content.js.trim()) add("error", "codeblock-empty", "Code block has no HTML or JavaScript.", bat);
          if (!b.content.title.trim()) add("warning", "codeblock-title", "Give the code block a title for screen-reader users.", bat);
          break;
        case "math":
          if (!b.content.latex.trim()) add("error", "math-empty", "Math block has no formula.", bat);
          break;
        case "labeled-graphic":
          if (!b.content.markers.length) add("error", "hotspots-empty", "Labeled graphic has no markers.", bat);
          b.content.markers.forEach((m, i) => !m.title.trim() && add("error", "hotspot-title", `Marker ${i + 1} has no label.`, { ...bat, path: `content.markers.${i}` }));
          break;
        case "sorting": {
          const cats = new Set(b.content.categories.map((c) => c.id));
          b.content.items.forEach((it, i) => !cats.has(it.categoryId) && add("error", "sorting-category", `Item "${it.text}" belongs to a category that doesn't exist.`, { ...bat, path: `content.items.${i}` }));
          for (const c of b.content.categories) if (!b.content.items.some((it) => it.categoryId === c.id)) add("warning", "sorting-empty-category", `Category "${c.title}" has no items.`, bat);
          break;
        }
        case "scenario": {
          const c = b.content;
          const p = analyzeScenario(c);
          const n = (id: string) => c.scenes.findIndex((sc) => sc.id === id) + 1;
          const name = (id: string) => c.scenes.find((sc) => sc.id === id)?.label || `scene ${n(id)}`;
          for (const x of p.broken) add("error", "scenario-link", `In "${name(x.scene)}", a ${x.via.startsWith("route") ? "route" : x.via === "else" ? "fallback" : "choice"} leads to a scene that doesn't exist.`, { ...bat, path: `content.scenes.${n(x.scene) - 1}` });
          if (p.noEnding) add("error", "scenario-no-ending", "Scenario has no ending (a scene without choices or routes), so learners can never finish.", bat);
          if (p.unreachable.length) add("warning", "scenario-unreachable", `${p.unreachable.length} scene${p.unreachable.length === 1 ? " is" : "s are"} unreachable from the start: ${p.unreachable.map(name).join(", ")}.`, bat);
          if (p.trapped.length) add("error", "scenario-trapped", `Learners can get stuck in a loop: no ending can be reached from ${p.trapped.map(name).join(", ")}.`, bat);
          for (const id of p.noFallback) add("error", "scenario-no-fallback", `Decision scene "${name(id)}" has no fallback ('next'), so learners get stuck when no route matches.`, { ...bat, path: `content.scenes.${n(id) - 1}` });
          for (const x of p.unknownVariables) add("error", "scenario-variable", `In "${name(x.scene)}", a ${x.via.startsWith("route") ? "route" : "choice"} uses a variable that doesn't exist.`, { ...bat, path: `content.scenes.${n(x.scene) - 1}` });
          for (const sc of c.scenes)
            if (sc.characterId && !c.characters.some((ch) => ch.id === sc.characterId)) add("error", "scenario-character", `"${name(sc.id)}" uses a character that isn't in the cast.`, { ...bat, path: `content.scenes.${n(sc.id) - 1}` });
          const usedVars = new Set([...c.scenes.flatMap((sc) => [...sc.choices.flatMap((ch) => ch.effects.map((e) => e.variableId)), ...sc.routes.map((r) => r.variableId)])]);
          for (const v of c.variables) if (!usedVars.has(v.id) && !JSON.stringify(c.scenes).toLowerCase().includes(`{{${v.name.toLowerCase()}}}`)) add("suggestion", "scenario-variable-unused", `Scenario variable "${v.name}" is never changed, tested or shown.`, bat);
          for (const ch of c.characters) if (!Object.values(ch.images).some(Boolean)) add("suggestion", "scenario-character-image", `Character "${ch.name}" has no pictures; learners see an initial instead.`, bat);
          break;
        }
        case "chart":
          if (b.content.series.some((sr) => sr.values.length !== b.content.labels.length)) add("warning", "chart-mismatch", "Each chart series should have one value per label.", bat);
          if (b.content.series.every((sr) => sr.values.every((v) => v === 0))) add("error", "chart-empty", "Chart has no data.", bat);
          {
            // Custom colors: bars and slices are graphics, so they need 3:1 against the background (WCAG 1.4.11).
            const surface = b.style?.surface ?? "page";
            const bg = b.style?.background ?? (surface === "inverse" ? "#16181d" : surface === "page" || surface === "subtle" ? "#ffffff" : null);
            const custom = [...(b.content.colors ?? []).filter(Boolean), ...b.content.series.flatMap((sr) => (sr.color ? [sr.color] : []))];
            const weak = bg ? [...new Set(custom.filter((c) => contrast(c, bg) < 3))] : [];
            if (weak.length) add("suggestion", "chart-color-contrast", `Chart color${weak.length === 1 ? "" : "s"} ${weak.join(", ")} ${weak.length === 1 ? "is" : "are"} hard to see on this background (below 3:1). Darken ${weak.length === 1 ? "it" : "them"}, or clear the colors to use the theme's.`, bat);
          }
          break;
        case "tabs":
        case "accordion":
        case "process":
          b.content.items.forEach((it, i) => !plain(it.body) && !it.media?.src && !it.video?.src && !it.narration?.src && add("warning", "item-empty", `${BLOCK_CATALOG[b.type].label} item "${it.title}" has no content.`, { ...bat, path: `content.items.${i}` }));
          break;
      }
    }
    if (statements > 2) add("suggestion", "statement-overuse", `Lesson "${lesson.title}" has ${statements} statements; they lose impact when overused.`, at);
  }

  for (const bank of course.banks) {
    if (!bank.questions.length) add("warning", "bank-empty", `Question bank "${bank.title}" is empty.`);
    bank.questions.forEach((q, i) => questionIssues(q, `Question ${i + 1} in bank "${bank.title}"`, (sev, code, msg) => add(sev, code, msg, { path: `banks.${bank.id}.questions.${i}` })));
  }

  for (const [t, n] of titles) if (n > 1) add("warning", "lesson-duplicate-title", `${n} lessons share the title "${t}".`);
  const blocks = course.lessons.reduce((n, l) => n + l.blocks.length, 0);
  if (kcs === 0 && blocks > 6) add("suggestion", "no-practice", "The course has no knowledge checks; add retrieval practice after key ideas.");
  if (blocks > 10 && interactive / blocks < 0.15) add("suggestion", "low-interactivity", "Less than 15% of blocks are interactive; consider tabs, flashcards or knowledge checks.");

  const order: Severity[] = ["error", "warning", "suggestion"];
  issues.sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const counts = { error: 0, warning: 0, suggestion: 0 } as Record<Severity, number>;
  for (const i of issues) counts[i.severity]++;
  return {
    ok: counts.error === 0,
    counts,
    issues,
    stats: { lessons: course.lessons.length, blocks, words: totalWords, minutes: Math.max(1, Math.round(totalWords / 200 + blocks * 0.25)), knowledgeChecks: kcs, interactive },
  };
}

/**
 * Training Decks: slides are for presenting, so a slide carrying a page of text is too small to read on a
 * screen (the player shrinks it, then it scrolls). Continue blocks do nothing in a deck.
 */
/** Words a learner reads in a block's content (text values, not ids, paths or settings). */
const NOT_TEXT = new Set(["id", "src", "poster", "href", "url", "icon", "color", "shape", "variant", "kind", "type", "source", "position", "side", "imageSide", "imageSize", "bankId", "target"]);
function wordsIn(v: unknown, key = ""): number {
  if (typeof v === "string") return NOT_TEXT.has(key) || /^(\/|https?:|#)/.test(v) ? 0 : plain(v).split(/\s+/).filter(Boolean).length;
  if (Array.isArray(v)) return v.reduce((n: number, x) => n + wordsIn(x, key), 0);
  if (v && typeof v === "object") return Object.entries(v).reduce((n, [k, x]) => n + wordsIn(x, k), 0);
  return 0;
}

function deckIssues(course: Course, add: (severity: Severity, code: string, message: string, at?: Partial<Issue>) => void) {
  let n = course.cover.enabled !== false ? 1 : 0;
  for (const l of course.lessons) {
    if (l.type === "quiz") {
      n++;
      continue;
    }
    let slide: Block[] = [];
    const blocks = l.blocks.filter((b) => b.type !== "continue");
    if (!blocks.length) n++;
    for (const b of blocks) {
      slide.push(b);
      if (b.style?.joinNext && b !== blocks.at(-1)) continue;
      n++;
      const words = slide.reduce((w, x) => w + wordsIn(x.content), 0);
      if (words > 140) add("warning", "deck-slide-long", `Slide ${n} has about ${words} words: too much to read on a shared screen. Split it, or move the detail into the speaker notes.`, { lessonId: l.id, blockId: slide[0]!.id });
      slide = [];
    }
    for (const b of l.blocks) if (b.type === "continue") add("suggestion", "deck-continue", "Continue buttons don't show in a Training Deck (every block is its own slide). Delete it, or switch the format to Course.", { lessonId: l.id, blockId: b.id });
  }
}
