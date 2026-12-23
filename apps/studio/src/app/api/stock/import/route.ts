import { currentUser } from "@/lib/auth";
import { importStock } from "@/lib/stock";
import { errorText } from "@/lib/error-text";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't add images." }, { status: 403 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  try {
    return Response.json(await importStock(String(id ?? ""), user.id));
  } catch (e) {
    return Response.json({ error: errorText(e, "Import failed.") }, { status: 502 });
  }
}
