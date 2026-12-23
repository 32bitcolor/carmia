"use client";

import type { BlockOf } from "@carmia/schema";
import { AutoAt, HeadingLevelSelect, ImagePicker, InlineInput, ItemList, ItemVideo, More, newId, plain, RichInput, Section, Switch, TextInput, useField, usePanel } from "../kit";

type Step = BlockOf<"process">["content"]["items"][number];

function Content() {
  const { block, ops } = usePanel();
  const timeline = block.variant === "timeline";
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [zoom, setZoom] = useField<boolean>("zoom");
  const [count, setCount] = useField<boolean>("stepCount");
  const [word, setWord] = useField<string | undefined>("stepLabel");
  const noun = timeline ? "event" : block.variant === "slides" ? "slide" : "step";
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional, above the steps" />
      </Section>
      <Section title={timeline ? "Events" : block.variant === "slides" ? "Slides" : "Steps"} count={(block.content as { items: unknown[] }).items.length}>
        <ItemList<Step>
          label={timeline ? "Events" : block.variant === "slides" ? "Slides" : "Steps"}
          field="items"
          noun={noun}
          min={2}
          make={() => ({ id: newId(), title: "", body: "" }) as Step}
          describe={(s, i) => ({ title: s.title, subtitle: timeline ? s.date || "No date" : plain(s.body) || `${noun[0]!.toUpperCase()}${noun.slice(1)} ${i + 1}`, thumb: s.media?.src })}
        >
          {(s, i, path) => (
            <>
              {timeline && <TextInput label="Date" value={s.date} onChange={(v) => ops.set([...path, "date"], v)} placeholder="1998, Q3 2026, Week 2…" maxLength={80} />}
              <TextInput label="Title" value={s.title} onChange={(v) => ops.set([...path, "title"], v ?? "")} />
              <RichInput label="Description" value={s.body} onChange={(v) => ops.set([...path, "body"], v ?? "")} />
              <ImagePicker label="Picture" path={[...path, "media"]} optional />
              <ItemVideo at={["items", i]} />
              <More label="Narration">
                <AutoAt at={["items", i, "narration"]} label="Audio" />
              </More>
            </>
          )}
        </ItemList>
      </Section>
      <Section>
        <Switch label="Zoom pictures to full screen" hint="Learners can open a step's picture full size." on={zoom !== false} onChange={setZoom} />
        <HeadingLevelSelect usual="Heading 3" />
        {block.variant === "slides" && (
          <>
            <Switch label="Show which step it is" hint="“Step 1 of 4”, under the card." on={count !== false} onChange={setCount} />
            {count !== false && <TextInput label="Call each one" value={word} onChange={(v) => setWord(v?.trim() ? v : undefined)} placeholder="Step" maxLength={40} hint="Phase, Day, Stage…" />}
          </>
        )}
      </Section>
    </>
  );
}

export { Content as process };
