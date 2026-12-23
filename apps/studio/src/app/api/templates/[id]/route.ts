import { currentUser } from "@/lib/auth";
import { deleteTemplate, templateWithBlocks } from "@/lib/block-templates";
import { errorText } from "@/lib/error-text";

/** The template's name and blocks with fresh ids, ready to insert. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const t = await templateWithBlocks((await params).id);
  return t ? Response.json(t) : Response.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    await deleteTemplate(user, (await params).id);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't delete.") }, { status: 400 });
  }
}
