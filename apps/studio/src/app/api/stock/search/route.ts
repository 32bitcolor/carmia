import { currentUser } from "@/lib/auth";
import { searchStock } from "@/lib/stock";
import { errorText } from "@/lib/error-text";

export async function GET(req: Request) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 100);
  if (!q) return Response.json({ results: [], hasMore: false });
  try {
    const source = (["openverse", "commons"] as const).find((x) => x === searchParams.get("source")) ?? "auto";
    return Response.json(await searchStock(q, Math.max(1, Math.min(50, Number(searchParams.get("page")) || 1)), source));
  } catch (e) {
    return Response.json({ error: errorText(e, "Search failed.") }, { status: 502 });
  }
}
