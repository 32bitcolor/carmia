import "server-only";
import { Readable } from "node:stream";
import { receive } from "./assets";
import { MAX_FILE_BYTES, openReviewFile, versionFile, type Upload } from "./file-reviews";

/** Stream a version of a file review (byte ranges for video seeking). Never cached publicly, never rendered as a page. */
export async function serveVersion(req: Request, fileReviewId: string, number: number) {
  const v = await versionFile(fileReviewId, number);
  const a = v && (await openReviewFile(v.key, req.headers.get("range")));
  if (!v || !a) return new Response("Not found", { status: 404 });
  const pdf = a.type === "application/pdf";
  const base: Record<string, string> = {
    "content-type": a.type,
    "cache-control": "private, max-age=3600",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
    "content-security-policy": "sandbox",
    // PDFs are drawn by pdf.js from the bytes; opened directly they download rather than render on our origin.
    "content-disposition": `${pdf ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(v.name)}`,
  };
  if ("invalid" in a) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${a.size}` } });
  const body = Readable.toWeb(a.stream) as ReadableStream;
  if (a.start !== undefined) return new Response(body, { status: 206, headers: { ...base, "content-range": `bytes ${a.start}-${a.end}/${a.size}`, "content-length": String(a.end! - a.start + 1) } });
  return new Response(body, { headers: { ...base, "content-length": String(a.size) } });
}

/** Receive a raw-body upload (streamed to disk). Returns the upload, or an error response. */
export async function receiveUpload(req: Request): Promise<Upload | Response> {
  const name = (new URL(req.url).searchParams.get("name") ?? "upload").slice(0, 200);
  const big = `That file is too large (max ${Math.round(MAX_FILE_BYTES / 1048576)} MB).`;
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES || !req.body) return Response.json({ error: big }, { status: 413 });
  try {
    const { tmp, bytes } = await receive(req.body, MAX_FILE_BYTES);
    return { tmp, bytes, name };
  } catch (e) {
    const tooBig = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: tooBig ? big : "Upload interrupted." }, { status: tooBig ? 413 : 400 });
  }
}

export const fail = (e: unknown, status = 400, fallback = "Something went wrong.") => Response.json({ error: e instanceof Error ? e.message : fallback }, { status });
