import { Readable } from "node:stream";
import { contentType, openAsset } from "@/lib/assets";

/**
 * Serve an uploaded asset. Keys are 96-bit random names, so assets are
 * public-by-URL (like a CDN) and immutable. CORS is open because live
 * packages load fonts from inside an LMS on another origin. Supports byte ranges for video seeking.
 */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const key = (await params).key;
  const a = await openAsset(key, req.headers.get("range"));
  if (!a) return new Response("Not found", { status: 404 });
  // Documents always download (never render inline from our origin).
  const doc = /\.(pdf|docx|xlsx|pptx|doc|xls|ppt|odt|ods|odp|csv|txt|md|zip|rtf|key|pages|numbers)$/.test(key);
  const base = { "content-type": contentType(key), "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff", "accept-ranges": "bytes", "access-control-allow-origin": "*", ...(doc && { "content-disposition": "attachment", "content-security-policy": "sandbox" }) };
  if ("invalid" in a) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${a.size}` } });
  const body = Readable.toWeb(a.stream) as ReadableStream;
  if ("start" in a && a.start !== undefined) {
    return new Response(body, { status: 206, headers: { ...base, "content-range": `bytes ${a.start}-${a.end}/${a.size}`, "content-length": String(a.end! - a.start + 1) } });
  }
  return new Response(body, { headers: { ...base, "content-length": String(a.size) } });
}
