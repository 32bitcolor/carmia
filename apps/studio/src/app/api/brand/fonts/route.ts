import { currentUser } from "@/lib/auth";
import { searchGoogleFonts } from "@/lib/fonts";

/** Font picker search: bundled families first, then Google Fonts. */
export async function GET(req: Request) {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  const { BUNDLED_FONTS } = await import("@courseforge/design");
  const bundled = BUNDLED_FONTS.map((f) => f.replace(/ Variable$/, "")).filter((f) => f.toLowerCase().includes(q.toLowerCase())).map((family) => ({ family, category: family === "Fraunces" ? "Serif" : "Sans Serif", bundled: true }));
  const google = (await searchGoogleFonts(q, 14)).filter((g) => !bundled.some((b) => b.family === g.family));
  return Response.json({ results: [...bundled, ...google].slice(0, 14) });
}
