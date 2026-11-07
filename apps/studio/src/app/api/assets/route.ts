import { randomBytes } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { faceFromFilename } from "@courseforge/brand";
import { fontFormat, KINDS, kindOf, moveIntoPlace, processImage, receive, saveAsset } from "@/lib/assets";
import { prisma } from "@/lib/db";

/**
 * Upload a file as the raw request body (streamed to disk, never held in memory):
 *   POST /api/assets?name=<filename>[&folder=<image folder id>]   Content-Type: <mime>
 * Images (incl. SVG, rasterised) are normalised to WebP; videos, WebVTT captions and fonts are stored as-is.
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
  if (Number(req.headers.get("content-length") ?? 0) > limit || !req.body) return Response.json({ error: `That file is too large (max ${Math.round(limit / 1048576)} MB).` }, { status: 413 });

  let upload;
  try {
    upload = await receive(req.body, limit);
  } catch (e) {
    const big = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: big ? `That file is too large (max ${Math.round(limit / 1048576)} MB).` : "Upload interrupted." }, { status: big ? 413 : 400 });
  }

  const id = randomBytes(12).toString("hex");
  try {
    if (kind === "image") {
      const img = await processImage(upload.tmp).catch(() => null);
      if (!img) return Response.json({ error: "That file couldn't be read as an image." }, { status: 422 });
      const key = `${id}.webp`;
      await saveAsset(key, img.data);
      // From the image library: straight into the folder being viewed.
      const folder = new URL(req.url).searchParams.get("folder");
      const folderId = folder ? ((await prisma.imageFolder.findUnique({ where: { id: folder }, select: { id: true } }))?.id ?? null) : null;
      await prisma.asset.create({ data: { key, name, mime: "image/webp", width: img.width, height: img.height, bytes: img.data.length, uploaderId: user.id, folderId } });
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
