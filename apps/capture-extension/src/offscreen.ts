/** Offscreen document: fetches a file from a page context when the service worker's fetch fails. */
chrome.runtime.onMessage.addListener((m: { target?: string; type?: string; url?: string }, _s, reply) => {
  if (m.target !== "carmia-offscreen" || m.type !== "fetch" || !m.url) return false;
  (async () => {
    const r = await fetch(m.url!, { credentials: "include" });
    if (!r.ok) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.byteLength > 20 * 1024 * 1024) return null;
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { b64: btoa(s), mime: (r.headers.get("content-type") ?? "application/octet-stream").split(";")[0]!.trim() };
  })().then(reply, () => reply(null));
  return true;
});
