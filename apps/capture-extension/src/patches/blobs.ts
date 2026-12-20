/**
 * blob: URLs. Apps often load an image or font from a Blob, then revoke its URL right away; the
 * element keeps showing it, but the URL no longer works, so a capture would lose the file. This keeps
 * each Blob behind its URL (within a memory budget) and hands its bytes over when a capture needs them.
 */
import { base64, safely, serve, wrapMethod } from "./lib";

const MAX_ONE = 50 * 1024 * 1024;
const MAX_ALL = 200 * 1024 * 1024;
const kept = new Map<string, Blob>(); // insertion order = age
let total = 0;
let revoked = 0;
const BlobC = Blob;
const size = Object.getOwnPropertyDescriptor(Blob.prototype, "size")!.get!;
const type = Object.getOwnPropertyDescriptor(Blob.prototype, "type")!.get!;
const arrayBuffer = Blob.prototype.arrayBuffer;

wrapMethod<typeof URL.createObjectURL>(URL, "createObjectURL", (orig, self, args) => {
  const url = Reflect.apply(orig, self, args);
  safely(() => {
    const obj = args[0];
    if (!(obj instanceof BlobC)) return; // MediaSource
    const n = Reflect.apply(size, obj, []) as number;
    if (n > MAX_ONE) return;
    kept.set(url, obj);
    total += n;
    for (const [u, b] of kept) {
      if (total <= MAX_ALL) break;
      kept.delete(u);
      total -= Reflect.apply(size, b, []) as number;
    }
  });
  return url;
});
wrapMethod<typeof URL.revokeObjectURL>(URL, "revokeObjectURL", (orig, self, args) => {
  Reflect.apply(orig, self, args);
  safely(() => void (kept.has(String(args[0])) && revoked++));
});

serve("blob", (arg, respond) => {
  const b = kept.get(String(arg));
  if (!b) return respond(null);
  (Reflect.apply(arrayBuffer, b, []) as Promise<ArrayBuffer>).then(
    (buf) => respond({ type: Reflect.apply(type, b, []) || "application/octet-stream", b64: base64(buf) }),
    () => respond(null),
  );
});
serve("stats", (_a, respond) => respond({ patch: "blobs", kept: kept.size, revoked, bytes: total }));
