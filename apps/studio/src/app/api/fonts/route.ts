import { readFile, rm } from "node:fs/promises";
import { currentUser } from "@/lib/auth";
import { receive } from "@/lib/assets";
import { canManageBrands } from "@/lib/brand-kits";
import { FontError } from "@/lib/font-file";
import { addFonts, FONT_LIMITS, listFamilies } from "@/lib/font-library";

/** The organization's font library (for font pickers). */
export async function GET() {
  if (!(await currentUser())) return Response.json({ error: "Sign in first." }, { status: 401 });
  return Response.json({ families: await listFamilies() });
}

/**
 * Add fonts to the library: the raw request body is one font file (TTF, OTF, WOFF, WOFF2) or a zip of
 * them. POST /api/fonts?name=<filename>&license=1. Streamed to disk with a size cap (not behind
 * proxy.ts, which would buffer it), so auth is checked here. The uploader must confirm the license.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!(await canManageBrands(user))) return Response.json({ error: "Only owners can add fonts here." }, { status: 403 });
  const url = new URL(req.url);
  if (url.searchParams.get("license") !== "1") return Response.json({ error: "Confirm that your license allows embedding these fonts in courses." }, { status: 400 });
  const name = (url.searchParams.get("name") ?? "font").replace(/[^\w .()[\]-]/g, "_").slice(0, 200);
  const max = /\.zip$/i.test(name) ? FONT_LIMITS.zip : FONT_LIMITS.file;
  if (Number(req.headers.get("content-length") ?? 0) > max || !req.body) return Response.json({ error: `That file is too large (max ${max / 1048576} MB).` }, { status: 413 });
  let upload;
  try {
    upload = await receive(req.body, max);
  } catch (e) {
    const big = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: big ? `That file is too large (max ${max / 1048576} MB).` : "Upload interrupted." }, { status: big ? 413 : 400 });
  }
  try {
    const data = new Uint8Array(await readFile(upload.tmp));
    const result = await addFonts(user, { name, data });
    if (!result.added) return Response.json({ error: result.skipped[0] ? `${result.skipped[0].name}: ${result.skipped[0].reason}` : "No fonts were added.", ...result }, { status: 422 });
    return Response.json(result);
  } catch (e) {
    return Response.json({ error: e instanceof FontError ? e.message : "The fonts couldn't be added." }, { status: e instanceof FontError ? 422 : 500 });
  } finally {
    await rm(upload.tmp, { force: true });
  }
}
