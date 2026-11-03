import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PLAYER_DIR } from "@/lib/export";

const TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2", woff: "font/woff" };

/** The export player's files for live packages. Names are content hashes, so they're cached forever; fonts need CORS. */
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const ext = file.split(".").pop() ?? "";
  if (!/^[\w.-]+$/.test(file) || file.startsWith(".") || !TYPES[ext]) return new Response("Not found", { status: 404 });
  const data = await readFile(join(/* turbopackIgnore: true */ PLAYER_DIR, "assets", file)).catch(() => null);
  if (!data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { "content-type": TYPES[ext]!, "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin", "x-content-type-options": "nosniff" },
  });
}
