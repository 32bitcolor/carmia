import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { CAPTURE_LIMITS } from "@carmia/capture";
import { prisma } from "@/lib/db";
import { assetFile, captureCaller, hasAssetFile, isSha, putAssetFile } from "@/lib/web-captures";
import { errorText } from "@/lib/error-text";

/** Types a capture may load. Anything else is served as a download-only octet stream (and the CSP blocks scripts anyway). */
const SAFE = /^(image\/(png|jpe?g|gif|webp|avif|svg\+xml|x-icon|vnd\.microsoft\.icon|bmp)|font\/[\w-]+|application\/(font-woff2?|x-font-\w+|vnd\.ms-fontobject)|video\/(mp4|webm)|audio\/(mpeg|mp4|ogg|wav|webm)|text\/css)$/;

/** Upload one file (raw body), named by its SHA-256; verified before it's kept. */
export async function PUT(req: Request, ctx: { params: Promise<{ sha: string }> }) {
  const { sha } = await ctx.params;
  if (!isSha(sha)) return Response.json({ error: "Name the file by its SHA-256." }, { status: 400 });
  const c = await captureCaller(req, { write: true });
  if (c instanceof Response) return c;
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > CAPTURE_LIMITS.asset) return Response.json({ error: "That file is too large." }, { status: 413 });
  const data = Buffer.from(await req.arrayBuffer());
  if (data.length > CAPTURE_LIMITS.asset) return Response.json({ error: "That file is too large." }, { status: 413 });
  const mime = (req.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim().toLowerCase().slice(0, 100);
  try {
    await putAssetFile(sha, data);
  } catch (e) {
    return Response.json({ error: errorText(e, "That file couldn't be saved.") }, { status: 422 });
  }
  return c.run(async () => {
    await prisma.webCaptureAsset.upsert({ where: { orgId_sha256: { orgId: c.user.orgId, sha256: sha } }, create: { sha256: sha, mime, bytes: data.length }, update: {} });
    return Response.json({ ok: true }, { status: 201 });
  });
}

/** A capture file, for this organization's viewers. Immutable: its name is its content. */
export async function GET(req: Request, ctx: { params: Promise<{ sha: string }> }) {
  const { sha } = await ctx.params;
  if (!isSha(sha)) return new Response("Not found", { status: 404 });
  const c = await captureCaller(req);
  if (c instanceof Response) return new Response("Not found", { status: 404 });
  return c.run(async () => {
    const row = await prisma.webCaptureAsset.findFirst({ where: { sha256: sha }, select: { mime: true, bytes: true } });
    const f = assetFile(sha);
    if (!row || !f || !(await hasAssetFile(sha))) return new Response("Not found", { status: 404 });
    const type = SAFE.test(row.mime) ? row.mime : "application/octet-stream";
    return new Response(Readable.toWeb(createReadStream(f)) as ReadableStream, {
      headers: { "content-type": type, "content-length": String(row.bytes), "cache-control": "private, max-age=31536000, immutable, no-transform", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" },
    });
  });
}
