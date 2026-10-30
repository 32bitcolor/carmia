import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff");
}

/**
 * Parse and vet a URL a user (or an agent) gave us: http(s) only, no
 * credentials, and the hostname must resolve only to public addresses, so
 * imports can't be pointed at the server's own network.
 */
export async function publicUrl(input: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    throw new Error("That isn't a valid web address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http(s) addresses are allowed.");
  if (url.username || url.password) throw new Error("Addresses with credentials aren't allowed.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) || !host.includes(".") || /\.(local|internal|lan|home|localhost)$/i.test(host)) throw new Error("Only public web addresses are allowed.");
  const addrs = await lookup(host, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error(`Couldn't find ${host}.`);
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new Error("Only public web addresses are allowed.");
  return url;
}

/** fetch() for untrusted URLs: every redirect hop is re-vetted, and the body is size-capped. */
export async function safeFetch(input: string, opts: { maxBytes?: number; timeoutMs?: number; accept?: string } = {}): Promise<{ url: URL; type: string; body: Buffer }> {
  const max = opts.maxBytes ?? 10 * 1024 * 1024;
  let url = await publicUrl(input);
  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; CourseForgeBot/0.3; +https://github.com/32bitcolor/courseforge)", ...(opts.accept && { accept: opts.accept }) },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await publicUrl(new URL(res.headers.get("location")!, url).href);
      continue;
    }
    if (!res.ok) throw new Error(`${url.hostname} answered ${res.status}.`);
    if (Number(res.headers.get("content-length") ?? 0) > max) throw new Error("That file is too large.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > max) throw new Error("That file is too large.");
      chunks.push(chunk);
    }
    return { url, type: res.headers.get("content-type") ?? "", body: Buffer.concat(chunks) };
  }
  throw new Error("Too many redirects.");
}
