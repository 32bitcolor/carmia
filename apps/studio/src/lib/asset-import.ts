import "server-only";
import { randomBytes } from "node:crypto";
import { originalImage, processImage, saveAsset } from "./assets";
import { prisma } from "./db";

/** Download a public image (vetted like every untrusted URL: public addresses only, redirects re-checked), normalize it like an upload, and record it as an asset. */
export async function importUrlImage(src: string, uploaderId: string, keepOriginal = false) {
  if (!/^https:/i.test(src.trim())) throw new Error("Only public https image URLs are allowed.");
  const { safeFetch } = await import("./net");
  const res = await safeFetch(src, { maxBytes: 20 * 1024 * 1024, timeoutMs: 20_000 }).catch((e: Error) => {
    throw new Error(/too large/.test(e.message) ? "That image is larger than 20 MB." : e.message);
  });
  if (!res.type.startsWith("image/")) throw new Error("That URL didn't return an image.");
  const buf = res.body;
  const img = keepOriginal ? await originalImage(buf) : { ...(await processImage(buf)), ext: "webp", mime: "image/webp" };
  const key = `${randomBytes(12).toString("hex")}.${img.ext}`;
  await saveAsset(key, img.data);
  await prisma.asset.create({ data: { key, name: new URL(src).pathname.split("/").pop()?.slice(0, 200) || "image", mime: img.mime, width: img.width, height: img.height, bytes: img.data.length, uploaderId } });
  return { src: `/assets/${key}`, width: img.width, height: img.height };
}

/**
 * Download a public audio, video, caption or document file (for AI assistants: the same kinds, size limits and
 * checks as an upload). Images go through importUrlImage; fonts through brand kits.
 */
export async function importUrlMedia(src: string, uploaderId: string): Promise<{ src: string; kind: "audio" | "video" | "captions" | "document"; name: string; bytes: number }> {
  const { safeFetch } = await import("./net");
  const { KINDS, kindOf } = await import("./assets");
  const name = decodeURIComponent(new URL(src).pathname.split("/").pop() || "file").slice(0, 200);
  const guess = kindOf("", name);
  const max = guess ? KINDS[guess].max : KINDS.video.max;
  const r = await safeFetch(src, { maxBytes: max, timeoutMs: 120_000 });
  const mime = r.type.split(";")[0]!.trim().toLowerCase();
  const kind = kindOf(mime, name);
  if (!kind || kind === "image" || kind === "font")
    throw new Error(kind === "image" ? "That's an image: use upload_image_from_url." : "Use an audio file (MP3, M4A, OGG, WAV), a video (MP4, WebM), captions (.vtt) or a document (PDF, Office, CSV, ZIP…).");
  if (r.body.length > KINDS[kind].max) throw new Error(`That file is too large (max ${Math.round(KINDS[kind].max / 1048576)} MB).`);
  if (kind === "captions" && !r.body.toString("utf8").replace(/^﻿/, "").startsWith("WEBVTT")) throw new Error("Caption files must be WebVTT (.vtt).");
  const ext =
    kind === "captions" ? "vtt" : kind === "video" ? (mime === "video/webm" || /\.webm$/i.test(name) ? "webm" : "mp4") : (name.split(".").pop()?.toLowerCase() ?? "bin");
  const key = `${randomBytes(12).toString("hex")}.${ext}`;
  await saveAsset(key, r.body);
  const storedMime = kind === "captions" ? "text/vtt" : kind === "video" ? `video/${ext}` : kind === "audio" ? `audio/${ext}` : `application/${ext}`;
  await prisma.asset.create({ data: { key, name, mime: storedMime, bytes: r.body.length, uploaderId } });
  return { src: `/assets/${key}`, kind, name, bytes: r.body.length };
}
