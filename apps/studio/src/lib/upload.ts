/** Client helpers: upload a file as the raw request body (streamed server-side). */
export async function uploadFile(file: File): Promise<{ src: string; width?: number; height?: number; alt?: string }> {
  const r = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file, headers: { "content-type": file.type || "application/octet-stream" } });
  const json = await r.json().catch(() => ({ error: r.status === 413 ? "That file is too large." : "Upload failed." }));
  if (!r.ok) throw new Error(json.error ?? "Upload failed.");
  return json;
}

/** Image uploads: optimise (WebP, resized, metadata stripped) or keep the original file. Remembered per browser. */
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
