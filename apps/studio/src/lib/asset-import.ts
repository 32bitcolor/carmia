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
