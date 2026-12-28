"use client";

import { AlignCenter, AlignLeft, PanelLeft, PanelRight } from "lucide-react";
import { ColorInput } from "../extras";
import { Auto, ImagePicker, InlineInput, More, RichInput, Section, Seg, Slider, Switch, useField, usePanel } from "../kit";

type Shape = "original" | "16:9" | "4:3" | "1:1" | "21:9";
const ASPECT: Record<Shape, string> = { original: "16 / 10", "16:9": "16 / 9", "4:3": "4 / 3", "1:1": "1 / 1", "21:9": "21 / 9" };

function Content() {
  const { block } = usePanel();
  const v = block.variant;
  const [shape, setShape] = useField<Shape>("shape");
  const [caption, setCaption] = useField<string | undefined>("caption");
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [body, setBody] = useField<string | undefined>("body");
  const [side, setSide] = useField<"left" | "right">("imageSide");
  const [size, setSize] = useField<"small" | "medium" | "large">("imageSize");
  const [actual, setActual] = useField<boolean | undefined>("actualSize");
  const [align, setAlign] = useField<"center" | "start">("textAlign");
  const [overlay, setOverlay] = useField<number | undefined>("overlay");
  const [zoom, setZoom] = useField<boolean>("zoom");
  const [link] = useField<unknown>("link");
  const [tint] = useField<string | undefined>("overlayColor");

  const overText = v === "hero" || v === "text-on-image";
  const cropped = v === "centered" || v === "full" || v === "image-text";
  const aspect = v === "banner" ? "21 / 6" : overText ? "16 / 9" : ASPECT[shape ?? "original"];

  return (
    <>
      <Section>
        <ImagePicker path={["content", "image"]} aspect={aspect} hint={overText ? "Text sits over the picture: the focus point keeps the subject in view on every screen." : undefined} />
        {v === "centered" && (
          <Seg
            label="Size"
            value={actual ? "actual" : "column"}
            onChange={(x) => setActual(x === "actual" || undefined)}
            options={[
              { id: "column", label: "Fill the column" },
              { id: "actual", label: "Actual size" },
            ]}
            hint={actual ? "Never enlarged, and centered: best for badges, icons and small pictures." : undefined}
          />
        )}
        {cropped && (
          <Seg
            label="Shape"
            value={shape ?? "original"}
            onChange={setShape}
            options={[
              { id: "original", label: "Original" },
              { id: "16:9", label: "16:9" },
              { id: "4:3", label: "4:3" },
              { id: "1:1", label: "Square" },
            ]}
            hint={shape === "original" || !shape ? "The whole picture at its own proportions: best for screenshots and diagrams." : "Cropped to this shape around the focus point."}
          />
        )}
        {!overText && v !== "image-text" && <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional, under the picture" />}
      </Section>

      {(overText || v === "image-text") && (
        <Section title="Text">
          <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder={v === "hero" ? "A headline" : "Heading"} />
          <RichInput label={v === "image-text" ? "Text" : "Supporting text"} value={body} onChange={setBody} placeholder="Optional" />
          {v === "image-text" && (
            <>
              <Seg label="Picture on the" value={side ?? "left"} onChange={setSide} options={[{ id: "left", label: "Left", icon: <PanelLeft size={14} /> }, { id: "right", label: "Right", icon: <PanelRight size={14} /> }]} />
              <Seg label="Picture width" value={size ?? "medium"} onChange={setSize} options={[{ id: "small", label: "A third" }, { id: "medium", label: "Half" }, { id: "large", label: "Two thirds" }]} />
            </>
          )}
          {v === "text-on-image" && (
            <>
              <Seg label="Text position" value={align ?? "center"} onChange={setAlign} options={[{ id: "center", label: "Centered", icon: <AlignCenter size={14} /> }, { id: "start", label: "Left", icon: <AlignLeft size={14} /> }]} />
              <Slider label={tint ? "How strong the color is" : "Darken the picture"} value={overlay ?? 0.6} min={0} max={0.9} step={0.05} onChange={(n) => setOverlay(n === 0.6 ? undefined : n)} format={(n) => `${Math.round(n * 100)}%`} hint={tint ? "It stays strong enough to read the words, however low you set it." : "Stronger keeps the text readable on busy photos."} />
              <ColorInput label="Color over the picture" path={["content", "overlayColor"]} placeholder="Near black" />
            </>
          )}
        </Section>
      )}

      {!overText && (
        <Section title="Clicking the picture">
          <Switch label="Zoom to full screen" hint={link ? "Off while the picture is a link." : "Learners can open the picture full size."} on={zoom !== false && !link} disabled={!!link} onChange={setZoom} />
          <More label={link ? "Link" : "Make the picture a link"}>
            <Auto field="link" label="Link" />
          </More>
        </Section>
      )}
    </>
  );
}

export { Content as image };
