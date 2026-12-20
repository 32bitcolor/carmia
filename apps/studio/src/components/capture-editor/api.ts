/**
 * The editor's HTTP client: every call to the capture edit API (docs/capture/EDITOR-CONTRACT.md) goes through here.
 */
import type { CaptureDraft, CaptureOp } from "@carmia/capture";

export interface VersionInfo {
  n: number;
  source: string;
  createdAt: string;
  createdBy: { name: string; email: string } | null;
}

export interface EditState {
  capture: { id: string; title: string; url: string; viewport: { width: number; height: number }; version: number; collectionId: string };
  draft: CaptureDraft | null;
  versions: VersionInfo[];
}

/** The draft's base is no longer the capture's version (a recapture or a restore happened elsewhere). */
export class StaleDraftError extends Error {
  constructor(public current: number) {
    super("This capture has a newer version.");
  }
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function fail(r: Response, fallback: string): Promise<never> {
  const body = (await r.json().catch(() => null)) as { error?: string } | null;
  throw new ApiError(body?.error ?? fallback, r.status);
}

const json = { "content-type": "application/json" };

/** A version number from a response that may hold the number or a version object. */
function versionOf(v: unknown): number {
  if (typeof v === "number") return v;
  if (v && typeof v === "object") {
    const o = v as { n?: unknown; version?: unknown; current?: unknown };
    for (const k of [o.n, o.version, o.current]) if (typeof k === "number") return k;
  }
  return NaN;
}

export async function getEditState(id: string): Promise<EditState> {
  const r = await fetch(`/api/captures/${id}/edit`, { cache: "no-store" });
  if (!r.ok) return fail(r, "Couldn't open this capture for editing.");
  return r.json();
}

export async function saveDraft(id: string, baseVersion: number, ops: CaptureOp[], opts: { keepalive?: boolean } = {}): Promise<CaptureDraft | null> {
  const r = await fetch(`/api/captures/${id}/draft`, { method: "PUT", headers: json, body: JSON.stringify({ baseVersion, ops }), keepalive: opts.keepalive });
  if (r.status === 409) {
    const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    throw new StaleDraftError(versionOf(body?.version ?? body?.current ?? body?.capture ?? body));
  }
  if (!r.ok) return fail(r, "Couldn't save your draft.");
  const body = (await r.json().catch(() => null)) as { draft?: CaptureDraft } | null;
  return body?.draft ?? null;
}

export async function deleteDraft(id: string): Promise<void> {
  const r = await fetch(`/api/captures/${id}/draft`, { method: "DELETE" });
  if (!r.ok && r.status !== 404) return fail(r, "Couldn't discard your changes.");
}

/** Publish the draft as a new version. Returns the new version number. */
export async function publish(id: string): Promise<number> {
  const r = await fetch(`/api/captures/${id}/publish`, { method: "POST" });
  if (r.status === 409) {
    const body = (await r.json().catch(() => null)) as Record<string, unknown> | null;
    throw new StaleDraftError(versionOf(body?.version ?? body?.current ?? body));
  }
  if (!r.ok) return fail(r, "Couldn't publish your changes.");
  return versionOf(((await r.json()) as { version: unknown }).version);
}

/** Restore version n (as a new version). Returns the new version number. */
export async function restoreVersion(id: string, n: number): Promise<number> {
  const r = await fetch(`/api/captures/${id}/versions/${n}/restore`, { method: "POST" });
  if (!r.ok) return fail(r, `Couldn't restore version ${n}.`);
  return versionOf(((await r.json()) as { version: unknown }).version);
}

/** Upload a file for Replace image or Background. */
export async function uploadAsset(file: File): Promise<{ sha256: string; mime: string }> {
  const fd = new FormData();
  fd.append("file", file);
  const r = await fetch(`/api/captures/assets/upload`, { method: "POST", body: fd });
  if (!r.ok) return fail(r, "Couldn't upload that file.");
  return r.json();
}

/** Where a version (or the base of the draft) is rendered for the editor's frame. */
export const renderUrl = (id: string, n: number) => `/api/captures/${id}/render?v=${n}`;
