/** Dropped media files: the block a dropped file makes before its upload finishes. */

import { starterBlock, type BlockInput } from "@carmia/schema";
import { type MediaKind } from "@/lib/upload";

/** The picture a new image block starts with (a dropped file replaces it, and its alt text). */
export const STARTER_IMAGE_SRC = (starterBlock("image") as { content: { image: { src: string } } }).content.image.src;

/** "team-meeting_v2.mp4" → "Team meeting v2": a first title for a dropped video or audio file. */
export const titleFromName = (name: string) => {
  const t = name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : "";
};

/** The block a dropped file makes, before its upload finishes (the course's defaults for the type still apply). */
export function droppedBlock(kind: MediaKind, name: string): BlockInput {
  const base = starterBlock(kind) as BlockInput & { content: Record<string, unknown> };
  if (kind === "image") return { ...base, content: { ...base.content, caption: "" } } as BlockInput;
  if (kind === "video") return { ...base, content: { ...base.content, source: "file", src: "", title: titleFromName(name), caption: "" } } as BlockInput;
  return { ...base, content: { ...base.content, src: "", title: titleFromName(name), caption: "" } } as BlockInput;
}

