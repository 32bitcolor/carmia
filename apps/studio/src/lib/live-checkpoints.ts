import "server-only";
import { activeOrgId, withOrg } from "./org-context";
import { randomInt } from "node:crypto";
import type { Course } from "@carmia/schema";
import type { SessionUser } from "./auth";
import { prisma } from "./db";
import { PUBLIC_URL } from "./public-url";

/*
 * Live deck checkpoints (gap plan C3). While a Training Deck is presented from the studio, a knowledge
 * check on the current slide can be opened to the room: the audience joins at /join/<code> on their phones
 * (no account), answers, and the presenter's screen shows the answers filling in. Each checkpoint's question
 * and its answers are kept with the presentation (Analytics → Presented live).
 */

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const MAX_HOURS = 12;
/** The deck reports every 30 s while it's on screen; a code stops working a while after the last report. */
const STALE_MS = 3 * 60_000;
const MAX_ANSWERS_PER_CHECKPOINT = 2000;

export interface CheckpointQuestion {
  prompt: string;
  multiple: boolean;
  choices: { id: string; text: string; correct: boolean }[];
  openedAt: string;
}
type Checkpoints = Record<string, CheckpointQuestion>;

const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/** A knowledge check the room can answer: its own (not a bank's) single- or multiple-choice question. */
export function checkpointQuestion(course: Course, blockId: string): Omit<CheckpointQuestion, "openedAt"> | null {
  for (const l of course.lessons)
    for (const b of l.blocks) {
      if (b.id !== blockId || b.type !== "knowledge-check") continue;
      const c = b.content as { bankId?: string; kind?: string; question?: string; choices?: { id: string; text: string; correct?: boolean }[] };
      if (c.bankId || (c.kind !== "single" && c.kind !== "multiple") || !c.choices || c.choices.length < 2) return null;
      return { prompt: plain(c.question ?? "") || "Question", multiple: c.kind === "multiple", choices: c.choices.map((x) => ({ id: x.id, text: plain(x.text) || "—", correct: !!x.correct })) };
    }
  return null;
}

/* ------------------------------------------------------------ notifications (one process) */

type Topic = "state" | "answers";
const bus: Map<string, Set<(t: Topic) => void>> = ((globalThis as { __cfCheckpointBus?: Map<string, Set<(t: Topic) => void>> }).__cfCheckpointBus ??= new Map());
export function notify(pid: string, topic: Topic) {
  for (const fn of bus.get(pid) ?? []) fn(topic);
}
function listen(pid: string, fn: (t: Topic) => void) {
  const set = bus.get(pid) ?? new Set();
  set.add(fn);
  bus.set(pid, set);
  return () => {
    set.delete(fn);
    if (!set.size) bus.delete(pid);
  };
}

/**
 * A Server-Sent Events stream of `read()`: sent again whenever it changes, checked when the presentation
 * changes (topics) and every 2 s anyway. Ends with the presentation, after 30 minutes (the browser reconnects
 * by itself) or when the client goes. A comment every 15 s keeps proxies from closing it.
 */
export async function stateStream(signal: AbortSignal, pid: string, topics: Topic[], readInOrg: () => Promise<{ state?: string } | null>) {
  // The stream outlives the request handler: pin its reads to the request's organization.
  const orgId = await activeOrgId();
  const read = () => withOrg(orgId, readInOrg);
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      let wake: (() => void) | null = null;
      const stop = listen(pid, (t) => topics.includes(t) && wake?.());
      const done = () => {
        stop();
        try {
          ctrl.close();
        } catch {
          /* already closed */
        }
      };
      signal.addEventListener("abort", () => wake?.());
      let last = "";
      let sent = Date.now();
      const until = Date.now() + 30 * 60_000;
      ctrl.enqueue(enc.encode("retry: 3000\n\n"));
      while (!signal.aborted && Date.now() < until) {
        const s = await read().catch(() => null);
        const json = JSON.stringify(s);
        try {
          if (json !== last) ctrl.enqueue(enc.encode(`data: ${json}\n\n`));
          else if (Date.now() - sent > 15_000) ctrl.enqueue(enc.encode(": ping\n\n"));
          else {
            await new Promise<void>((r) => ((wake = r), setTimeout(r, 2000)));
            wake = null;
            continue;
          }
        } catch {
          break; // the client went
        }
        last = json;
        sent = Date.now();
        if (!s || s.state === "ended") break;
        await new Promise<void>((r) => ((wake = r), setTimeout(r, 2000)));
        wake = null;
        // Answers arrive in bursts: gather them for a moment rather than reading once per answer.
        await new Promise((r) => setTimeout(r, 250));
      }
      done();
    },
  });
  return new Response(body, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
}

/* ------------------------------------------------------------ the presenter */

const isOver = (p: { endedAt: Date | null; lastSeenAt: Date; startedAt: Date }) => !!p.endedAt || Date.now() - p.lastSeenAt.getTime() > STALE_MS || Date.now() - p.startedAt.getTime() > MAX_HOURS * 3600_000;

async function counts(pid: string, blockId: string) {
  const rows = await prisma.checkpointAnswer.findMany({ where: { presentationId: pid, blockId }, select: { choiceIds: true, correct: true } });
  const by: Record<string, number> = {};
  for (const r of rows) for (const c of r.choiceIds) by[c] = (by[c] ?? 0) + 1;
  return { counts: by, total: rows.length, correct: rows.filter((r) => r.correct).length };
}

export interface PresenterState {
  state: "live" | "ended";
  code: string | null;
  joinUrl: string;
  blockId: string | null;
  revealed: boolean;
  question: CheckpointQuestion | null;
  counts: Record<string, number>;
  total: number;
  correct: number;
}

/** What the presenter's screen shows. */
export async function presenterState(pid: string): Promise<PresenterState | null> {
  const p = await prisma.deckPresentation.findUnique({ where: { id: pid }, select: { code: true, liveBlockId: true, liveRevealed: true, checkpoints: true, endedAt: true, lastSeenAt: true, startedAt: true } });
  if (!p) return null;
  const question = p.liveBlockId ? ((p.checkpoints as unknown as Checkpoints)[p.liveBlockId] ?? null) : null;
  const c = p.liveBlockId ? await counts(pid, p.liveBlockId) : { counts: {}, total: 0, correct: 0 };
  return { state: isOver(p) ? "ended" : "live", code: p.code, joinUrl: `${PUBLIC_URL}/join`, blockId: p.liveBlockId, revealed: p.liveRevealed, question, ...c };
}

async function ownPresentation(user: SessionUser, courseId: string, pid: string) {
  const p = await prisma.deckPresentation.findFirst({ where: { id: pid, courseId, userId: user.id }, select: { id: true, code: true, checkpoints: true, endedAt: true, lastSeenAt: true, startedAt: true } });
  if (!p) throw Object.assign(new Error("Not found."), { status: 404 });
  if (p.endedAt || Date.now() - p.startedAt.getTime() > MAX_HOURS * 3600_000) throw Object.assign(new Error("That presentation has ended."), { status: 410 });
  return p;
}

async function newCode(): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    if (!(await prisma.deckPresentation.findUnique({ where: { code }, select: { id: true } }))) return code;
  }
  throw new Error("Couldn't make a join code. Try again.");
}

/**
 * The presenter opens a checkpoint (the knowledge check on the slide), shows or hides its answer, or closes it.
 * Opening one again keeps the answers it already has.
 */
export async function setCheckpoint(user: SessionUser, courseId: string, pid: string, action: { open: string } | { reveal: boolean } | { close: true }): Promise<PresenterState> {
  const p = await ownPresentation(user, courseId, pid);
  if ("open" in action) {
    const { readLiveCourse } = await import("./live-docs");
    const course = (await readLiveCourse(courseId, user)) as Course | null;
    const q = course && checkpointQuestion(course, action.open);
    if (!q) throw Object.assign(new Error("That slide has no multiple-choice knowledge check to ask the room."), { status: 400 });
    const all = p.checkpoints as unknown as Checkpoints;
    const checkpoints = { ...all, [action.open]: { ...q, openedAt: all[action.open]?.openedAt ?? new Date().toISOString() } };
    let code = p.code;
    for (let tries = 0; ; tries++) {
      code ??= await newCode();
      try {
        await prisma.deckPresentation.update({ where: { id: pid }, data: { code, liveBlockId: action.open, liveRevealed: false, checkpoints: checkpoints as object, lastSeenAt: new Date() } });
        break;
      } catch (e) {
        // Two presenters drew the same new code at once: draw again.
        if (p.code || tries > 3) throw e;
        code = null;
      }
    }
  } else if ("reveal" in action) await prisma.deckPresentation.update({ where: { id: pid }, data: { liveRevealed: action.reveal } });
  else await prisma.deckPresentation.update({ where: { id: pid }, data: { liveBlockId: null, liveRevealed: false } });
  notify(pid, "state");
  return (await presenterState(pid))!;
}

/** Presenting stopped (the deck's tab closed): the code stops working and any open checkpoint closes. */
export async function endPresentation(pid: string) {
  await prisma.deckPresentation.update({ where: { id: pid }, data: { endedAt: new Date(), liveBlockId: null, liveRevealed: false } });
  notify(pid, "state");
}

/* ------------------------------------------------------------ the audience */

export const normalizeCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

export interface AudienceState {
  state: "waiting" | "open" | "revealed" | "ended";
  title: string;
  /**
   * The language of the deck being presented (BCP 47). The room answers in the language on the screen: to run a
   * session in another language, present that translation of the deck.
   */
  lang: string;
  question?: { blockId: string; prompt: string; multiple: boolean; choices: { id: string; text: string }[] };
  /** Once the presenter shows the answer. */
  correctIds?: string[];
  counts?: Record<string, number>;
  total?: number;
  /** This phone's answer to the open question. */
  mine?: string[];
}

export async function findByCode(code: string) {
  const c = normalizeCode(code);
  if (c.length !== 6) return null;
  return prisma.deckPresentation.findUnique({ where: { code: c }, select: { id: true, liveBlockId: true, liveRevealed: true, checkpoints: true, endedAt: true, lastSeenAt: true, startedAt: true, course: { select: { title: true, locale: true } } } });
}

/** What an audience member's phone shows. Answers stay hidden until the presenter shows them. */
export async function audienceState(code: string, voter?: string): Promise<AudienceState | null> {
  const p = await findByCode(code);
  if (!p) return null;
  const lang = p.course.locale || "en";
  if (isOver(p)) return { state: "ended", title: p.course.title, lang };
  const q = p.liveBlockId ? (p.checkpoints as unknown as Checkpoints)[p.liveBlockId] : undefined;
  if (!q || !p.liveBlockId) return { state: "waiting", title: p.course.title, lang };
  const question = { blockId: p.liveBlockId, prompt: q.prompt, multiple: q.multiple, choices: q.choices.map(({ id, text }) => ({ id, text })) };
  const mine = voter ? (await prisma.checkpointAnswer.findUnique({ where: { presentationId_blockId_voter: { presentationId: p.id, blockId: p.liveBlockId, voter } }, select: { choiceIds: true } }))?.choiceIds : undefined;
  if (!p.liveRevealed) return { state: "open", title: p.course.title, lang, question, ...(mine && { mine }) };
  const c = await counts(p.id, p.liveBlockId);
  return { state: "revealed", title: p.course.title, lang, question, correctIds: q.choices.filter((x) => x.correct).map((x) => x.id), counts: c.counts, total: c.total, ...(mine && { mine }) };
}

export const validVoter = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{32}$/.test(v);

/** An audience member answers (or changes their answer) while the checkpoint is open. */
export async function answerCheckpoint(code: string, body: unknown): Promise<{ status: number; error?: string }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (!validVoter(b.voter) || typeof b.blockId !== "string" || !Array.isArray(b.choiceIds) || b.choiceIds.length > 30 || !b.choiceIds.every((c) => typeof c === "string")) return { status: 400 };
  const p = await findByCode(code);
  if (!p || isOver(p)) return { status: 404, error: "This session has ended." };
  if (p.liveBlockId !== b.blockId) return { status: 409, error: "The presenter has moved on." };
  if (p.liveRevealed) return { status: 409, error: "The answer is already showing." };
  const q = (p.checkpoints as unknown as Checkpoints)[b.blockId];
  if (!q) return { status: 409 };
  const ids = [...new Set(b.choiceIds as string[])];
  if (!ids.length || (!q.multiple && ids.length !== 1) || !ids.every((id) => q.choices.some((c) => c.id === id))) return { status: 400 };
  const right = q.choices.filter((c) => c.correct).map((c) => c.id);
  const correct = right.length === ids.length && right.every((id) => ids.includes(id));
  const key = { presentationId_blockId_voter: { presentationId: p.id, blockId: b.blockId, voter: b.voter } };
  const existing = await prisma.checkpointAnswer.findUnique({ where: key, select: { id: true } });
  if (!existing) {
    if ((await prisma.checkpointAnswer.count({ where: { presentationId: p.id, blockId: b.blockId } })) >= MAX_ANSWERS_PER_CHECKPOINT) return { status: 429, error: "This checkpoint is full." };
    if ((await prisma.checkpointAnswer.count({ where: { presentationId: p.id, createdAt: { gt: new Date(Date.now() - 60_000) } } })) >= 3000) return { status: 429, error: "Too many answers at once. Try again in a moment." };
  }
  await prisma.checkpointAnswer.upsert({ where: key, create: { presentationId: p.id, blockId: b.blockId, voter: b.voter, choiceIds: ids, correct }, update: { choiceIds: ids, correct } });
  notify(p.id, "answers");
  return { status: 204 };
}

/* ------------------------------------------------------------ afterwards */

export interface CheckpointResult {
  blockId: string;
  prompt: string;
  multiple: boolean;
  openedAt: string;
  total: number;
  correct: number;
  choices: { id: string; text: string; correct: boolean; count: number }[];
}

/** Each checkpoint asked in a presentation, with how the room answered, in the order they were asked. */
export async function checkpointResults(pid: string): Promise<CheckpointResult[]> {
  const p = await prisma.deckPresentation.findUnique({ where: { id: pid }, select: { checkpoints: true } });
  if (!p) return [];
  const all = p.checkpoints as unknown as Checkpoints;
  const out = [];
  for (const [blockId, q] of Object.entries(all)) {
    const c = await counts(pid, blockId);
    out.push({ blockId, prompt: q.prompt, multiple: q.multiple, openedAt: q.openedAt, total: c.total, correct: c.correct, choices: q.choices.map((x) => ({ ...x, count: c.counts[x.id] ?? 0 })) });
  }
  return out.sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}
