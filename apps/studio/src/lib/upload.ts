/** Client helpers: upload a file as the raw request body (streamed server-side). */
export async function uploadFile(file: File): Promise<{ src: string; width?: number; height?: number; alt?: string }> {
  // Video and audio over one request's worth go up in resumable chunks.
  const m = file.size > DIRECT_MAX ? mediaKind(file) : null;
  if (m && m.kind !== "image") return uploadMedia(file, () => {});
  const r = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" } });
  const json = await r.json().catch(() => ({ error: r.status === 413 ? "That file is too large." : "Upload failed." }));
  if (!r.ok) throw new Error(json.error ?? "Upload failed.");
  return json;
}

/** Image uploads: optimize (WebP, resized, metadata stripped) or keep the original file. Remembered per browser. */
const KEEP = "cf:keepOriginalImages";
export const keepOriginalImages = () => typeof localStorage !== "undefined" && localStorage.getItem(KEEP) === "1";
export const setKeepOriginalImages = (on: boolean) => {
  try {
    if (on) localStorage.setItem(KEEP, "1");
    else localStorage.removeItem(KEEP);
  } catch {
    /* storage unavailable */
  }
};

export async function uploadImage(file: File, keepOriginal = keepOriginalImages()): Promise<{ src: string; width: number; height: number; alt: string }> {
  const r = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}${keepOriginal ? "&keep=1" : ""}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" } });
  const json = await r.json().catch(() => ({ error: r.status === 413 ? "That file is too large." : "Upload failed." }));
  if (!r.ok) throw new Error(json.error ?? "Upload failed.");
  return json;
}

/** A Storyline web publish (.zip): unpacked on the server and served from /storyline/<id>/. */
export async function uploadStoryline(file: File): Promise<{ src: string; name: string; size: number; files: number }> {
  const r = await fetch(`/api/storyline?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file, headers: { "content-type": "application/zip" } });
  const json = await r.json().catch(() => ({ error: r.status === 413 ? "That file is too large." : "Upload failed." }));
  if (!r.ok) throw new Error(json.error ?? "Upload failed.");
  return json;
}

/* ------------------------------------------------------------ uploads with progress */

/** One request's worth (Cloudflare caps bodies at 100 MB): bigger files go in chunks. */
const DIRECT_MAX = 95 * 1024 * 1024;
type Sent = Record<string, unknown> & { error?: string; received?: number };

/** Send a body with XHR, reporting progress (fetch can't report upload progress). Rejects with the JSON error; a 409 resolves. */
function sendWithProgress(method: string, url: string, body: Blob | null, onProgress: (p: number) => void, type = "application/octet-stream", signal?: AbortSignal): Promise<Sent> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(canceled());
    const x = new XMLHttpRequest();
    x.open(method, url);
    signal?.addEventListener("abort", () => x.abort(), { once: true });
    x.onabort = () => reject(canceled());
    if (body) x.setRequestHeader("content-type", type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => {
      const d = (() => {
        try {
          return JSON.parse(x.responseText) as Sent;
        } catch {
          return {} as Sent;
        }
      })();
      if ((x.status >= 200 && x.status < 300) || x.status === 409) resolve(d);
      else reject(Object.assign(new Error(d.error ?? (x.status === 413 ? "That file is too large." : "The upload failed.")), { status: x.status }));
    };
    x.onerror = () => reject(Object.assign(new Error("The upload was interrupted. Check your connection and try again."), { status: 0 }));
    x.send(body);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** The error an aborted upload rejects with (status -1, never retried). */
const canceled = () => Object.assign(new Error("The upload was canceled."), { status: -1, canceled: true });

/**
 * Upload a file to `url` (which takes ?name=…). Up to 95 MB it's the raw body; bigger files go in chunks to
 * `chunks` (start → PUT each chunk), resuming after a dropped connection from what the server has, then `url`
 * takes them with ?upload=<id>. `type` is sent as the final request's content type.
 */
export async function uploadInParts(url: string, chunks: string, file: File, onProgress: (p: number) => void, type = file.type || "application/octet-stream", signal?: AbortSignal): Promise<Sent> {
  if (file.size <= DIRECT_MAX) return sendWithProgress("POST", url, file, onProgress, type, signal);
  const r = await fetch(chunks, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
  const start = (await r.json().catch(() => ({}))) as { id?: string; chunkBytes?: number; error?: string };
  if (!r.ok || !start.id || !start.chunkBytes) throw new Error(start.error ?? "The upload couldn't start.");
  const { id, chunkBytes } = start;
  let offset = 0;
  let tries = 0;
  while (offset < file.size) {
    const end = Math.min(offset + chunkBytes, file.size);
    const at = offset;
    try {
      const d = await sendWithProgress("PUT", `${chunks}/${id}?offset=${at}`, file.slice(at, end), (p) => onProgress((at + p * (end - at)) / file.size), undefined, signal);
      if (typeof d.received !== "number") throw new Error(d.error ?? "The upload failed.");
      offset = d.received;
      tries = 0;
    } catch (e) {
      // A dropped connection: wait and send the same chunk again (the server answers with where it really is).
      if ((e as { status?: number }).status !== 0 || ++tries > 5) {
        void fetch(`${chunks}/${id}`, { method: "DELETE" });
        throw e;
      }
      await sleep(1000 * tries);
    }
  }
  onProgress(1);
  // The final request has no body, but it says what the file is (the route decides the kind from it).
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    if (signal?.aborted) return reject(canceled());
    x.open("POST", `${url}${url.includes("?") ? "&" : "?"}upload=${id}`);
    x.setRequestHeader("content-type", type);
    x.onload = () => {
      let d: Sent = {};
      try {
        d = JSON.parse(x.responseText) as Sent;
      } catch {
        /* not JSON */
      }
      if (x.status >= 200 && x.status < 300) resolve(d);
      else reject(new Error(d.error ?? "The upload failed."));
    };
    x.onerror = () => reject(new Error("The upload was interrupted. Check your connection and try again."));
    x.send();
  });
}

/** What a dropped file becomes in a lesson. */
export type MediaKind = "image" | "video" | "audio";
const VIDEO_EXT: Record<string, string> = { mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm" };
const AUDIO_EXT: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", ogg: "audio/ogg", oga: "audio/ogg", wav: "audio/wav", weba: "audio/webm" };
const IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "gif", "avif", "svg"];

/** The kind of block a file makes, and the content type to send it as (browsers leave some empty), or null. */
export function mediaKind(file: File): { kind: MediaKind; type: string } | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (file.type.startsWith("image/") || IMAGE_EXT.includes(ext)) return { kind: "image", type: file.type || (ext === "svg" ? "image/svg+xml" : `image/${ext === "jpg" ? "jpeg" : ext}`) };
  if (VIDEO_EXT[ext] || file.type === "video/mp4" || file.type === "video/webm") return { kind: "video", type: file.type === "video/webm" || ext === "webm" ? "video/webm" : "video/mp4" };
  if (AUDIO_EXT[ext] || file.type.startsWith("audio/")) return { kind: "audio", type: file.type || AUDIO_EXT[ext]! };
  return null;
}

/** Upload a dropped image, video or audio file with progress (big video and audio in chunks). */
export async function uploadMedia(file: File, onProgress: (p: number) => void, signal?: AbortSignal): Promise<{ src: string; width?: number; height?: number }> {
  const m = mediaKind(file);
  if (!m) throw new Error("Drop an image, a video (MP4, WebM) or audio (MP3, M4A, OGG, WAV).");
  const q = `/api/assets?name=${encodeURIComponent(file.name)}${m.kind === "image" && keepOriginalImages() ? "&keep=1" : ""}`;
  if (m.kind === "image" && file.size > 20 * 1024 * 1024) throw new Error(`${file.name} is too large (images up to 20 MB).`);
  const d = await uploadInParts(q, "/api/assets/uploads", file, onProgress, m.type, signal);
  if (typeof d.src !== "string") throw new Error(d.error ?? "The upload failed.");
  return d as { src: string; width?: number; height?: number };
}

/* ------------------------------------------------------------ a block's own file */

/** Documents an attachment takes (a ZIP too). */
const DOCUMENTS = ["pdf", "docx", "xlsx", "pptx", "doc", "xls", "ppt", "odt", "ods", "odp", "csv", "txt", "md", "zip", "rtf"];
const MB = 1024 * 1024;

/** Blocks that hold one file: what they take, for the file picker and in words. */
export const FILE_BLOCKS = {
  image: { accept: "image/*", says: "an image" },
  video: { accept: "video/mp4,video/webm", says: "an MP4 or WebM video" },
  audio: { accept: ".mp3,.m4a,.aac,.ogg,.oga,.wav,.weba,audio/*", says: "an MP3, M4A, OGG or WAV file" },
  "interactive-video": { accept: "video/mp4,video/webm", says: "an MP4 or WebM video" },
  attachment: { accept: DOCUMENTS.map((x) => `.${x}`).join(","), says: "a PDF, Word, Excel, PowerPoint, CSV, text or ZIP file" },
  storyline: { accept: ".zip,application/zip", says: "a Storyline web publish as a .zip" },
} as const;
export type FileBlock = keyof typeof FILE_BLOCKS;
export const isFileBlock = (type: string): type is FileBlock => type in FILE_BLOCKS;

/** Why `file` can't go in a block of this type, or null. */
export function wrongFile(type: FileBlock, file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const kind = mediaKind(file)?.kind;
  const ok = type === "attachment" ? DOCUMENTS.includes(ext) : type === "storyline" ? ext === "zip" : kind === (type === "interactive-video" ? "video" : type);
  if (!ok) return `This block takes ${FILE_BLOCKS[type].says}.`;
  if (file.size === 0) return "That file is empty.";
  const most = type === "attachment" ? 60 : type === "storyline" ? 95 : type === "audio" ? 300 : type === "image" ? 20 : 1024;
  return file.size > most * MB ? `That file is too large: up to ${most === 1024 ? "1 GB" : `${most} MB`}.` : null;
}

/** Upload the file of a block of this type, with progress. */
export async function uploadForBlock(type: FileBlock, file: File, onProgress: (p: number) => void, signal?: AbortSignal): Promise<{ src: string; name: string; size: number; type?: string; width?: number; height?: number }> {
  const wrong = wrongFile(type, file);
  if (wrong) throw new Error(wrong);
  const name = encodeURIComponent(file.name);
  const d =
    type === "storyline"
      ? await sendWithProgress("POST", `/api/storyline?name=${name}`, file, onProgress, "application/zip", signal)
      : type === "attachment"
        ? await sendWithProgress("POST", `/api/assets?name=${name}`, file, onProgress, file.type || "application/octet-stream", signal)
        : ((await uploadMedia(file, onProgress, signal)) as Sent);
  if (typeof d.src !== "string") throw new Error(d.error ?? "The upload failed.");
  return { name: file.name, size: file.size, ...d } as { src: string; name: string; size: number };
}
