"use client";

import { embedUrl } from "@carmia/blocks";
import type { Block } from "@carmia/schema";
import { FileUp, Link2, type LucideIcon, Music, Presentation, Video } from "lucide-react";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { FILE_BLOCKS, isFileBlock, type FileBlock } from "@/lib/upload";
import type { Upload } from "./LessonCanvas";

export interface Starters {
  /** Upload a file into the block; resolves with what went wrong, or null. */
  upload: (blockId: string, type: FileBlock, file: File) => Promise<string | null>;
  link: (blockId: string, type: "video" | "embed", url: string) => void;
  select: (blockId: string) => void;
}
const Ctx = createContext<{ starters: Starters; uploads: Record<string, Upload> } | null>(null);
export const StarterProvider = Ctx.Provider;

const UPLOAD: Partial<Record<Block["type"], { label: string; icon: LucideIcon; hint: string }>> = {
  video: { label: "Upload a video", icon: Video, hint: "MP4 or WebM, up to 1 GB" },
  "interactive-video": { label: "Upload a video", icon: Video, hint: "MP4 or WebM, up to 1 GB" },
  audio: { label: "Upload audio", icon: Music, hint: "MP3, M4A, OGG or WAV, up to 300 MB" },
  storyline: { label: "Upload Storyline .zip", icon: Presentation, hint: "The web publish folder, zipped, up to 95 MB" },
  attachment: { label: "Upload a file", icon: FileUp, hint: "PDF, Office, CSV, text or ZIP, up to 60 MB" },
};
const LINK = {
  video: { label: "YouTube or Vimeo link", wrong: "That isn't a YouTube or Vimeo video link." },
  embed: { label: "Web address to embed", wrong: "Use a full web address, starting with https://" },
};

/** The address to save for what was typed, or null. */
function readLink(type: "video" | "embed", typed: string): string | null {
  const text = typed.trim();
  const url = /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(text) ? `https://${text}` : text;
  if (type === "video") return embedUrl(url) ? url : null;
  // A YouTube or Vimeo page refuses to be embedded; its player doesn't.
  const player = embedUrl(url);
  if (player) return player;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** An empty media block on the canvas: upload its file, paste its link, or drop a file on it, right where it goes. */
export function MediaStarter({ block }: { block: Block }) {
  const ctx = useContext(Ctx);
  const picker = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const type = block.type;
  const link = type === "video" || type === "embed" ? type : null;
  const saved = link === "video" ? (block.content as { src: string }).src : link === "embed" ? (block.content as { url: string }).url : "";
  const [typed, setTyped] = useState<string | null>(null);
  const id = useId();
  // A saved link that can't be shown says so, once whoever is typing it in the settings has stopped.
  const [settled, setSettled] = useState<string | null>(saved || null);
  useEffect(() => {
    const t = setTimeout(() => setSettled(saved || null), 1200);
    return () => clearTimeout(t);
  }, [saved]);
  const problem = error ?? (link && typed === null && saved && settled === saved ? LINK[link].wrong : null);
  if (!ctx) return null;
  const { starters, uploads } = ctx;
  const up = UPLOAD[type];
  // This goes away once the block is filled: leave the keyboard on the block, not at the top of the page.
  const keepFocus = () => root.current?.closest<HTMLElement>(".ed-block")?.focus({ preventScroll: true });
  const add = (text: string) => {
    if (!link) return;
    const url = readLink(link, text);
    if (!url) return setError(LINK[link].wrong);
    setError(null);
    keepFocus();
    starters.link(block.id, link, url);
  };
  const message = problem ? (
    <p id={`${id}-error`} role="alert" className="ed-starter__error">
      {problem}
    </p>
  ) : (
    <p id={`${id}-hint`} className="ed-starter__hint">
      {up?.hint ?? "A form, map, slide deck, video or any page that allows it"}
      {up && <span className="ed-starter__drop">, or drop it here</span>}
    </p>
  );
  return (
    // `data-busy`: the block's progress bar is in its place.
    <div ref={root} className="ed-starter" data-type={type} data-busy={uploads[block.id] ? true : undefined} lang="en" dir="ltr">
      {up && isFileBlock(type) && (
        <>
          <input
            ref={picker}
            type="file"
            hidden
            accept={FILE_BLOCKS[type].accept}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setError(null);
              keepFocus();
              setError(await starters.upload(block.id, type, file));
            }}
          />
          {/* `data-press`: this press doesn't select the block first, which could move the button from under the pointer. */}
          <button type="button" data-press className="ed-starter__upload" aria-describedby={`${id}-hint`} onClick={() => (starters.select(block.id), picker.current?.click())}>
            <up.icon size={16} aria-hidden /> {up.label}
          </button>
          {!(link && problem) && message}
        </>
      )}
      {link && (
        <div className="ed-starter__link">
          <Link2 size={15} aria-hidden />
          <input
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            aria-label={LINK[link].label}
            aria-invalid={!!problem || undefined}
            aria-describedby={problem ? `${id}-error` : up ? undefined : `${id}-hint`}
            placeholder={link === "video" ? "Or a YouTube or Vimeo link" : "Web address, https://…"}
            value={typed ?? saved}
            onChange={(e) => (setTyped(e.target.value), setError(null))}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              add(typed ?? saved);
            }}
            onPaste={(e) => {
              // A whole link pasted into an empty box is all that's needed.
              const text = e.clipboardData.getData("text/plain");
              if ((typed ?? saved) || !readLink(link, text)) return;
              e.preventDefault();
              add(text);
            }}
          />
          <button type="button" data-press onClick={() => add(typed ?? saved)}>
            Add
          </button>
        </div>
      )}
      {/* What went wrong takes the hint's place, so the block doesn't jump. */}
      {link && (problem || !up) && message}
    </div>
  );
}
