/**
 * Web captures (docs/capture/PLAN.md): storage and request auth shared by the /api/captures routes.
 *
 * Files are content-addressed on disk under ASSET_DIR/webcapture/: assets as <sha256>, documents as
 * <sha256>.html.gz. The bytes are shared, but an organization only reaches a file through its own
 * WebCaptureAsset row (or its own versions), so nothing leaks between organizations: a file that
 * exists for another organization is still reported missing and must be uploaded (and verified).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { renderCapture } from "@carmia/capture";
import { ASSET_DIR } from "./assets";
import { currentUser, type SessionUser } from "./auth";
import { prisma } from "./db";
import { withOrg } from "./org-context";
import { authenticateBearer } from "./tokens";

const DIR = join(/* turbopackIgnore: true */ ASSET_DIR, "webcapture");
const SHA = /^[0-9a-f]{64}$/;
export const isSha = (s: string) => SHA.test(s);
export const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

/** Where a capture asset's bytes live (null for anything that isn't a sha256). */
export const assetFile = (sha: string) => (SHA.test(sha) ? join(DIR, sha) : null);

export async function hasAssetFile(sha: string) {
  const f = assetFile(sha);
  return !!f && (await stat(f).then((s) => s.isFile(), () => false));
}

/** Store an asset's bytes (verified against its claimed sha256). */
export async function putAssetFile(sha: string, data: Buffer) {
  const f = assetFile(sha);
  if (!f) throw new Error("bad sha");
  if (sha256(data) !== sha) throw new Error("That file doesn't match its checksum.");
  await mkdir(DIR, { recursive: true });
  const tmp = `${f}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, f);
}

/** Store a document; returns its key and size. */
export async function putHtml(html: string): Promise<{ key: string; bytes: number }> {
  const key = sha256(html);
  const f = join(DIR, `${key}.html.gz`);
  await mkdir(DIR, { recursive: true });
  if (!(await stat(f).then(() => true, () => false))) {
    const tmp = `${f}.${process.pid}.tmp`;
    await writeFile(tmp, gzipSync(html));
    await rename(tmp, f);
  }
  return { key, bytes: Buffer.byteLength(html) };
}

export async function getHtml(key: string): Promise<string | null> {
  if (!SHA.test(key)) return null;
  const gz = await readFile(join(DIR, `${key}.html.gz`)).catch(() => null);
  return gz ? gunzipSync(gz).toString("utf8") : null;
}


/** A capture's document as viewers load it (assets through this organization's asset route). */
export async function renderedCapture(captureId: string, n?: number): Promise<string | null> {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, select: { version: true } });
  if (!cap) return null;
  const v = await prisma.webCaptureVersion.findUnique({ where: { captureId_n: { captureId, n: n ?? cap.version } }, select: { htmlKey: true } });
  const html = v && (await getHtml(v.htmlKey));
  return html ? renderCapture(html, { assetUrl: (sha) => `/api/captures/assets/${sha}`, assetOrigin: "'self'" }) : null;
}

export interface CaptureCaller {
  user: SessionUser;
  /** Run work in the caller's organization (token callers have no session to supply it). */
  run: <T>(fn: () => Promise<T>) => Promise<T>;
}

/**
 * Who's calling: a browser session, or the extension with a personal token (Authorization: Bearer cf_…).
 * Viewers can look at captures but not make them (`write`).
 */
export async function captureCaller(req: Request, opts: { write?: boolean } = {}): Promise<CaptureCaller | Response> {
  const header = req.headers.get("authorization");
  let caller: CaptureCaller | null = null;
  if (header) {
    const auth = await authenticateBearer(header);
    if (!auth) return Response.json({ error: "That token isn't valid any more. Create a new personal token in Carmia (AI connections)." }, { status: 401 });
    caller = { user: auth.user, run: (fn) => withOrg(auth.user.orgId, fn) };
  } else {
    const user = await currentUser();
    if (user) caller = { user, run: (fn) => fn() };
  }
  if (!caller) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (opts.write && caller.user.role === "VIEWER") return Response.json({ error: "Viewers can't capture. Ask an owner to make you an editor." }, { status: 403 });
  return caller;
}

/** Read a request body as text, gunzipping when the extension compressed it, refusing past `max` bytes. */
export async function readBody(req: Request, max: number): Promise<string> {
  const raw = Buffer.from(await req.arrayBuffer());
  const gz = req.headers.get("content-encoding-cf") === "gzip";
  if (!gz && raw.length > max) throw new Error("TOO_LARGE");
  const text = gz ? gunzipSync(raw, { maxOutputLength: max }).toString("utf8") : raw.toString("utf8");
  return text;
}
