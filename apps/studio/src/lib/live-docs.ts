import "server-only";
import { Y } from "@carmia/collab";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { AccessError, asLevel, atLeast, courseAccess } from "./access";
import { recordAssistantChange, watchAssistant } from "./assistant-changes";
import { mintCollabToken, type SessionUser } from "./auth";

/**
 * Server-side access to live course documents. The studio server joins a
 * course through the collab server exactly like a browser editor does, so
 * edits made here (e.g. by an AI over MCP) appear instantly in every open
 * editor, are validated by the same operations, and are persisted by the
 * collab server. Connections are reused briefly, then closed when idle.
 */
const COLLAB_URL = process.env.COLLAB_INTERNAL_URL ?? process.env.COLLAB_PUBLIC_URL ?? "ws://localhost:3200";
const IDLE_MS = 30_000;

interface Entry {
  doc: Y.Doc;
  provider: HocuspocusProvider;
  ready: Promise<void>;
  timer?: ReturnType<typeof setTimeout>;
  readOnly: boolean;
}

// Shared across route handlers (they can get separate module instances).
const g = globalThis as unknown as { __cfLiveDocs?: Map<string, Entry> };
const entries = (g.__cfLiveDocs ??= new Map<string, Entry>());
// But a document only works with the Yjs it was made with: route handlers and server actions can each bundle
// their own copy, and inserting another copy's Y.Map fails ("Unexpected content type"). So each module
// instance keeps its own connections in the shared map.
const INSTANCE = Math.random().toString(36).slice(2);

function open(courseId: string, user: SessionUser, agent: string): Entry {
  const key = `${INSTANCE}:${courseId}:${user.id}:${user.role}:${agent}`;
  const existing = entries.get(key);
  if (existing) return existing;
  const doc = new Y.Doc();
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const ready = new Promise<void>((res, rej) => ((resolve = res), (reject = rej)));
  const provider = new HocuspocusProvider({
    url: COLLAB_URL,
    name: courseId,
    document: doc,
    token: () => mintCollabToken(user, courseId),
    onSynced: ({ state }) => state && resolve(),
    onAuthenticationFailed: ({ reason }) => reject(new Error(`Not allowed to open this course (${reason})`)),
  });
  // Show up in the editor's presence avatars (system readers such as exports stay invisible).
  if (!agent.startsWith("system:")) provider.setAwarenessField("user", { name: `${agent} (AI)`, color: "#d97757" });
  const timeout = setTimeout(() => reject(new Error("Timed out connecting to the collaboration server")), 10_000);
  ready.finally(() => clearTimeout(timeout)).catch(() => {});
  const entry: Entry = { doc, provider, ready, readOnly: user.role === "VIEWER" };
  entries.set(key, entry);
  ready.catch(() => close(key));
  return entry;
}

function close(key: string) {
  const e = entries.get(key);
  if (!e) return;
  clearTimeout(e.timer);
  e.provider.destroy();
  entries.delete(key);
}

/** Wait until the collab server has acknowledged every local change. */
function flushed(provider: HocuspocusProvider, ms = 8000): Promise<void> {
  if (provider.unsyncedChanges === 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => (provider.off("unsyncedChanges", on), reject(new Error("Timed out saving changes"))), ms);
    const on = ({ number }: { number: number }) => {
      if (number === 0) (clearTimeout(t), provider.off("unsyncedChanges", on), resolve());
    };
    provider.on("unsyncedChanges", on);
  });
}

/**
 * Run `fn` against the live document. Writes are rejected for viewers; the
 * call resolves only after the collab server has the changes.
 */
export async function withLiveDoc<T>(courseId: string, person: SessionUser, agent: string, fn: (doc: Y.Doc) => T, opts: { write?: boolean } = {}): Promise<T> {
  // Every server-side read and write (AI assistants, exports) goes through the same access rules as the editor.
  const level = await courseAccess(person, courseId);
  if (level === "none") throw new AccessError(`No course with id ${courseId}. Use list_courses to find ids.`);
  if (opts.write && !atLeast(level, "edit"))
    throw new AccessError(person.role === "VIEWER" ? "Your role is Viewer: you can read courses but not change them." : "You can view this course but not change it. Ask its owner for edit access.");
  const user = asLevel(person, level);
  const key = `${INSTANCE}:${courseId}:${user.id}:${user.role}:${agent}`;
  const e = open(courseId, user, agent);
  await e.ready;
  if (opts.write && e.readOnly) throw new AccessError("Your role is Viewer: you can read courses but not change them.");
  clearTimeout(e.timer);
  try {
    // What an assistant changes is kept, so people can undo it.
    const change = opts.write ? watchAssistant(e.doc, agent) : null;
    const result = fn(e.doc);
    const made = change?.();
    if (opts.write) await flushed(e.provider);
    if (made) await recordAssistantChange(courseId, user.id, made);
    return result;
  } finally {
    e.timer = setTimeout(() => close(key), IDLE_MS);
  }
}

/**
 * The course as it is right now. Reads through the collab server (the database
 * copy lags live edits by a few seconds), falling back to the stored state if
 * the collab server can't be reached.
 */
export async function readLiveCourse(courseId: string, user?: SessionUser) {
  const { prisma } = await import("./db");
  const { readCourse } = await import("@carmia/collab");
  // Not the stored Yjs state (the largest column): it is only needed if the collab server can't be reached.
  const row = await prisma.course.findUnique({ where: { id: courseId }, select: { orgId: true, owner: { select: { id: true, email: true, name: true, memberships: { select: { orgId: true, role: true } } } } } });
  if (!row) return null;
  const reader: SessionUser = user ?? { id: row.owner.id, email: row.owner.email, name: row.owner.name, orgId: row.orgId, role: row.owner.memberships.find((m) => m.orgId === row.orgId)?.role ?? "VIEWER" };
  try {
    return await withLiveDoc(courseId, reader, "system:export", (doc) => readCourse(doc));
  } catch (e) {
    // Only a connection problem falls back to the stored copy; a refusal stays a refusal.
    if (e instanceof AccessError) throw e;
    const stored = await prisma.course.findUnique({ where: { id: courseId }, select: { yjsState: true } });
    if (!stored) return null;
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(stored.yjsState));
    return readCourse(doc);
  }
}
