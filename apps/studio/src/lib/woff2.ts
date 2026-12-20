import "server-only";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Worker } from "node:worker_threads";

/*
 * WOFF2 compression and decompression with wawoff2 (Google's woff2 compiled to WebAssembly: pure JS,
 * no native build). Compressing a font takes a second or two of CPU, so it runs on a worker thread and
 * never blocks the server; if a worker can't start, it runs in this process instead.
 */

type Op = "compress" | "decompress";
const TIMEOUT = 30_000;

const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const w = require(workerData.mod);
parentPort.on("message", async ({ id, op, buf }) => {
  try {
    // A copy: the result can be a view into the WebAssembly memory, which can't be transferred.
    const out = new Uint8Array(await w[op](buf));
    parentPort.postMessage({ id, out }, [out.buffer]);
  } catch (e) {
    parentPort.postMessage({ id, error: String(e && e.message || e) });
  }
});`;

function modulePath(): string | null {
  try {
    return createRequire(join(/* turbopackIgnore: true */ process.cwd(), "package.json")).resolve("wawoff2");
  } catch {
    return null;
  }
}

async function inProcess(op: Op, buf: Uint8Array): Promise<Uint8Array> {
  const w = (await import("wawoff2")) as unknown as { compress: (b: Uint8Array) => Promise<Uint8Array>; decompress: (b: Uint8Array) => Promise<Uint8Array> };
  const mod = (w as unknown as { default?: typeof w }).default ?? w;
  return mod[op](buf);
}

/** A converter for one batch of files (one worker thread, used in turn), closed when `fn` ends. */
export async function withWoff2<T>(fn: (run: (op: Op, buf: Uint8Array) => Promise<Uint8Array>) => Promise<T>): Promise<T> {
  const mod = modulePath();
  let worker: Worker | null = null;
  if (mod) {
    try {
      worker = new Worker(WORKER, { eval: true, workerData: { mod }, resourceLimits: { maxOldGenerationSizeMb: 512 } });
      worker.unref();
    } catch {
      worker = null;
    }
  }
  let seq = 0;
  const pending = new Map<number, { resolve: (b: Uint8Array) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  const failAll = (e: Error) => {
    for (const p of pending.values()) (clearTimeout(p.timer), p.reject(e));
    pending.clear();
    worker = null;
  };
  worker?.on("message", (m: { id: number; out?: Uint8Array; error?: string }) => {
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.out) p.resolve(new Uint8Array(m.out));
    else p.reject(new Error(m.error ?? "Conversion failed."));
  });
  worker?.on("error", (e) => failAll(e instanceof Error ? e : new Error(String(e))));
  worker?.on("exit", () => failAll(new Error("The converter stopped.")));

  const run = (op: Op, buf: Uint8Array): Promise<Uint8Array> => {
    const w = worker;
    if (!w) return inProcess(op, buf);
    return new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error("Converting the font took too long."));
        void w.terminate();
      }, TIMEOUT);
      pending.set(id, { resolve, reject, timer });
      const copy = new Uint8Array(buf);
      w.postMessage({ id, op, buf: copy }, [copy.buffer]);
    });
  };
  try {
    return await fn(run);
  } finally {
    const w = worker as Worker | null;
    worker = null;
    await w?.terminate();
  }
}
