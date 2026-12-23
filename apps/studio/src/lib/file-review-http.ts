import "server-only";
import { Readable } from "node:stream";
import { receive } from "./assets";
import { takeUpload } from "./chunked-upload";
import { DIRECT_MAX_BYTES, FILE_KINDS, fileKindOf, openReviewFile, versionFile, type Upload } from "./file-reviews";
import { errorText } from "./error-text";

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

/** Names and sizes a file review accepts (checked before a chunked upload starts, so nobody uploads a gigabyte to be refused). */
export function checkReviewUpload(name: string, size: number) {
  const kind = fileKindOf(name);
  if (!kind) throw new Error("Upload an MP4 or WebM video, a PDF, or a PNG, JPEG, WebP or GIF image.");
  const max = FILE_KINDS[kind].max;
  const label = max >= 1 << 30 ? `${Math.round(max / (1 << 30))} GB` : `${Math.round(max / 1048576)} MB`;
  if (size > max) throw new Error(`That file is too large (max ${label} for a ${FILE_KINDS[kind].label}).`);
}

/**
 * The uploaded file: either the raw request body (streamed to disk, up to one request's worth), or, with ?upload=<id>,
 * a finished chunked upload of this user's. Returns the upload, or an error response.
 */
export async function receiveUpload(req: Request, userId: string): Promise<Upload | Response> {
  const q = new URL(req.url).searchParams;
  const chunked = q.get("upload");
  if (chunked) {
    try {
      return await takeUpload(userId, chunked);
    } catch (e) {
      return fail(e, 400);
    }
  }
  const name = (q.get("name") ?? "upload").slice(0, 200);
  const big = `That file is too large to send in one go (max ${Math.round(DIRECT_MAX_BYTES / 1048576)} MB): upload it in parts.`;
  if (Number(req.headers.get("content-length") ?? 0) > DIRECT_MAX_BYTES || !req.body) return Response.json({ error: big }, { status: 413 });
  try {
    const { tmp, bytes } = await receive(req.body, DIRECT_MAX_BYTES);
    return { tmp, bytes, name };
  } catch (e) {
    const tooBig = e instanceof Error && e.message === "TOO_LARGE";
    return Response.json({ error: tooBig ? big : "Upload interrupted." }, { status: tooBig ? 413 : 400 });
  }
}

export const fail = (e: unknown, status = 400, fallback = "Something went wrong.") => Response.json({ error: errorText(e, fallback) }, { status });
