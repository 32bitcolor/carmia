"use client";

/** The block toolbar's "More" menu: Copy, Cut and Paste (the block clipboard), with their shortcuts. */
import { ClipboardPaste, Copy, MoreHorizontal, Scissors } from "lucide-react";
import { CanvasMenu } from "./CanvasMenu";
import type { BlockClipboardActions } from "./workspace/use-block-clipboard";

export function BlockMoreMenu({ blockId, label, clipboard }: { blockId: string; label: string; clipboard: BlockClipboardActions }) {
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const key = (k: string) => (mac ? `⌘${k}` : `Ctrl+${k}`);
  return (
    <CanvasMenu
      label="More block actions"
      menuLabel={`${label} block`}
      className="ed-tool"
      icon={<MoreHorizontal size={15} />}
      items={[
        { label: "Copy", hint: key("C"), icon: <Copy size={14} />, run: () => clipboard.copy([blockId]) },
        { label: "Cut", hint: key("X"), icon: <Scissors size={14} />, run: () => clipboard.cut([blockId]) },
        { label: "Paste after this block", hint: key("V"), icon: <ClipboardPaste size={14} />, run: () => clipboard.paste(blockId) },
      ]}
    />
  );
}
