import { AccessError, requireCourse } from "@/lib/access";
import { currentUser } from "@/lib/auth";
import { synthesize, ttsConfig } from "@/lib/tts";
import { errorText } from "@/lib/error-text";

/** GET: whether AI voices are available (and which). POST { text, voice }: generate narration audio. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  try {
    await requireCourse(user, id, "edit");
  } catch (e) {
    if (e instanceof AccessError) return new Response("Not found", { status: 404 });
    throw e;
  }
  return Response.json(ttsConfig());
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  try {
    await requireCourse(user, id, "edit");
  } catch (e) {
    if (e instanceof AccessError) return new Response("Not found", { status: 404 });
    throw e;
  }
  const body = (await req.json().catch(() => null)) as { text?: unknown; voice?: unknown } | null;
  if (typeof body?.text !== "string") return Response.json({ error: "Send the text to read." }, { status: 400 });
  try {
    return Response.json(await synthesize(user.id, body.text, typeof body.voice === "string" ? body.voice : ""));
  } catch (e) {
    return Response.json({ error: errorText(e, "Couldn't create the narration.") }, { status: 422 });
  }
}
