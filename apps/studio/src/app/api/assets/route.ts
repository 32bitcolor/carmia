import { randomBytes } from "node:crypto";
import { currentUser } from "@/lib/auth";
import { MAX_UPLOAD_BYTES, isAcceptedImage, processImage, saveAsset } from "@/lib/assets";
import { prisma } from "@/lib/db";

/** Upload an image. Returns a Media-shaped object ready to drop into a block. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't upload." }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ error: "No file." }, { status: 400 });
  if (!isAcceptedImage(file.type)) return Response.json({ error: "Use a JPEG, PNG, WebP, GIF or AVIF image." }, { status: 415 });
  if (file.size > MAX_UPLOAD_BYTES) return Response.json({ error: "Images must be under 20 MB." }, { status: 413 });
  let processed;
  try {
    processed = await processImage(Buffer.from(await file.arrayBuffer()));
  } catch {
    return Response.json({ error: "That file couldn't be read as an image." }, { status: 422 });
  }
  const key = `${randomBytes(12).toString("hex")}.webp`;
  await saveAsset(key, processed.data);
  await prisma.asset.create({
    data: { key, name: file.name.slice(0, 200), mime: "image/webp", width: processed.width, height: processed.height, bytes: processed.data.length, uploaderId: user.id },
  });
  return Response.json({ src: `/assets/${key}`, width: processed.width, height: processed.height, alt: "" });
}
