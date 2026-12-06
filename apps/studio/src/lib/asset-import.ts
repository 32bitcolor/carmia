import "server-only";
import { randomBytes } from "node:crypto";
import { processImage, saveAsset } from "./assets";
import { prisma } from "./db";

/** Only https URLs on public hostnames (no IP literals, localhost or bare hosts). */
export function safeRemote(u: string): URL {
  const url = new URL(u);
  if (url.protocol !== "https:" || /^(localhost|\d+\.\d+\.\d+\.\d+|\[.*\])$/i.test(url.hostname) || !url.hostname.includes(".")) throw new Error("Only public https image URLs are allowed.");
  return url;
}

/** Download a public image, normalise it like an upload, and record it as an asset. */
export async function importUrlImage(src: string, uploaderId: string) {
  const res = await fetch(safeRemote(src), { headers: { "user-agent": "CourseForge/0.2" }, signal: AbortSignal.timeout(20_000), redirect: "follow" });
  if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) throw new Error("That URL didn't return an image.");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > 20 * 1024 * 1024) throw new Error("That image is larger than 20 MB.");
  const img = await processImage(buf);
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, img.data);
  await prisma.asset.create({ data: { key, name: new URL(src).pathname.split("/").pop()?.slice(0, 200) || "image", mime: "image/webp", width: img.width, height: img.height, bytes: img.data.length, uploaderId } });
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
