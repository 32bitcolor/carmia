/** Client helper: upload an image file, returning a Media-shaped object. */
export async function uploadImage(file: File): Promise<{ src: string; width: number; height: number; alt: string }> {
  const body = new FormData();
  body.set("file", file);
  const r = await fetch("/api/assets", { method: "POST", body });
  const json = await r.json().catch(() => ({ error: "Upload failed." }));
  if (!r.ok) throw new Error(json.error ?? "Upload failed.");
  return json;
}
