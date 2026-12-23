import "server-only";
import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";

/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    const c = Number(ip.split(".")[2]);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113) || a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  // IPv4-mapped (::ffff:a.b.c.d), and the hex form ::ffff:7f00:1.
  const mapped = /^(?:0*:)*:?ffff:(?:0+:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v6);
  if (mapped) {
    const hi = parseInt(mapped[1]!, 16), lo = parseInt(mapped[2]!, 16);
    return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  if (/^(?:0*:)*:?ffff:/.test(v6)) return isPrivateAddress(v6.replace(/^.*:/, ""));
  // Unspecified, loopback, unique-local, link-local, multicast, NAT64 (64:ff9b::/96 can reach private IPv4), 6to4, documentation.
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || v6.startsWith("ff") || v6.startsWith("64:ff9b:") || v6.startsWith("2002:") || v6.startsWith("2001:db8:") || v6.startsWith("100::");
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

/**
 * DNS lookup for outgoing requests to untrusted hosts: the connection goes to exactly the addresses vetted
 * here, so a hostname can't pass the check and then resolve to a private address (DNS rebinding).
 */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  const cb = callback as (err: Error | null, address: string | { address: string; family: number }[], family?: number) => void;
  lookup(hostname, { all: true }).then(
    (addrs) => {
      if (!addrs.length) return cb(new Error(`Couldn't find ${hostname}.`), "", 4);
      if (addrs.some((a) => isPrivateAddress(a.address))) return cb(new Error("Only public web addresses are allowed."), "", 4);
      const family = (options as { family?: number }).family;
      const usable = family === 4 || family === 6 ? addrs.filter((a) => a.family === family) : addrs;
      if (!usable.length) return cb(new Error(`Couldn't find ${hostname}.`), "", 4);
      if ((options as { all?: boolean }).all) cb(null, usable);
      else cb(null, usable[0]!.address, usable[0]!.family);
    },
    (e: Error) => cb(e, "", 4),
  );
};

/** One request to an already-vetted URL, connecting only to public addresses. */
function guardedRequest(url: URL, headers: Record<string, string>, signal: AbortSignal, method = "GET", body?: string | Buffer): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, { method, headers, lookup: guardedLookup, signal }, resolve);
    req.on("error", reject);
    req.end(body);
  });
}

/** POST JSON to an untrusted URL (a webhook): public addresses only, pinned, no redirects followed. */
export async function safePostJson(input: string, payload: unknown, opts: { timeoutMs?: number } = {}): Promise<{ status: number; body: string }> {
  const url = await publicUrl(input);
  const body = JSON.stringify(payload);
  const res = await guardedRequest(url, { "content-type": "application/json", "content-length": String(Buffer.byteLength(body)), "user-agent": "Carmia" }, AbortSignal.timeout(opts.timeoutMs ?? 10_000), "POST", body);
  let text = "";
  for await (const chunk of res as AsyncIterable<Buffer>) if (text.length < 10_000) text += chunk.toString("utf8");
  return { status: res.statusCode ?? 0, body: text };
}

/** fetch() for untrusted URLs: every redirect hop is re-vetted, connections are pinned to vetted addresses, and the body is size-capped. */
export async function safeFetch(input: string, opts: { maxBytes?: number; timeoutMs?: number; accept?: string } = {}): Promise<{ url: URL; type: string; body: Buffer }> {
  const max = opts.maxBytes ?? 10 * 1024 * 1024;
  let url = await publicUrl(input);
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 20_000);
  const headers = { "user-agent": "Mozilla/5.0 (compatible; CarmiaBot/0.3; +https://github.com/32bitcolor/carmia)", "accept-encoding": "identity", ...(opts.accept && { accept: opts.accept }) };
  for (let hop = 0; hop < 5; hop++) {
    const res = await guardedRequest(url, headers, signal);
    const status = res.statusCode ?? 0;
    const header = (name: string) => [res.headers[name]].flat()[0] ?? "";
    if (status >= 300 && status < 400 && header("location")) {
      res.resume();
      url = await publicUrl(new URL(header("location"), url).href);
      continue;
    }
    if (status < 200 || status >= 300) {
      res.resume();
      throw new Error(`${url.hostname} answered ${status}.`);
    }
    if (Number(header("content-length") || 0) > max) {
      res.destroy();
      throw new Error("That file is too large.");
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > max) {
        res.destroy();
        throw new Error("That file is too large.");
      }
      chunks.push(chunk);
    }
    return { url, type: header("content-type"), body: Buffer.concat(chunks) };
  }
  throw new Error("Too many redirects.");
}

/** fetch(), but only to public addresses: connections are pinned to vetted ones, a GET's redirects are re-vetted, and the answer is size-capped. */
export async function publicFetch(input: string | URL, init: { method?: string; headers?: HeadersInit; body?: BodyInit | null; signal?: AbortSignal | null } = {}): Promise<Response> {
  const method = init.method ?? "GET";
  const signal = init.signal ?? AbortSignal.timeout(20_000);
  // Request works out the body's bytes and content type, as fetch would.
  const req = new Request("http://body.invalid/", { method, headers: init.headers, body: init.body });
  const body = init.body == null ? undefined : Buffer.from(await req.arrayBuffer());
  const headers = Object.fromEntries(req.headers);
  if (body) headers["content-length"] = String(body.length);
  let url = await publicUrl(String(input));
  for (let hop = 0; hop < 5; hop++) {
    const res = await guardedRequest(url, headers, signal, method, body);
    const status = res.statusCode ?? 502;
    if (status >= 300 && status < 400 && res.headers.location && method === "GET") {
      res.resume();
      const next = await publicUrl(new URL(res.headers.location, url).href);
      if (next.origin !== url.origin) delete headers.authorization;
      url = next;
      continue;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of res as AsyncIterable<Buffer>) {
      if ((size += chunk.length) > 2 * 1024 * 1024) {
        res.destroy();
        throw new Error("That answer is too large.");
      }
      chunks.push(chunk);
    }
    const empty = status === 204 || status === 205 || status === 304;
    return new Response(empty ? null : Buffer.concat(chunks), { status, headers: { "content-type": [res.headers["content-type"]].flat()[0] ?? "" } });
  }
  throw new Error("Too many redirects.");
}
