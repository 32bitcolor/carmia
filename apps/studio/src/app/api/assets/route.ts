import { randomBytes } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { faceFromFilename } from "@carmia/brand";
import { CHUNKED_MAX, fontFormat, KINDS, kindOf, moveIntoPlace, originalImage, processImage, receive, saveAsset } from "@/lib/assets";
import { takeUpload } from "@/lib/chunked-upload";
import { prisma } from "@/lib/db";
import { errorText } from "@/lib/error-text";

/**
 * Upload a file as the raw request body (streamed to disk, never held in memory):
 *   POST /api/assets?name=<filename>[&folder=<image folder id>][&keep=1]   Content-Type: <mime>
 * or, for video and audio over one request's worth, a finished chunked upload (/api/assets/uploads):
 *   POST /api/assets?name=<filename>&upload=<id>   Content-Type: <mime>
 * Images (incl. SVG, rasterized) are normalized to WebP, or with keep=1 stored as they are (PNG, JPEG, GIF, WebP, AVIF); videos, WebVTT captions and fonts are stored as-is.
 * Not behind proxy.ts (that would buffer the body), so auth is checked here.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't upload." }, { status: 403 });
  const name = (new URL(req.url).searchParams.get("name") ?? "upload").slice(0, 200);
  const mime = (req.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  const kind = kindOf(mime, name);
  if (!kind) return Response.json({ error: "Use an image, a video (MP4, WebM), audio (MP3, M4A, OGG, WAV), captions (.vtt), a font, or a document (PDF, Office, CSV, ZIP…)." }, { status: 415 });
  const limit = KINDS[kind].max;
  const uploadId = new URL(req.url).searchParams.get("upload");
  let upload;
  if (uploadId) {
    if (kind !== "video" && kind !== "audio") return Response.json({ error: "Only video and audio arrive in chunks." }, { status: 400 });
    try {
      upload = await takeUpload(user.id, uploadId);
    } catch (e) {
      return Response.json({ error: errorText(e, "That upload doesn't exist.") }, { status: 400 });
    }
    if (upload.bytes > CHUNKED_MAX[kind]) return (await rm(upload.tmp, { force: true }), Response.json({ error: "That file is too large." }, { status: 413 }));
  } else {
    if (Number(req.headers.get("content-length") ?? 0) > limit || !req.body) return Response.json({ error: `That file is too large (max ${Math.round(limit / 1048576)} MB).` }, { status: 413 });
    try {
      upload = await receive(req.body, limit);
    } catch (e) {
      const big = e instanceof Error && e.message === "TOO_LARGE";
      return Response.json({ error: big ? `That file is too large (max ${Math.round(limit / 1048576)} MB).` : "Upload interrupted." }, { status: big ? 413 : 400 });
    }
  }

  const id = randomBytes(12).toString("hex");
  try {
    if (kind === "image") {
      const keep = new URL(req.url).searchParams.get("keep") === "1";
      const img = keep
        ? await originalImage(upload.tmp).catch((e: Error) => ({ error: /Keep original/.test(e.message) ? e.message : "That file couldn't be read as an image." }))
        : await processImage(upload.tmp).then((r) => ({ ...r, ext: "webp", mime: "image/webp" })).catch(() => ({ error: "That file couldn't be read as an image." }));
      if ("error" in img) return Response.json({ error: img.error }, { status: 422 });
      const key = `${id}.${img.ext}`;
      await saveAsset(key, img.data);
      // From the image library: straight into the folder being viewed.
      const folder = new URL(req.url).searchParams.get("folder");
      const folderId = folder ? ((await prisma.imageFolder.findUnique({ where: { id: folder }, select: { id: true } }))?.id ?? null) : null;
      await prisma.asset.create({ data: { key, name, mime: img.mime, width: img.width, height: img.height, bytes: img.data.length, uploaderId: user.id, folderId } });
      return Response.json({ src: `/assets/${key}`, width: img.width, height: img.height, alt: "" });
    }
    if (kind === "font") {
      const fmt = fontFormat(new Uint8Array(await readFile(upload.tmp)).subarray(0, 4));
      if (!fmt) return Response.json({ error: "That file isn't a font (WOFF2, WOFF, TTF or OTF)." }, { status: 422 });
      const key = `${id}.${fmt}`;
      await moveIntoPlace(upload.tmp, key);
      await prisma.asset.create({ data: { key, name, mime: `font/${fmt}`, bytes: upload.bytes, uploaderId: user.id } });
      return Response.json({ src: `/assets/${key}`, ...faceFromFilename(name) });
    }
    if (kind === "audio" || kind === "document") {
      const ext = name.split(".").pop()!.toLowerCase();
      const key = `${id}.${ext}`;
      await moveIntoPlace(upload.tmp, key);
      await prisma.asset.create({ data: { key, name, mime: kind === "audio" ? `audio/${ext}` : `application/${ext}`, bytes: upload.bytes, uploaderId: user.id } });
      return Response.json({ src: `/assets/${key}`, name, size: upload.bytes, type: ext });
    }
    if (kind === "captions") {
      const text = await readFile(upload.tmp, "utf8");
      if (!text.replace(/^﻿/, "").startsWith("WEBVTT")) return Response.json({ error: "Caption files must be WebVTT (.vtt)." }, { status: 422 });
    }
    const ext = kind === "captions" ? "vtt" : mime === "video/webm" ? "webm" : "mp4";
    const key = `${id}.${ext}`;
    await moveIntoPlace(upload.tmp, key);
    await prisma.asset.create({ data: { key, name, mime: kind === "captions" ? "text/vtt" : mime, bytes: upload.bytes, uploaderId: user.id } });
    return Response.json({ src: `/assets/${key}` });
  } finally {
    await rm(upload.tmp, { force: true });
  }
}
