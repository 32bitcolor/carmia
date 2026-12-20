/** The page patches, in the order they're installed (blobs before fonts: fonts given as bytes become blob: URLs). */
export const PATCHES = [
  { id: "blobs", label: "Keep blob: files (images and fonts revoked after loading)" },
  { id: "fonts", label: "Fonts added from script (FontFace)" },
  { id: "cssom", label: "Record CSS-in-JS writes (insertRule, replaceSync)" },
  { id: "shadow", label: "Keep closed shadow roots reachable" },
  { id: "webgl", label: "Keep WebGL canvas pixels (preserveDrawingBuffer)" },
] as const;
export type PatchId = (typeof PATCHES)[number]["id"];
export const patchFile = (id: string) => `patches/${id}.js`;
