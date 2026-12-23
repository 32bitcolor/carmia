import { currentUser } from "@/lib/auth";
import { importBrand, unzipPackage, type ImportSource } from "@/lib/brand-import";
import { errorText } from "@/lib/error-text";

export const maxDuration = 120;

/**
 * Import a brand kit. Not behind proxy.ts (zips can be large), so auth is checked here.
 *   JSON  { url } | { text, filename? } | { files: { path: text } }, plus optional name
 *   Raw body (?name=<file>): a .zip package, or a single .json / .css / .md / .js file
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (user.role === "VIEWER") return Response.json({ error: "Viewers can't import brand kits." }, { status: 403 });
  const type = req.headers.get("content-type") ?? "";
  let source: ImportSource;
  let name: string | undefined;
  try {
    if (type.includes("application/json")) {
      const body = (await req.json()) as { url?: string; text?: string; filename?: string; files?: Record<string, string>; name?: string };
      name = body.name?.trim() || undefined;
      if (body.url) source = { url: body.url };
      else if (body.files) source = { files: body.files };
      else if (body.text) source = { text: body.text, filename: body.filename };
      else return Response.json({ error: "Give a website, a file or some text to import." }, { status: 400 });
    } else {
      const filename = (new URL(req.url).searchParams.get("name") ?? "upload").slice(0, 200);
      if (Number(req.headers.get("content-length") ?? 0) > 50 * 1024 * 1024) return Response.json({ error: "That file is too large (max 50 MB)." }, { status: 413 });
      const buf = new Uint8Array(await req.arrayBuffer());
      if (buf.length > 50 * 1024 * 1024) return Response.json({ error: "That file is too large (max 50 MB)." }, { status: 413 });
      const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
      source = isZip ? { files: unzipPackage(buf), name: filename } : { text: new TextDecoder().decode(buf), filename };
    }
    const r = await importBrand(source, user, { name });
    return Response.json({ id: r.row.id, name: r.row.name, notes: r.notes, pass: r.report.pass });
  } catch (e) {
    return Response.json({ error: errorText(e, "Import failed.") }, { status: 422 });
  }
}
