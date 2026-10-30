import { currentUser } from "@/lib/auth";
import { getKit, kitStart } from "@/lib/brand-kits";

/** A kit and the course theme it produces (the editor applies it to the live document). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const row = await getKit((await params).id);
  if (!row) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ id: row.id, name: row.name, version: row.version, kit: row.kit, ...kitStart(row) });
}
