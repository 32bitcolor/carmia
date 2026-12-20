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
import { renderCapture, STEP_TYPES, type CapturePolicy } from "@carmia/capture";
import { parseDocument, DomUtils } from "htmlparser2";
import type { ChildNode, Element } from "domhandler";
import { ASSET_DIR } from "./assets";
import { currentUser, type SessionUser } from "./auth";
import { prisma } from "./db";
import { activeOrgId, withOrg } from "./org-context";
import { authenticateBearer } from "./tokens";

const { findOne, textContent } = DomUtils;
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

/** Image types the editor accepts for Replace image and Background (sniffed, not trusted from the client). */
export function imageMime(data: Buffer): string | null {
  const h = data.subarray(0, 16);
  if (h[0] === 0x89 && h.toString("latin1", 1, 4) === "PNG") return "image/png";
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return "image/jpeg";
  if (h.toString("latin1", 0, 4) === "GIF8") return "image/gif";
  if (h.toString("latin1", 0, 4) === "RIFF" && h.toString("latin1", 8, 12) === "WEBP") return "image/webp";
  if (h.toString("latin1", 4, 8) === "ftyp" && /^avi[fs]/.test(h.toString("latin1", 8, 12))) return "image/avif";
  const head = data.subarray(0, 1024).toString("utf8").replace(/^\uFEFF/, "").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}

/** Keep an image for this organization's captures (content-addressed); returns what IMAGE/BACKGROUND ops take. */
export async function storeCaptureImage(data: Buffer): Promise<{ sha256: string; mime: string; bytes: number }> {
  const mime = imageMime(data);
  if (!mime) throw new Error("Use a PNG, JPEG, GIF, WebP, AVIF or SVG image.");
  const sha = sha256(data);
  await putAssetFile(sha, data);
  await prisma.webCaptureAsset.upsert({ where: { orgId_sha256: { orgId: await activeOrgId(), sha256: sha } }, create: { sha256: sha, mime, bytes: data.length }, update: {} });
  return { sha256: sha, mime, bytes: data.length };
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
  return renderStored(v && (await getHtml(v.htmlKey)));
}

/** A stored capture page as viewers load it (assets through this organization's asset route). */
export const renderStored = (html: string | null | undefined) => (html ? renderCapture(html, { assetUrl: (sha) => `/api/captures/assets/${sha}`, assetOrigin: "'self'" }) : null);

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

/* ------------------------------------------------------------------ for assistants (MCP) */

/** A capture's stored document (latest version, or version n). */
export async function captureHtml(captureId: string, n?: number): Promise<string | null> {
  const cap = await prisma.webCapture.findUnique({ where: { id: captureId }, select: { version: true } });
  if (!cap) return null;
  const v = await prisma.webCaptureVersion.findUnique({ where: { captureId_n: { captureId, n: n ?? cap.version } }, select: { htmlKey: true } });
  return v ? getHtml(v.htmlKey) : null;
}

/**
 * The document with this organization's files inlined as data: URLs, for the renderer (which has no network).
 * Smallest files first within a budget, so a page with a huge video still gets its fonts and pictures.
 */
export async function inlinedCapture(html: string, budget = 30 * 1024 * 1024): Promise<string> {
  const shas = [...new Set(html.match(/cf-asset:[0-9a-f]{64}/g)?.map((m) => m.slice(9)) ?? [])];
  const rows = await prisma.webCaptureAsset.findMany({ where: { sha256: { in: shas } }, select: { sha256: true, mime: true, bytes: true }, orderBy: { bytes: "asc" } });
  const urls = new Map<string, string>();
  let used = 0;
  for (const r of rows) {
    if (used + r.bytes > budget) break;
    const f = assetFile(r.sha256);
    const data = f && (await readFile(f).catch(() => null));
    if (!data) continue;
    used += data.length;
    const mime = /^[\w.+-]+\/[\w.+-]+$/.test(r.mime) ? r.mime : "application/octet-stream";
    urls.set(r.sha256, `data:${mime};base64,${data.toString("base64")}`);
  }
  return renderCapture(html, { assetUrl: (sha) => urls.get(sha) ?? "data:,", assetOrigin: "data:" });
}

/** How a person would name an element of a capture: "button “Add user”", "link “Devices”", "checkbox “Agree”". */
export function describeElement(html: string, cf: string): string | null {
  // Find the element by data-cf; gather its text and labeling attributes (htmlparser2: no DOM needed).
  const doc = parseDocument(html);
  const el = findOne((e) => e.attribs?.["data-cf"] === cf, doc.children, true);
  if (!el) return null;
  const a = el.attribs;
  const text = textContent(el).replace(/\s+/g, " ").trim();
  // Form fields are named by their label: aria-labelledby, <label for=id>, or a wrapping <label>.
  const labelOf = () => {
    const by = a["aria-labelledby"]?.split(/\s+/).map((id) => findOne((e) => e.attribs?.id === id, doc.children, true)).filter((e): e is Element => !!e);
    if (by?.length) return by.map((e) => textContent(e)).join(" ");
    const forId = a.id && findOne((e) => e.name === "label" && e.attribs?.for === a.id, doc.children, true);
    if (forId) return textContent(forId);
    for (let p = el.parent as Element | null; p && "name" in p; p = p.parent as Element | null) if (p.name === "label") return textContent(p);
    return "";
  };
  const field = /^(input|select|textarea|meter|progress)$/.test(el.name);
  const label = field ? labelOf().replace(/\s+/g, " ").trim() : "";
  const name = a["aria-label"] || label || (field ? "" : text) || a.title || a.alt || a.placeholder || (a.type === "submit" || a.type === "button" ? a.value : "") || a.name || "";
  const role = a.role || (el.name === "a" ? "link" : el.name === "input" ? (a.type === "checkbox" || a.type === "radio" ? a.type : a.type === "submit" || a.type === "button" ? "button" : "text field") : el.name === "select" ? "dropdown" : el.name === "textarea" ? "text box" : el.name === "img" ? "image" : el.name === "summary" ? "disclosure" : el.name);
  return name ? `${role} “${name.slice(0, 120)}”` : role;
}

/** The plain words of a capture, for searching and summaries. */
export function captureWords(html: string, max = 4000): string {
  const doc = parseDocument(html);
  const skip = (e: Element) => /^(style|script|template|head|title|svg)$/.test(e.name);
  const parts: string[] = [];
  const walk = (nodes: ChildNode[]) => {
    for (const n of nodes) {
      if (n.type === "text") parts.push((n as unknown as { data: string }).data);
      else if ("children" in n && !(n.type === "tag" && skip(n as Element))) walk((n as Element).children);
    }
  };
  walk(doc.children);
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, max);
}

/* ------------------------------------------------------------------ capture sessions (extension 0.4) */

/** The organization's capture domain policy (the extension fetches it with the session; uploads are checked too). */
export async function capturePolicy(orgId: string): Promise<CapturePolicy> {
  const s = await prisma.orgSettings.findUnique({ where: { id: orgId }, select: { captureAllowDomains: true, captureBlockDomains: true } });
  return { allow: s?.captureAllowDomains ?? [], block: s?.captureBlockDomains ?? [] };
}

/** A screenshot capture's stored document: the one image, at the screen's width (every viewer and MCP then shows it). */
export function imageCaptureHtml(sha: string, title: string): string {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!DOCTYPE html><html data-cf="0"><head data-cf="1"><meta charset="utf-8" data-cf="2"><title data-cf="3">${esc(title)}</title><style data-cf="4">html,body{margin:0;background:#fff}img{display:block;width:100%;height:auto}</style></head><body data-cf="5"><img data-cf="6" alt="${esc(title || "Screenshot")}" src="cf-asset:${sha}"></body></html>`;
}

/** Simulations (groups) in a collection, in the order they were first captured, with their screen counts. */
export async function collectionGroups(collectionId: string): Promise<{ key: string; name: string; count: number }[]> {
  const rows = await prisma.webCapture.findMany({ where: { collectionId }, orderBy: { position: "asc" }, select: { groupKey: true, groupName: true } });
  const groups = new Map<string, { key: string; name: string; count: number }>();
  for (const r of rows) {
    const g = groups.get(r.groupKey) ?? { key: r.groupKey, name: r.groupName, count: 0 };
    g.count++;
    groups.set(r.groupKey, g);
  }
  return [...groups.values()];
}

/** Clean step fields from a request: text up to 2,000 characters, a known type. */
export function stepFields(body: { stepText?: unknown; stepType?: unknown; groupKey?: unknown; groupName?: unknown }) {
  const out: { stepText?: string; stepType?: string; groupKey?: string; groupName?: string } = {};
  if (typeof body.stepText === "string") out.stepText = body.stepText.trim().slice(0, 2000);
  if (typeof body.stepType === "string" && (STEP_TYPES as readonly string[]).includes(body.stepType)) out.stepType = body.stepType;
  if (typeof body.groupKey === "string" && /^[\w-]{0,64}$/.test(body.groupKey)) out.groupKey = body.groupKey;
  if (typeof body.groupName === "string") out.groupName = body.groupName.trim().slice(0, 120);
  return out;
}
