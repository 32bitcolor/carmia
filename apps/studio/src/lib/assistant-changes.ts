import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { type CourseChange, type Y, changeBetween, describeChange, root } from "@carmia/collab";
import { prisma } from "./db";

/**
 * What AI assistants change in courses, kept so people can undo it (the editor's Undo AI change). Whichever tool made
 * the change, it goes through withLiveDoc, which records it here. The editor takes it back (packages/collab/src/revert.ts),
 * as the person's own edit: their Undo brings it back.
 */
export const KEEP_DAYS = 30;
const KEEP = 100;

const g = globalThis as unknown as { __cfAssistant?: AsyncLocalStorage<{ agent: string }> };
const als = (g.__cfAssistant ??= new AsyncLocalStorage<{ agent: string }>());

/** Do this for an assistant: what it changes in courses is kept. */
export const asAssistant = <T>(agent: string, fn: () => T): T => als.run({ agent }, fn);

/** These have their own way back (Image updates; the course's language setting). */
const OWN_WAY_BACK = new Set(["Screen update", "Image edit", "Image review", "system:locale"]);

type Made = { agent: string; change: CourseChange; summary: string };
/** Call before a write; call what it returns right after, for what the write did. Null unless an assistant is writing. */
export function watchAssistant(doc: Y.Doc, as: string): (() => Made | null) | null {
  const who = als.getStore();
  if (!who || OWN_WAY_BACK.has(as)) return null;
  const before = root(doc).toJSON();
  return () => {
    const after = root(doc).toJSON();
    const change = changeBetween(before, after);
    return change && { agent: who.agent, change, summary: describeChange(change, after) };
  };
}

/** Keep a change. The course already has it, so a problem here is logged and doesn't fail the assistant's call. */
export async function recordAssistantChange(courseId: string, userId: string, { agent, change, summary }: Made): Promise<void> {
  try {
    await prisma.assistantChange.create({ data: { courseId, userId, agent: agent.slice(0, 80), summary: summary.slice(0, 300), change: change as object } });
    const old = await prisma.assistantChange.findMany({ where: { courseId }, orderBy: { createdAt: "desc" }, skip: KEEP, select: { id: true } });
    if (old.length) await prisma.assistantChange.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
  } catch (e) {
    console.error("assistant change not kept", e);
  }
}

/** Changes too old to undo are removed. */
export const purgeAssistantChanges = (now = new Date()) => prisma.assistantChange.deleteMany({ where: { createdAt: { lt: since(now) } } });
const since = (now = new Date()) => new Date(now.getTime() - KEEP_DAYS * 86_400_000);

export interface AssistantChangeInfo {
  id: string;
  agent: string;
  /** Who the assistant was working for. */
  by: string | null;
  summary: string;
  at: string;
}

/** The changes that can be undone, newest first. */
export async function undoableChanges(courseId: string, take = 5): Promise<{ changes: AssistantChangeInfo[]; total: number }> {
  const where = { courseId, undoneAt: null, createdAt: { gte: since() } };
  const [rows, total] = await Promise.all([
    prisma.assistantChange.findMany({ where, orderBy: { createdAt: "desc" }, take, select: { id: true, agent: true, summary: true, createdAt: true, user: { select: { name: true } } } }),
    prisma.assistantChange.count({ where }),
  ]);
  return { changes: rows.map((r) => ({ id: r.id, agent: r.agent, by: r.user?.name ?? null, summary: r.summary, at: r.createdAt.toISOString() })), total };
}

/** Take a change to undo it: only one person gets it, however many press the button. Null if someone already has. */
export async function claimChange(courseId: string, id: string, userId: string): Promise<{ change: CourseChange; summary: string } | null> {
  const { count } = await prisma.assistantChange.updateMany({ where: { id, courseId, undoneAt: null }, data: { undoneAt: new Date(), undoneById: userId } });
  if (!count) return null;
  const r = await prisma.assistantChange.findUnique({ where: { id }, select: { change: true, summary: true } });
  return r && { change: r.change as unknown as CourseChange, summary: r.summary };
}

/** It couldn't be undone after all: it can be tried again. */
export const releaseChange = (courseId: string, id: string, userId: string) => prisma.assistantChange.updateMany({ where: { id, courseId, undoneById: userId }, data: { undoneAt: null, undoneById: null } });
