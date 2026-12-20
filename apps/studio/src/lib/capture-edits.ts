/**
 * Editing web captures (docs/capture/EDITOR-CONTRACT.md): drafts, publishing, restoring. Shared by the
 * /api/captures/:id/* routes (the editor) and the MCP tools, so both follow the same rules.
 *
 * - One draft per capture: ops on top of `draftBase`. Saving a draft never creates a version.
 * - Publishing applies the draft to its base and creates version n+1 (source "edit"); restoring copies
 *   version n's HTML into a new version (source "restore"). History is never rewritten.
 * - Optimistic concurrency: a draft is saved, and a version created, only on the version it was based on;
 *   otherwise CaptureConflict (HTTP 409) with the current version.
 *
 * Every query runs in the caller's organization (the org-scoped Prisma client).
 */
import "server-only";
import { applyOps, parseOps, type CaptureDraft, type CaptureOp } from "@carmia/capture/server";
import { Prisma } from "../generated/prisma/client";
import { prisma } from "./db";
import { captureHtml, putHtml } from "./web-captures";

export const DRAFT_LIMITS = { ops: 5000, bytes: 8 * 1024 * 1024 } as const;

export class CaptureEditError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly data: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** The capture moved on (a recapture, a restore, an assistant's edit) since this edit's base. */
export class CaptureConflict extends CaptureEditError {
  constructor(version: number, draft: CaptureDraft | null) {
    super(`This capture changed: it's at version ${version} now. Reload it and make the edit again.`, 409, { current: version, version, draft });
  }
}

type Who = { id: string };

/** Apply ops, also collecting why each skipped op was skipped. */
function applyWithReasons(html: string, ops: CaptureOp[]) {
  const reasons = new Map<number, string>();
  const r = applyOps(html, ops, { onSkip: (i, why) => reasons.set(i, why) });
  return { ...r, reasons };
}

export type Skip = { index: number; op: string; reason: string };
const skipList = (ops: CaptureOp[], skipped: number[], reasons: Map<number, string>, offset = 0): Skip[] =>
  skipped.filter((i) => i >= offset).map((i) => ({ index: i - offset, op: ops[i]?.op ?? "?", reason: reasons.get(i) ?? "skipped" }));

const toDraft = (c: { id: string; draftOps: unknown; draftBase: number | null; draftUpdatedAt: Date | null }): CaptureDraft | null =>
  c.draftBase === null || !Array.isArray(c.draftOps) ? null : { captureId: c.id, baseVersion: c.draftBase, ops: c.draftOps as CaptureOp[], updatedAt: (c.draftUpdatedAt ?? new Date()).toISOString() };

const DRAFT_SELECT = { id: true, version: true, draftOps: true, draftBase: true, draftUpdatedAt: true } as const;

async function loadCapture(captureId: string) {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, select: { ...DRAFT_SELECT, name: true, title: true, url: true, viewport: true, collectionId: true, scroll: true } });
  if (!cap) throw new CaptureEditError("No capture with that id.", 404);
  return cap;
}

/** Validate ops from outside (API body, assistant). */
export function checkOps(input: unknown, max = DRAFT_LIMITS.ops): CaptureOp[] {
  const { ops, errors } = parseOps(input, max);
  if (errors.length) throw new CaptureEditError(errors.slice(0, 10).join("\n"), 400, { errors });
  if (JSON.stringify(ops).length > DRAFT_LIMITS.bytes) throw new CaptureEditError("Those edits are too large.", 413);
  return ops;
}

/** Everything the editor opens with. */
export async function editState(captureId: string) {
  const cap = await loadCapture(captureId);
  const versions = await prisma.webCaptureVersion.findMany({
    where: { captureId },
    orderBy: { n: "desc" },
    select: { n: true, source: true, createdAt: true, bytes: true, ops: true, createdBy: { select: { name: true, email: true } } },
  });
  return {
    capture: { id: cap.id, name: cap.name, title: cap.title, url: cap.url, viewport: cap.viewport, version: cap.version, collectionId: cap.collectionId, scroll: cap.scroll },
    draft: toDraft(cap),
    versions: versions.map((v) => ({ n: v.n, source: v.source, createdAt: v.createdAt.toISOString(), edits: Array.isArray(v.ops) ? v.ops.length : 0, createdBy: { name: v.createdBy.name, email: v.createdBy.email } })),
  };
}

export async function getDraft(captureId: string): Promise<{ version: number; draft: CaptureDraft | null }> {
  const cap = await loadCapture(captureId);
  return { version: cap.version, draft: toDraft(cap) };
}

/**
 * Save the draft (replacing its ops). 409 unless `baseVersion` is the capture's current version.
 * The write is conditional on the version, so a publish racing this save can't be overwritten.
 */
export async function saveDraft(user: Who, captureId: string, baseVersion: number, ops: CaptureOp[]): Promise<CaptureDraft> {
  const cap = await loadCapture(captureId);
  if (baseVersion !== cap.version) throw new CaptureConflict(cap.version, toDraft(cap));
  const now = new Date();
  const { count } = await prisma.webCapture.updateMany({ where: { id: captureId, version: baseVersion }, data: { draftOps: ops as object[], draftBase: baseVersion, draftUpdatedAt: now, draftById: user.id } });
  if (!count) {
    const fresh = await loadCapture(captureId);
    throw new CaptureConflict(fresh.version, toDraft(fresh));
  }
  return { captureId, baseVersion, ops, updatedAt: now.toISOString() };
}

/** Add ops to the end of the draft (starting one on the current version if there is none). Returns which new ops wouldn't apply. */
export async function appendToDraft(user: Who, captureId: string, ops: CaptureOp[], expectedVersion?: number): Promise<{ draft: CaptureDraft; skipped: Skip[]; version: number }> {
  const cap = await loadCapture(captureId);
  if (expectedVersion !== undefined && expectedVersion !== cap.version) throw new CaptureConflict(cap.version, toDraft(cap));
  const current = toDraft(cap);
  if (current && current.baseVersion !== cap.version) throw new CaptureEditError(`The open draft is based on version ${current.baseVersion}, but the capture is at version ${cap.version}. Publish or discard the draft first.`, 409, { version: cap.version, draft: current });
  const before = current?.ops ?? [];
  const all = checkOps([...before, ...ops]);
  const base = await baseHtml(captureId, cap.version);
  const { skipped, reasons } = applyWithReasons(base, all);
  const draft = await saveDraft(user, captureId, cap.version, all);
  return { draft, skipped: skipList(all, skipped, reasons, before.length), version: cap.version };
}

export async function discardDraft(captureId: string): Promise<boolean> {
  await loadCapture(captureId);
  const { count } = await prisma.webCapture.updateMany({ where: { id: captureId, draftBase: { not: null } }, data: { draftOps: Prisma.DbNull, draftBase: null, draftUpdatedAt: null, draftById: null } });
  return count > 0;
}

async function baseHtml(captureId: string, n: number): Promise<string> {
  const html = await captureHtml(captureId, n);
  if (html === null) throw new CaptureEditError(`Version ${n} of this capture is missing its page.`, 500);
  return html;
}

/**
 * Create version base+1 from `html`, only if the capture is still at `base` (else CaptureConflict).
 * `draft`: what to leave as the draft afterwards (null clears it).
 */
async function createVersion(user: Who, captureId: string, base: number, html: string, source: "edit" | "restore", ops: CaptureOp[], draft: { ops: CaptureOp[] } | null) {
  const { key, bytes } = await putHtml(html);
  const n = base + 1;
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.webCapture.updateMany({
        where: { id: captureId, version: base },
        data: draft ? { version: n, draftOps: draft.ops as object[], draftBase: n, draftUpdatedAt: new Date() } : { version: n, draftOps: Prisma.DbNull, draftBase: null, draftUpdatedAt: null, draftById: null },
      });
      if (!count) throw new CaptureConflict(-1, null);
      await tx.webCaptureVersion.create({ data: { captureId, n, htmlKey: key, bytes, source, ops: ops as object[], createdById: user.id } });
    });
  } catch (e) {
    if (e instanceof CaptureConflict) {
      const fresh = await loadCapture(captureId);
      throw new CaptureConflict(fresh.version, toDraft(fresh));
    }
    throw e;
  }
  return n;
}

/** Publish the draft as a new version. With no draft (or an empty one) nothing changes. */
export async function publishDraft(user: Who, captureId: string): Promise<{ version: number; skipped: number[]; published: boolean }> {
  const cap = await loadCapture(captureId);
  const draft = toDraft(cap);
  if (!draft) return { version: cap.version, skipped: [], published: false };
  if (draft.baseVersion !== cap.version) throw new CaptureConflict(cap.version, draft);
  if (!draft.ops.length) {
    await discardDraft(captureId);
    return { version: cap.version, skipped: [], published: false };
  }
  const { html, skipped } = applyOps(await baseHtml(captureId, cap.version), draft.ops);
  const version = await createVersion(user, captureId, cap.version, html, "edit", draft.ops, null);
  return { version, skipped, published: true };
}

/**
 * Apply ops and publish them as one new version (assistants). An open draft is kept: it moves onto the new
 * version (its ops still apply by id), so a person editing at the same time loses nothing; their editor
 * reloads on its next save (409).
 */
export async function applyAndPublish(user: Who, captureId: string, ops: CaptureOp[], expectedVersion?: number): Promise<{ version: number; skipped: Skip[]; draftKept: number }> {
  const cap = await loadCapture(captureId);
  if (expectedVersion !== undefined && expectedVersion !== cap.version) throw new CaptureConflict(cap.version, toDraft(cap));
  if (!ops.length) return { version: cap.version, skipped: [], draftKept: toDraft(cap)?.ops.length ?? 0 };
  const { html, skipped, reasons } = applyWithReasons(await baseHtml(captureId, cap.version), ops);
  const skips = skipList(ops, skipped, reasons);
  if (skipped.length === ops.length) throw new CaptureEditError(`None of those edits applied (${skips.slice(0, 5).map((s) => `ops[${s.index}] ${s.op}: ${s.reason}`).join("; ")}). Check the ids with get_capture_outline.`, 422, { skipped: skips });
  const draft = toDraft(cap);
  const keep = draft && draft.ops.length ? { ops: draft.ops } : null;
  const version = await createVersion(user, captureId, cap.version, html, "edit", ops, keep);
  return { version, skipped: skips, draftKept: keep?.ops.length ?? 0 };
}

/** A new version with version n's page. The draft (if any) moves onto it. */
export async function restoreVersion(user: Who, captureId: string, n: number): Promise<{ version: number }> {
  const cap = await loadCapture(captureId);
  if (!Number.isInteger(n) || n < 1 || n > cap.version) throw new CaptureEditError(`This capture has versions 1 to ${cap.version}.`, 404);
  if (n === cap.version) throw new CaptureEditError(`Version ${n} is already the current version.`, 400);
  const html = await baseHtml(captureId, n);
  const draft = toDraft(cap);
  const version = await createVersion(user, captureId, cap.version, html, "restore", [], draft && draft.ops.length ? { ops: draft.ops } : null);
  return { version };
}

/** The capture's stored page with its draft applied (or the current version when there is no draft). */
export async function draftHtml(captureId: string): Promise<{ html: string; version: number; draft: CaptureDraft | null; skipped: number[] }> {
  const cap = await loadCapture(captureId);
  const draft = toDraft(cap);
  const base = await baseHtml(captureId, draft?.baseVersion ?? cap.version);
  if (!draft?.ops.length) return { html: base, version: cap.version, draft, skipped: [] };
  const { html, skipped } = applyOps(base, draft.ops);
  return { html, version: cap.version, draft, skipped };
}

/** Errors as HTTP responses for the routes. */
export function editErrorResponse(e: unknown): Response {
  if (e instanceof CaptureEditError) return Response.json({ error: e.message, ...e.data }, { status: e.status });
  console.error("capture edit failed", e);
  return Response.json({ error: "That didn't work. Try again." }, { status: 500 });
}
