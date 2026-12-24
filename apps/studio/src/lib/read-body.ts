/**
 * The text of a request anyone can send, or null once it's past `max` bytes: it stops reading there, so a huge body
 * never fills the server's memory. (Next's own limit is far higher, and some routes have none.)
 */
export async function readText(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > max) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** readText as JSON; null when it's too long or isn't JSON. */
export async function readJson(req: Request, max: number): Promise<unknown> {
  try {
    return JSON.parse((await readText(req, max)) ?? "null");
  } catch {
    return null;
  }
}
