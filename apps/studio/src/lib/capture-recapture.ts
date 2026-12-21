/**
 * Recapture: take a capture's screen again and keep its edits (docs/capture/PLAN.md, Phase 2).
 *
 * 1. Carmia Capture uploads the new screen for an existing capture (POST /api/captures/:id/recapture).
 * 2. Every edit the current version carries (since its last capture or recapture) is matched onto the new screen
 *    (@carmia/capture reanchorOps) and applied. The result waits on the capture as its pending recapture, with the
 *    edits that couldn't be carried over listed.
 * 3. Someone compares old and new, then keeps it (a new version, source "recapture") or discards it.
 *
 * A "recapture" version stores the new screen as taken (`baseKey`) and the carried edits (`ops`), so the next
 * recapture matches against the screen those edits were made on.
 */
import "server-only";
import { applyOps, describe, opIds, parseHtml, reanchorOps, type CaptureOp, type LostEdit } from "@carmia/capture/server";
import { Prisma } from "../generated/prisma/client";
import { editChain } from "./capture-chain";
import { CaptureEditError } from "./capture-edits";
import type { ParsedUpload } from "./capture-upload";
import { prisma } from "./db";
import { getHtml, putHtml } from "./web-captures";

type Who = { id: string };

/** A recapture waiting on a capture (WebCapture.recapture). */
export interface PendingRecapture {
  /** The version it was made against: keeping it needs the capture still there. */
  base: number;
  /** The new screen as taken, and with the edits carried over. */
  rawKey: string;
  key: string;
  bytes: number;
  /** The carried edits (on the new screen's ids), and how many there were. */
  ops: CaptureOp[];
  total: number;
  /** Edits that couldn't be carried over: their element is gone, or they no longer apply. */
  lost: (LostEdit & { reason: string })[];
  /** The editor's unpublished draft, carried over too (null: there was none). */
  draft: { ops: CaptureOp[]; lost: number } | null;
  kind: "web" | "image";
  url: string;
  title: string;
  viewport: ParsedUpload["viewport"];
  scroll: ParsedUpload["scroll"];
  click: { cf: string; x: number; y: number } | null;
  at: string;
  by: { id: string; name: string };
}

export const pendingOf = (r: unknown): PendingRecapture | null => (r && typeof r === "object" && "key" in r ? (r as PendingRecapture) : null);

/** Store a new screen for a capture as its pending recapture, carrying its edits over. Replaces one already waiting. */
export async function createRecapture(user: Who & { name: string }, captureId: string, u: ParsedUpload, page: string): Promise<PendingRecapture> {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, select: { version: true, click: true, draftOps: true, draftBase: true, versions: { select: { n: true, source: true, htmlKey: true, baseKey: true, ops: true } } } });
  if (!cap) throw new CaptureEditError("That capture doesn't exist any more.", 404);
  const chain = editChain(cap.versions, cap.version);
  const oldPage = (await getHtml(chain.baseKey)) ?? "";
  const draftOps = cap.draftBase === cap.version && Array.isArray(cap.draftOps) ? (cap.draftOps as CaptureOp[]) : [];
  const oldClick = cap.click && typeof cap.click === "object" && "cf" in cap.click ? (cap.click as { cf: string; x: number; y: number }) : null;

  const carried = oldPage ? reanchorOps(oldPage, page, chain.ops, { also: oldClick?.cf ? [oldClick.cf] : [] }) : { ops: [], lost: chain.ops.map((o, index) => ({ index, op: o.op, element: "the earlier screen" })), map: {} as Record<string, string> };
  const lost: PendingRecapture["lost"] = carried.lost.map((l) => ({ ...l, reason: "Its element isn't on the new screen." }));
  // Edits whose element was found but which don't apply there (say, an image edit on what's now text).
  const applied = applyOps(page, carried.ops);
  const kept = carried.ops.filter((_, i) => !applied.skipped.includes(i));
  if (applied.skipped.length) {
    // carried.ops is chain.ops without the lost ones, in order: map back to the edit's number.
    const gone = new Set(carried.lost.map((l) => l.index));
    const origin = chain.ops.map((_, i) => i).filter((i) => !gone.has(i));
    const oldDoc = parseHtml(oldPage);
    for (const i of applied.skipped) {
      const op = chain.ops[origin[i]!]!;
      const id = opIds(op)[0];
      lost.push({ index: origin[i]!, op: op.op, element: id ? describe(oldDoc, id.split("-")[0]!) : "the whole screen", reason: "It no longer applies on the new screen." });
    }
  }
  const draft = draftOps.length && oldPage ? reanchorOps(oldPage, page, draftOps) : null;

  const [raw, result] = await Promise.all([putHtml(page), putHtml(applied.html)]);
  // The click mark: where this recapture was clicked, else the old mark on its element found again.
  const click = u.click ?? (oldClick?.cf && carried.map[oldClick.cf] ? { ...oldClick, cf: carried.map[oldClick.cf]! } : null);
  const pending: PendingRecapture = {
    base: cap.version,
    rawKey: raw.key,
    key: result.key,
    bytes: result.bytes,
    ops: kept,
    total: chain.ops.length,
    lost: lost.sort((a, b) => a.index - b.index),
    draft: draft ? { ops: draft.ops, lost: draft.lost.length } : null,
    kind: u.kind,
    url: u.url,
    title: u.title,
    viewport: u.viewport,
    scroll: u.scroll,
    click,
    at: new Date().toISOString(),
    by: { id: user.id, name: user.name },
  };
  await prisma.webCapture.update({ where: { id: captureId }, data: { recapture: pending as unknown as Prisma.InputJsonValue } });
  return pending;
}

/** Keep the pending recapture: it becomes the next version, with its carried edits (and the draft, carried over). */
export async function keepRecapture(user: Who, captureId: string): Promise<{ version: number }> {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, select: { version: true, recapture: true } });
  if (!cap) throw new CaptureEditError("That capture doesn't exist any more.", 404);
  const p = pendingOf(cap.recapture);
  if (!p) throw new CaptureEditError("There's no recapture waiting for this screen.", 404);
  if (p.base !== cap.version) throw new CaptureEditError("This screen changed since it was recaptured. Recapture it again.", 409);
  const n = cap.version + 1;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.webCapture.updateMany({
      where: { id: captureId, version: cap.version },
      data: {
        version: n,
        recapture: Prisma.DbNull,
        url: p.url,
        title: p.title,
        viewport: p.viewport,
        scroll: p.scroll,
        click: p.click ?? Prisma.DbNull,
        kind: p.kind,
        ...(p.draft?.ops.length ? { draftOps: p.draft.ops as object[], draftBase: n, draftUpdatedAt: new Date() } : { draftOps: Prisma.DbNull, draftBase: null, draftUpdatedAt: null, draftById: null }),
      },
    });
    if (!count) throw new CaptureEditError("This screen changed since it was recaptured. Recapture it again.", 409);
    await tx.webCaptureVersion.create({ data: { captureId, n, htmlKey: p.key, bytes: p.bytes, source: "recapture", ops: p.ops as object[], baseKey: p.rawKey, createdById: user.id } });
  });
  return { version: n };
}

/** Discard the pending recapture. False if there was none. */
export async function discardRecapture(captureId: string): Promise<boolean> {
  const { count } = await prisma.webCapture.updateMany({ where: { id: captureId, recapture: { not: Prisma.DbNull } }, data: { recapture: Prisma.DbNull } });
  return count > 0;
}

/** What a pending recapture is, for the API and assistants. */
export const recaptureSummary = (p: PendingRecapture) => ({
  waiting: true,
  recapturedAt: p.at,
  recapturedBy: p.by.name,
  againstVersion: p.base,
  url: p.url,
  edits: { total: p.total, carried: p.ops.length, lost: p.lost.map((l) => ({ edit: l.index + 1, op: l.op, element: l.element, reason: l.reason })) },
  draft: p.draft ? { carried: p.draft.ops.length, lost: p.draft.lost } : null,
});
