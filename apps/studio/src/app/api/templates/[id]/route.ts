import { currentUser } from "@/lib/auth";
import { deleteTemplate, templateBlocks } from "@/lib/block-templates";

/** The template's blocks with fresh ids, ready to insert. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const blocks = await templateBlocks((await params).id);
  return blocks ? Response.json({ blocks }) : Response.json({ error: "Not found" }, { status: 404 });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  try {
    await deleteTemplate(user, (await params).id);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Couldn't delete." }, { status: 400 });
  }
}
