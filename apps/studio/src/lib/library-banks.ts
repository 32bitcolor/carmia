import "server-only";
import { Question, type Question as QuestionT } from "@courseforge/schema";
import { z } from "zod";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { prisma } from "./db";

/**
 * The question library: banks shared across the organisation. A course doesn't
 * read from here while it plays; it holds a linked copy (QuestionBank.libraryId
 * and libraryVersion), so players, exports and LMS packages are self-contained.
 * Editing a library bank bumps its version, and courses offer to update.
 */
export interface LibraryBankView {
  id: string;
  title: string;
  description: string;
  version: number;
  questions: number;
  kinds: Record<string, number>;
  createdBy: string;
  updatedAt: string;
}

const Questions = z.array(Question).max(500);
const clean = (s: string | undefined, max: number) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

function view(r: { id: string; title: string; description: string; version: number; questions: unknown; updatedAt: Date; createdBy: { name: string } }): LibraryBankView {
  const qs = (r.questions as { kind: string }[]) ?? [];
  const kinds: Record<string, number> = {};
  for (const q of qs) kinds[q.kind] = (kinds[q.kind] ?? 0) + 1;
  return { id: r.id, title: r.title, description: r.description, version: r.version, questions: qs.length, kinds, createdBy: r.createdBy.name, updatedAt: r.updatedAt.toISOString() };
}

export async function listLibraryBanks(): Promise<LibraryBankView[]> {
  const rows = await prisma.libraryBank.findMany({ orderBy: { updatedAt: "desc" }, include: { createdBy: { select: { name: true } } } });
  return rows.map(view);
}

export async function getLibraryBank(id: string) {
  const r = await prisma.libraryBank.findUnique({ where: { id }, include: { createdBy: { select: { name: true } } } });
  if (!r) return null;
  return { ...view(r), items: r.questions as QuestionT[] };
}

/** Parse questions, giving each a distinct id (a pasted or merged set can repeat them). */
function parseQuestions(input: unknown): QuestionT[] {
  const r = Questions.safeParse(input);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new Error(`Those questions aren't valid: ${i ? `${i.path.join(".")} ${i.message}` : "unknown problem"}`);
  }
  const seen = new Set<string>();
  for (const q of r.data) {
    if (seen.has(q.id)) throw new Error(`Two questions share the id ${q.id}.`);
    seen.add(q.id);
  }
  return r.data;
}

function writer(user: SessionUser) {
  if (user.role === "VIEWER") throw new Error("Viewers can't change the question library.");
}

export async function createLibraryBank(user: SessionUser, input: { title: string; description?: string; questions?: unknown }) {
  writer(user);
  const title = clean(input.title, 120);
  if (!title) throw new Error("Give the bank a title.");
  const questions = parseQuestions(input.questions ?? []);
  const row = await prisma.libraryBank.create({ data: { title, description: clean(input.description, 400), questions: questions as object, createdById: user.id } });
  await audit(user, "library-bank.created", { type: "library-bank", id: row.id, label: row.title }, { questions: questions.length });
  return { id: row.id, version: row.version, title: row.title };
}

/**
 * Save changes. `baseVersion` is the version the caller started from; if the
 * bank has moved on, nothing is overwritten.
 */
export async function updateLibraryBank(user: SessionUser, id: string, input: { title?: string; description?: string; questions?: unknown }, baseVersion: number) {
  writer(user);
  const data: { title?: string; description?: string; questions?: object } = {};
  if (input.title !== undefined) {
    data.title = clean(input.title, 120);
    if (!data.title) throw new Error("Give the bank a title.");
  }
  if (input.description !== undefined) data.description = clean(input.description, 400);
  if (input.questions !== undefined) data.questions = parseQuestions(input.questions) as object;
  const content = data.title !== undefined || data.questions !== undefined;
  // Guarded write: only if nobody changed it since the caller loaded it.
  const r = await prisma.libraryBank.updateMany({ where: { id, version: baseVersion }, data: { ...data, ...(content ? { version: { increment: 1 } } : {}) } });
  if (r.count === 0) {
    const exists = await prisma.libraryBank.findUnique({ where: { id }, select: { id: true } });
    throw new Error(exists ? "Someone else changed this bank while you were editing. Reload to see their changes." : "That bank was deleted.");
  }
  const row = await prisma.libraryBank.findUniqueOrThrow({ where: { id } });
  if (content) await audit(user, "library-bank.updated", { type: "library-bank", id, label: row.title }, { version: row.version });
  return { id, version: row.version, title: row.title };
}

export async function deleteLibraryBank(user: SessionUser, id: string) {
  const row = await prisma.libraryBank.findUnique({ where: { id } });
  if (!row) throw new Error("That bank doesn't exist.");
  if (user.role !== "OWNER" && row.createdById !== user.id) throw new Error("Only the person who created a bank (or the owner) can delete it. Courses already using it keep their copies.");
  await prisma.libraryBank.delete({ where: { id } });
  await audit(user, "library-bank.deleted", { type: "library-bank", id, label: row.title });
}
