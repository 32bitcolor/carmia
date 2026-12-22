import { currentUser } from "@/lib/auth";
import { ImageEditError, saveImageEdit } from "@/lib/image-edit";
import { readBody } from "@/lib/web-captures";

/** Save an image edit: { markup, mode: "replace" | "copy", name? } → 201 { key, src, name, width, height, courses, skipped }. */
export async function POST(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in again." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't edit images." }, { status: 403 });
  const { key } = await ctx.params;
  try {
    const body = JSON.parse(await readBody(req, 4 * 1024 * 1024)) as { markup?: unknown; mode?: unknown; name?: unknown };
    const r = await saveImageEdit(user, key, body.markup, { mode: body.mode === "replace" ? "replace" : "copy", name: typeof body.name === "string" ? body.name.slice(0, 180) : undefined });
    return Response.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ImageEditError) return Response.json({ error: e.message }, { status: e.status });
    console.error("[image-edit]", e);
    return Response.json({ error: "That didn't save. Try again in a minute." }, { status: 500 });
  }
}
