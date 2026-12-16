import "server-only";
import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ASSET_DIR } from "./assets";

/**
 * Resumable chunked uploads, for files bigger than one request may carry (Cloudflare caps bodies at 100 MB).
 *   start → { id }, then put each chunk at its offset, then hand the id to the route that takes the file.
 * A chunk that arrives at the wrong offset (a retry after a dropped connection) gets the received count back,
 * so the browser resumes from there. Sessions live on disk next to the assets and are swept after a day.
 */
export const CHUNK_BYTES = 32 * 1024 * 1024;
const DIR = join(/* turbopackIgnore: true */ ASSET_DIR, ".chunked");
const STALE_MS = 24 * 3600 * 1000;
/** Space to leave free on the server after an upload is stored. */
const DISK_MARGIN = 2 * 1024 * 1024 * 1024;
const SAFE_ID = /^[0-9a-f-]{36}$/;

interface Meta {
  userId: string;
  name: string;
  size: number;
  created: number;
}

const dirOf = (id: string) => join(DIR, id);
const dataOf = (id: string) => join(DIR, id, "data");

async function meta(userId: string, id: string): Promise<Meta> {
  if (!SAFE_ID.test(id)) throw new Error("That upload doesn't exist.");
  const m = (await readFile(join(dirOf(id), "meta.json"), "utf8").then(JSON.parse).catch(() => null)) as Meta | null;
  if (!m || m.userId !== userId) throw new Error("That upload doesn't exist.");
  return m;
}

const received = (id: string) => stat(dataOf(id)).then((s) => s.size, () => 0);

async function sweep() {
  const now = Date.now();
  for (const id of await readdir(DIR).catch(() => [] as string[])) {
    const s = await stat(dirOf(id)).catch(() => null);
    if (s && now - s.mtimeMs > STALE_MS) await rm(dirOf(id), { recursive: true, force: true });
  }
}

/** Start an upload of `size` bytes. `check` validates the name and size first (kind, per-kind limit) and throws a readable error. */
export async function startUpload(userId: string, name: string, size: number, check: (name: string, size: number) => void) {
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error("The file is empty.");
  check(name, size);
  await mkdir(DIR, { recursive: true });
  await sweep();
  const fs = await statfs(DIR);
  if (fs.bavail * fs.bsize - size < DISK_MARGIN) throw new Error("There isn't enough space on the server for that file. Ask your administrator to free some up.");
  const id = randomUUID();
  await mkdir(dirOf(id));
  await writeFile(join(dirOf(id), "meta.json"), JSON.stringify({ userId, name: name.slice(0, 200), size, created: Date.now() } satisfies Meta));
  await writeFile(dataOf(id), "");
  return { id, chunkBytes: CHUNK_BYTES };
}

/** Append one chunk at `offset`. Returns how many bytes the server now has (if the offset was wrong, nothing is written). */
export async function putChunk(userId: string, id: string, offset: number, body: ReadableStream<Uint8Array>) {
  const m = await meta(userId, id);
  const have = await received(id);
  if (offset !== have) return { received: have, size: m.size, ok: false };
  const room = Math.min(CHUNK_BYTES, m.size - have);
  let bytes = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _e, cb) {
      bytes += chunk.length;
      if (bytes > room) cb(new Error("TOO_LARGE"));
      else cb(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body as import("node:stream/web").ReadableStream), limit, createWriteStream(dataOf(id), { flags: "a" }));
  } catch (e) {
    if (e instanceof Error && e.message === "TOO_LARGE") throw new Error("That chunk is bigger than the file.");
    // A dropped connection keeps what arrived: the browser asks again from the received count.
  }
  return { received: await received(id), size: m.size, ok: true };
}

/** Hand over a finished upload as a temp file (the caller stores or deletes it), and forget the session. */
export async function takeUpload(userId: string, id: string): Promise<{ tmp: string; bytes: number; name: string }> {
  const m = await meta(userId, id);
  const have = await received(id);
  if (have !== m.size) throw new Error(`The upload isn't finished (${have} of ${m.size} bytes).`);
  const tmp = join(/* turbopackIgnore: true */ ASSET_DIR, `.upload-${Date.now()}-${id.slice(0, 8)}`);
  await rename(dataOf(id), tmp);
  await rm(dirOf(id), { recursive: true, force: true });
  return { tmp, bytes: have, name: m.name };
}

export async function cancelUpload(userId: string, id: string) {
  await meta(userId, id);
  await rm(dirOf(id), { recursive: true, force: true });
}
