"use client";

import type { BlockOf } from "@carmia/schema";
import { Image as ImageIcon, ImagePlus, Type } from "lucide-react";
import { useState } from "react";
import { AutoAt, ImagePicker, InlineInput, ItemList, More, newId, plain, RichInput, Section, Seg, Switch, useField, usePanel } from "../kit";

type Card = BlockOf<"flashcards">["content"]["items"][number];
type Side = Card["front"];

const blankSide = (): Side => ({ display: "text", text: "" }) as Side;

function SideEditor({ i, side, face }: { i: number; side: Side; face: "front" | "back" }) {
  const { ops } = usePanel();
  const at = ["content", "items", i, face];
  const display = side.display ?? "text";
  return (
    <div className="space-y-3.5">
      <Seg
        label="This side shows"
        value={display}
        onChange={(d) => ops.set([...at, "display"], d)}
        options={[
          { id: "text", label: "Text", icon: <Type size={14} /> },
          { id: "image", label: "Picture", icon: <ImagePlus size={14} /> },
          { id: "full", label: "Fill", icon: <ImageIcon size={14} /> },
        ]}
        hint={display === "text" ? "Words, with a picture across the top if you add one." : display === "image" ? "A picture in the middle of the card, with a line of text under it." : "The picture fills the whole card."}
      />
      {display === "text" && (
        <>
          <RichInput label="Text" value={side.text} onChange={(v) => ops.set([...at, "text"], v ?? "")} placeholder={face === "front" ? "The question or prompt" : "The answer"} />
          <ImagePicker label="Picture above the text" path={at.concat("image")} optional aspect="16 / 9" />
        </>
      )}
      {display === "image" && (
        <>
          <ImagePicker label="Picture" path={at.concat("image")} aspect="4 / 3" />
          <RichInput label="Text under the picture" value={side.text} onChange={(v) => ops.set([...at, "text"], v ?? "")} placeholder="Optional" />
        </>
      )}
      {display === "full" && (
        <>
          <ImagePicker label="Picture" path={at.concat("image")} aspect="4 / 4.6" />
          <RichInput label="What the card says" value={side.text} onChange={(v) => ops.set([...at, "text"], v ?? "")} hint="Read out by screen readers; the picture carries the card visually." />
        </>
      )}
      <More label="Narration">
        <AutoAt at={["items", i, face, "narration"]} label={`Audio for the ${face}`} />
      </More>
    </div>
  );
}

function CardEditor({ card, i }: { card: Card; i: number }) {
  const [face, setFace] = useState<"front" | "back">("front");
  return (
    <div className="space-y-3.5">
      <div role="tablist" aria-label="Card side" className="grid grid-cols-2 gap-0.5 rounded-lg bg-canvas p-0.5">
        {(["front", "back"] as const).map((f) => (
          <button key={f} type="button" role="tab" aria-selected={face === f} onClick={() => setFace(f)} className={`h-8 rounded-md text-[12.5px] font-semibold capitalize ${face === f ? "bg-raised text-ink shadow-sm ring-1 ring-shade/5" : "text-ink-3 hover:text-ink"}`}>
            {f}
          </button>
        ))}
      </div>
      <SideEditor key={face} i={i} side={card[face]} face={face} />
    </div>
  );
}

function Content() {
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [size, setSize] = useField<"small" | "medium" | "large">("cardSize");
  const [hint, setHint] = useField<boolean>("hint");
  const { block } = usePanel() as { block: import("@carmia/schema").BlockOf<"flashcards"> };
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional, above the cards" />
        <Seg
          label={block.variant === "stack" ? "Card width" : "Card size"}
          value={size ?? "medium"}
          onChange={setSize}
          options={[
            { id: "small", label: "Small" },
            { id: "medium", label: "Medium" },
            { id: "large", label: "Large" },
          ]}
          hint={block.variant === "stack" ? undefined : "Smaller cards fit more to a row."}
        />
        <Switch label="Show the flip hint" hint="The small “Flip” on the front of each card." on={hint !== false} onChange={setHint} />
      </Section>
      <Section title="Cards" count={block.content.items.length}>
        <ItemList<Card>
          label="Cards"
          field="items"
          noun="card"
          min={1}
          make={() => ({ id: newId(), front: blankSide(), back: blankSide() }) as Card}
          describe={(c) => ({
            title: plain(c.front.text) || (c.front.image ? c.front.image.alt || "Picture card" : ""),
            subtitle: plain(c.back.text) ? `Back: ${plain(c.back.text)}` : c.back.image ? "Back: picture" : "Back is empty",
            thumb: c.front.image?.src,
          })}
        >
          {(c, i) => <CardEditor card={c} i={i} />}
        </ItemList>
      </Section>
    </>
  );
}

export { Content as flashcards };
