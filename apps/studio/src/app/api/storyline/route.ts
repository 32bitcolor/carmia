import { randomBytes } from "node:crypto";
import { rm } from "node:fs/promises";
import { audit } from "@/lib/audit";
import { currentUser } from "@/lib/auth";
import { receive } from "@/lib/assets";
import { prisma } from "@/lib/db";
import { installStoryline, MAX_ZIP, removePackage, StorylineError } from "@/lib/storyline";

/**
 * Upload a Storyline web publish (.zip) as the raw request body:
 *   POST /api/storyline?name=<filename.zip>   (streamed to disk; not behind proxy.ts, so auth is checked here)
 * The zip is unpacked and served from /storyline/<id>/. Returns { src, name, size } for the block's `package` field.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't upload." }, { status: 403 });
  const name = (new URL(req.url).searchParams.get("name") ?? "storyline.zip").replace(/[\r\n]/g, " ").slice(0, 200);
  if (!/\.zip$/i.test(name)) return Response.json({ error: "Upload the Storyline output as a .zip file." }, { status: 415 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_ZIP || !req.body) return Response.json({ error: `That file is too large (max ${Math.round(MAX_ZIP / 1048576)} MB).` }, { status: 413 });

  let upload;
  try {
    upload = await receive(req.body, MAX_ZIP);
  } catch (e) {
    const big = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: big ? `That file is too large (max ${Math.round(MAX_ZIP / 1048576)} MB).` : "Upload interrupted." }, { status: big ? 413 : 400 });
  }
  const id = randomBytes(12).toString("hex");
  try {
    const r = await installStoryline(upload.tmp, id);
    await prisma.asset.create({ data: { key: `storyline-${id}`, name, mime: "application/x-storyline", bytes: r.bytes, uploaderId: user.id } });
    await audit(user, "storyline.uploaded", { type: "storyline", id, label: name }, { files: r.files, bytes: r.bytes });
    return Response.json({ src: `/storyline/${id}/${r.entry.split("/").map(encodeURIComponent).join("/")}`, name, size: upload.bytes, files: r.files });
  } catch (e) {
    await removePackage(id);
    if (e instanceof StorylineError) return Response.json({ error: e.message }, { status: 422 });
    console.error("storyline upload failed", e);
    return Response.json({ error: "That zip couldn't be unpacked." }, { status: 500 });
  } finally {
    await rm(upload.tmp, { force: true });
  }
}
