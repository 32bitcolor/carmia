import { currentUser } from "@/lib/auth";
import { listTemplates, saveTemplate } from "@/lib/block-templates";
import { errorText } from "@/lib/error-text";

export async function GET() {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json({ templates: await listTemplates() });
}

/** Save blocks as a template: { name, description?, blocks }. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { name?: string; description?: string; blocks?: unknown[] };
  try {
    return Response.json(await saveTemplate(user, { name: body.name ?? "", description: body.description, blocks: body.blocks ?? [] }));
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't save the template.") }, { status: 400 });
  }
}
