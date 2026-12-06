import { Readable } from "node:stream";
import { readFile } from "node:fs/promises";
import { openFile, resolveFile, typeOf } from "@/lib/storyline";
import { injectBridge, isHtml } from "@/lib/storyline-bridge";

/**
 * Serve an unpacked Storyline publish. Public by URL (the id is 96 random bits, like an asset key).
 * It is somebody else's JavaScript, so everything is served sandboxed: the CSP `sandbox` gives pages an
 * opaque origin even when opened directly, so they can never reach the studio's cookies or APIs.
 * CORS is open because a sandboxed frame is cross-origin to its own files. Byte ranges for video.
 */
const SANDBOX = "sandbox allow-scripts allow-forms allow-popups allow-downloads allow-presentation";

export async function GET(req: Request, { params }: { params: Promise<{ id: string; path: string[] }> }) {
  const { id, path } = await params;
  let found;
  try {
    found = await resolveFile(id, path);
  } catch {
    found = null;
  }
  if (!found) return new Response("Not found", { status: 404 });
  const type = typeOf(path[path.length - 1]!);
  const base: Record<string, string> = {
    "content-type": type,
    "cache-control": "public, max-age=3600",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
    "access-control-allow-origin": "*",
    "content-security-policy": SANDBOX,
    "cross-origin-resource-policy": "cross-origin",
    // SVG and HTML are documents: never let them take over the studio origin.
    "referrer-policy": "no-referrer",
  };
  // Pages get the Storyline bridge (its SCORM calls reach the player as messages). No byte ranges for these.
  if (isHtml(path[path.length - 1]!)) {
    const body = new TextEncoder().encode(injectBridge(await readFile(found.file, "utf8")));
    return new Response(body, { headers: { ...base, "cache-control": "public, max-age=300", "content-length": String(body.length) } });
  }
  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : found.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : found.size - 1;
    if (!range[1] && Number(range[2]) > found.size) start = 0;
    end = Math.min(end, found.size - 1);
    if (start > end || start >= found.size || start < 0) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${found.size}` } });
    return new Response(Readable.toWeb(openFile(found.file, start, end)) as ReadableStream, { status: 206, headers: { ...base, "content-range": `bytes ${start}-${end}/${found.size}`, "content-length": String(end - start + 1) } });
  }
  return new Response(Readable.toWeb(openFile(found.file)) as ReadableStream, { headers: { ...base, "content-length": String(found.size) } });
}
