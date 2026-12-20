/**
 * Fonts added from script: `new FontFace(family, source)` then `document.fonts.add(face)` loads a
 * font no stylesheet mentions, so a capture would fall back to another font. This keeps each such
 * face's family, descriptors and source (bytes become a blob: URL the capture copies), and hands them
 * over as @font-face rules.
 */
import { safely, serve, wrapConstructor, wrapMethod } from "./lib";

interface Face {
  family: string;
  src: string;
}
const faces = new WeakMap<FontFace, Face>();
const added = new Set<FontFace>();
const createURL = URL.createObjectURL;
const BlobC = Blob;

function mimeOf(bytes: Uint8Array): string {
  const sig = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  return sig === "wOF2" ? "font/woff2" : sig === "wOFF" ? "font/woff" : sig === "OTTO" ? "font/otf" : "font/ttf";
}

function absoluteSrc(src: string): string {
  return src.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (_m, _q, u: string) => {
    try {
      return `url("${new URL(u, document.baseURI).href}")`;
    } catch {
      return `url("${u}")`;
    }
  });
}

wrapConstructor<typeof FontFace>(window, "FontFace", (face, [family, source]) => {
  let src: string;
  if (typeof source === "string") src = absoluteSrc(source);
  else {
    const view = ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source as ArrayBuffer);
    const copy = view.slice(); // the app may reuse its buffer
    src = `url("${Reflect.apply(createURL, URL, [new BlobC([copy], { type: mimeOf(copy) })])}")`;
  }
  faces.set(face, { family: String(family), src });
});

const setProto = (window as unknown as { FontFaceSet?: { prototype: object } }).FontFaceSet?.prototype;
wrapMethod<FontFaceSet["add"]>(setProto, "add", (orig, self, args) => {
  const r = Reflect.apply(orig, self, args);
  safely(() => void (faces.has(args[0]) && added.add(args[0])));
  return r;
});
wrapMethod<FontFaceSet["delete"]>(setProto, "delete", (orig, self, args) => {
  const r = Reflect.apply(orig, self, args);
  safely(() => void added.delete(args[0]));
  return r;
});
wrapMethod<FontFaceSet["clear"]>(setProto, "clear", (orig, self, args) => {
  Reflect.apply(orig, self, args);
  added.clear();
});

const q = (s: string) => JSON.stringify(s.replace(/^(['"])(.*)\1$/, "$2"));

serve("fonts", (_a, respond) => {
  let css = "";
  for (const face of added) {
    const f = faces.get(face);
    if (!f || face.status === "error") continue;
    const d: [string, string][] = [
      ["font-style", face.style],
      ["font-weight", face.weight],
      ["font-stretch", face.stretch],
      ["unicode-range", face.unicodeRange],
      ["font-feature-settings", face.featureSettings],
      ["font-display", face.display],
    ];
    css += `@font-face{font-family:${q(f.family)};src:${f.src};${d.filter(([, v]) => v && v !== "normal" && v !== "auto" && v !== "U+0-10FFFF").map(([k, v]) => `${k}:${v}`).join(";")}}\n`;
  }
  respond(css);
});
serve("stats", (_a, respond) => respond({ patch: "fonts", faces: added.size }));
