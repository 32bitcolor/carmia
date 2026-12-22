/**
 * Does a course say what its source document requires? Finds the statements in a source that a course mustn't lose
 * (duties, prohibitions, deadlines, limits, who to tell, exceptions, consequences) and looks for each in the course.
 *
 * It compares words and figures, not meaning, and says so: a statement it can't find may be there in other words,
 * and one it finds may be put wrongly. It's a list for a person or an assistant to go through, never a verdict.
 * The words that mark a duty are English; figures, times, emails and phone numbers are found in any language.
 */

export type StatementKind = "prohibition" | "duty" | "deadline" | "contact" | "limit" | "exception" | "consequence";
export type Coverage = "covered" | "partly" | "missing";

export interface CoursePiece {
  lessonId: string;
  lessonTitle: string;
  blockId?: string;
  text: string;
}

export interface CoverageItem {
  /** The statement, as the source puts it (with the line it hangs from, for a list item). */
  statement: string;
  kinds: StatementKind[];
  /** The source's heading it's under. */
  section?: string;
  status: Coverage;
  /** Why it isn't "covered". */
  reason?: string;
  /** The closest thing the course says, and where. */
  closest?: { lessonId: string; lessonTitle: string; blockId?: string; text: string };
}

export interface CoverageReport {
  total: number;
  covered: number;
  partly: number;
  missing: number;
  /** Missing first, then partly, then covered; in the source's order within each. */
  items: CoverageItem[];
}

const MARKS: [StatementKind, RegExp][] = [
  ["prohibition", /\b(must|shall|may|can|should)\s+(not|never)\b|\b(?:is|are) (?:never|not to)\b|(?:^|[:;,.(]\s*|\b(?:and|but|or|so|please|please,)\s+)(?:do not|don't)\b|\b(cannot|can't|mustn't|never|prohibited|forbidden|not (?:permitted|allowed|acceptable)|under no circumstances|no one may|nobody may)\b/i],
  ["duty", /\b(must|shall|required|requires|mandatory|obliged|obligat\w+|have to|has to|need to|needs to|responsible for|is to be|are to be|ensure that|make sure|always)\b/i],
  ["deadline", /\b(within|no later than|at least|before|by|every|after|until|up to)\b[^.;]{0,30}?\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen|fifteen|twenty(?:-four)?|thirty|forty-eight|sixty|seventy-two|ninety)\b[\s-]*(?:business |working |calendar )?(minutes?|hours?|days?|weeks?|months?|years?)\b|\b(immediately|without delay|same day|annually|quarterly|monthly|weekly|daily)\b/i],
  ["contact", /[\w.+-]+@[\w-]+\.[\w.]+|(?:\+?\d[\d\s().-]{7,}\d)|\bext(?:ension|\.)?\s*\d+|\b(report|reported|notify|notified|contact|escalate|escalated|inform|alert|tell|call)\b[^.;]{0,50}\b(to|the|your|HR|security|legal|compliance|manager|supervisor|team|desk|officer|department|police)\b/i],
  ["limit", /\d[\d,.]*\s*(%|percent|kg|lbs?|°|degrees|km|miles?|meters?|metres?|feet|ft|volts?|gb|mb|characters?|attempts?|people|employees|users?|points?)(?!\w)|[$€£¥]\s?\d|\b(maximum|minimum|no more than|no fewer than|not exceed|more than|less than|fewer than)\b/i],
  ["exception", /\b(unless|except|exempt\w*|only (?:if|when|with)|exception)\b/i],
  ["consequence", /\b(disciplin\w+|terminat\w+|dismiss\w+|fines?|penalt\w+|prosecut\w+|suspend\w+|breach|violat\w+|liable|void)\b/i],
];
/** Kinds that make a statement worth checking by themselves (a contact, limit or deadline only with a duty or a figure). */
const STRONG = new Set<StatementKind>(["prohibition", "duty", "consequence", "exception"]);

const WORD_NUMBERS: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", twelve: "12", fourteen: "14", fifteen: "15", twenty: "20", "twenty-four": "24", thirty: "30", "forty-eight": "48", sixty: "60", "seventy-two": "72", ninety: "90" };
const STOP = new Set("a an and any are as at be been being but by can could did do does each for from had has have he her his how if in into is it its may more most must no nor not of on one or other our out shall she should so some such than that the their them then there these they this those to too under up upon was we were what when where which while who whom whose why will with would you your yours all also always never required requires require need needs ensure sure make made only per via within during before after about over".split(" "));

const norm = (s: string) => s.normalize("NFKC").replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\u00ad/g, "").replace(/\s+/g, " ").trim();
/** Light stemming: "reported", "reporting" and "reports" are one word here. */
function stem(w: string): string {
  if (w.length < 4 || /\d/.test(w)) return w;
  return w.replace(/'s$/, "").replace(/ies$/, "y").replace(/(ss|x|ch|sh)es$/, "$1").replace(/([^s])s$/, "$1").replace(/(ing|ed)$/, (m, _g, i: number) => (i >= 3 ? "" : m)).replace(/([bdgklmnprt])\1$/, "$1").replace(/e$/, "");
}
const words = (s: string) =>
  (norm(s).toLowerCase().match(/[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu) ?? []).flatMap((w) => (WORD_NUMBERS[w] ? [w] : w.split("-"))).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** Figures, times, addresses and phone numbers: these have to be there exactly. */
function facts(s: string): string[] {
  let t = norm(s).toLowerCase();
  const out: string[] = [];
  t = t.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (m) => (out.push(m), " "));
  t = t.replace(/\+?\(?\d[\d\s().-]{7,}\d/g, (m) => (out.push(m.replace(/\D/g, "")), " "));
  for (const [w, d] of Object.entries(WORD_NUMBERS).sort((a, b) => b[0].length - a[0].length)) t = t.replace(new RegExp(`\\b${w}\\b(?=[\\s-]+(?:\\(\\d+\\)\\s*)?(?:business |working |calendar )?(?:minute|hour|day|week|month|year|person|people|time|step|attempt))`, "g"), d);
  // (List numbers, "Section 4.2" and the like aren't facts.)
  t = t.replace(/^\s*\(?[\da-z]{1,3}[.)]\s+/, "").replace(/\b(section|step|clause|article|appendix|figure|table|page|chapter|item|version|v|form|policy)\s+[\d.]+/g, " ");
  for (const m of t.matchAll(/\d[\d,]*(?:\.\d+)?/g)) out.push(m[0].replace(/,/g, ""));
  return [...new Set(out)];
}
const negative = (s: string) => /\b(not|never|no|cannot|can't|don't|won't|mustn't|avoid|without|prohibited|forbidden|instead of|stop)\b/i.test(norm(s));

const HEADING = /^(?:#{1,6}\s+|\d+(?:\.\d+)*\.?\s+(?=[A-Z][^.!?]{2,70}$))(.+)$/;
const BULLET = /^\s*(?:[-*•◦▪–]|\(?[a-z\d]{1,3}[.)])\s+/i;

/** The statements in a source worth checking. A list item belongs with the line that introduces it ("You must:"). */
export function requiredStatements(source: string): { statement: string; kinds: StatementKind[]; section?: string }[] {
  const out: { statement: string; kinds: StatementKind[]; section?: string }[] = [];
  const seen = new Set<string>();
  let section: string | undefined;
  let lead = "";
  let para = "";
  const add = (raw: string, intro = "") => {
    // "3.2 Report every concern…": the clause's number isn't part of what it says.
    const text = norm(raw).replace(/^(?:\(?\d{1,3}(?:\.\d{1,3})+\)?|§+\s*\d+)[.)]?\s+(?=\p{Lu})/u, "");
    if (text.length < 12 || !/\p{L}/u.test(text)) return;
    const whole = intro ? `${intro} ${text}` : text;
    let kinds = MARKS.filter(([, re]) => re.test(whole)).map(([k]) => k);
    // "Must not" is a prohibition, not a duty as well.
    if (kinds.includes("prohibition") && !/\b(must|shall|have to|has to|need to)\b(?!\s+(?:not|never))|\brequired\b|\bresponsible\b|\bensure\b/i.test(whole)) kinds = kinds.filter((k) => k !== "duty");
    const worth = kinds.some((k) => STRONG.has(k)) || ((kinds.includes("deadline") || kinds.includes("limit") || kinds.includes("contact")) && facts(whole).length > 0);
    if (!worth || words(text).length < 2) return;
    const key = words(whole).join(" ");
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ statement: whole.length > 600 ? `${whole.slice(0, 597)}…` : whole, kinds, ...(section && { section }) });
  };
  const flush = () => {
    if (!para) return;
    // Sentences: not after "e.g.", initials, or inside numbers.
    for (const s of norm(para).split(/(?<=[.!?])(?<!\b(?:e\.g|i\.e|etc|no|vs|mr|mrs|ms|dr|inc|ltd|approx)\.)(?<!\b[A-Z]\.)\s+(?=["'(]?[\p{Lu}\d])/iu)) add(s);
    para = "";
  };
  for (const line of source.replace(/\r/g, "").split("\n")) {
    const t = line.trim();
    if (!t) {
      flush();
      continue;
    }
    const h = HEADING.exec(t);
    if (h && !BULLET.test(t.replace(/^\d+\.?\s+/, ""))) {
      flush();
      lead = "";
      section = norm(h[1]!).replace(/\*\*/g, "");
      continue;
    }
    if (BULLET.test(line)) {
      flush();
      add(t.replace(BULLET, "").replace(/\*\*/g, ""), lead);
      continue;
    }
    if (/[:：]$/.test(t) && t.length < 240) {
      const intro = norm(`${para} ${t}`).split(/(?<=[.!?])\s+/).at(-1)!;
      para = "";
      lead = intro.replace(/\*\*/g, "");
      continue;
    }
    lead = "";
    para += ` ${t.replace(/\*\*/g, "")}`;
    // Extracted text often has one paragraph per line; joined lines only when a sentence is plainly unfinished.
    if (/[.!?]["')]?$/.test(t)) flush();
  }
  flush();
  return out;
}

/** Look for each required statement in the course. */
export function checkCoverage(source: string, course: CoursePiece[]): CoverageReport {
  const pieces = course.filter((p) => p.text.trim()).map((p) => ({ ...p, words: new Set(words(p.text)), facts: new Set(facts(p.text)) }));
  const statements = requiredStatements(source);
  // Rare words say more: "ombudsman" counts for more than "employee".
  const seenIn = new Map<string, number>();
  for (const s of statements) for (const w of new Set(words(s.statement))) seenIn.set(w, (seenIn.get(w) ?? 0) + 1);
  const weight = (w: string) => Math.log(1 + (statements.length + 1) / (1 + (seenIn.get(w) ?? 0)));
  const everyFact = new Set(pieces.flatMap((p) => [...p.facts]));

  const items = statements.map((s, order) => {
    const ws = [...new Set(words(s.statement))].filter((w) => !/^\d/.test(w));
    const total = ws.reduce((n, w) => n + weight(w), 0) || 1;
    let best: (typeof pieces)[number] | null = null;
    let score = 0;
    const fs = facts(s.statement);
    for (const p of pieces) {
      const words = ws.reduce((n, w) => n + (p.words.has(w) ? weight(w) : 0), 0) / total;
      // Between two that say it about as well, the one with the figures.
      const v = words + (fs.length ? 0.15 * (fs.filter((f) => p.facts.has(f)).length / fs.length) : 0);
      if (v > score) (score = v), (best = p);
    }
    const gone = fs.filter((f) => !best?.facts.has(f));
    const text = Math.min(1, score);
    let status: Coverage = text >= 0.55 ? "covered" : text >= 0.34 ? "partly" : "missing";
    let reason: string | undefined;
    if (status === "missing") reason = "Nothing in the course says this.";
    else if (gone.length) {
      status = "partly";
      reason = `The closest passage leaves out ${gone.map((f) => `“${f}”`).join(", ")}${gone.every((f) => everyFact.has(f)) ? " (it's elsewhere in the course)" : ""}.`;
    } else if (s.kinds.includes("prohibition") && best && !negative(best.text)) {
      status = "partly";
      reason = "The source says not to; the closest passage doesn't.";
    } else if (status === "partly") reason = "Only part of this is in the course.";
    return { order, item: { ...s, status, ...(reason && { reason }), ...(best && status !== "missing" && { closest: { lessonId: best.lessonId, lessonTitle: best.lessonTitle, ...(best.blockId && { blockId: best.blockId }), text: snippet(best.text, ws) } }) } satisfies CoverageItem };
  });
  const rank: Record<Coverage, number> = { missing: 0, partly: 1, covered: 2 };
  items.sort((a, b) => rank[a.item.status] - rank[b.item.status] || a.order - b.order);
  const count = (c: Coverage) => items.filter((i) => i.item.status === c).length;
  return { total: items.length, covered: count("covered"), partly: count("partly"), missing: count("missing"), items: items.map((i) => i.item) };
}

/** The sentence of a passage that has most of the words. */
function snippet(text: string, ws: string[]): string {
  const parts = norm(text).split(/(?<=[.!?])\s+/);
  const best = parts.map((p) => ({ p, n: words(p).filter((w) => ws.includes(w)).length })).sort((a, b) => b.n - a.n)[0]?.p ?? text;
  return best.length > 240 ? `${best.slice(0, 237)}…` : best;
}

const NOT_TEXT = new Set(["id", "src", "href", "url", "type", "variant", "style", "pos", "focal", "mime", "poster", "credit", "next", "characterId", "categoryId", "variableId", "op", "surface", "icon", "color", "align", "layout", "language", "emotion", "width", "height", "bankId", "lessonId"]);
/** What learners read (and hear, in narration and transcripts), block by block. */
export function coursePieces(course: { title?: string; description?: string; lessons: { id: string; title: string; blocks?: unknown[]; quiz?: unknown }[]; [k: string]: unknown }): CoursePiece[] {
  const strip = (s: string) => norm(s.replace(/<\/(p|li|h\d|tr|td|div)>|<br\s*\/?>/gi, ". ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/([.!?:])\s*\.(?=\s|$)/g, "$1"));
  const read = (v: unknown, key = "", out: string[] = []): string[] => {
    if (typeof v === "string") {
      if (!NOT_TEXT.has(key) && v.trim() && !/^(https?:|data:|\/assets\/|#[0-9a-f]{3,8}$)/i.test(v)) out.push(strip(v));
    } else if (Array.isArray(v)) v.forEach((x) => read(x, key, out));
    // A wrong answer isn't the course saying so.
    else if (v && typeof v === "object" && (v as { correct?: unknown }).correct === false) return out;
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (!NOT_TEXT.has(k)) read(x, k, out);
    return out;
  };
  const out: CoursePiece[] = [];
  for (const l of course.lessons) {
    for (const b of l.blocks ?? []) {
      const { id, content, notes, ...rest } = b as { id?: string; content?: unknown; notes?: unknown };
      void rest;
      const text = [...read(content), ...read(notes)].join(". ");
      if (text) out.push({ lessonId: l.id, lessonTitle: l.title, ...(id && { blockId: id }), text });
    }
    if (l.quiz) {
      const text = read(l.quiz).join(". ");
      if (text) out.push({ lessonId: l.id, lessonTitle: l.title, text });
    }
  }
  return out;
}
