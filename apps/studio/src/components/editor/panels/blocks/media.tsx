"use client";

import { CODE_LANGUAGES, type IconName } from "@carmia/schema";
import { Link2, Upload } from "lucide-react";
import { useState } from "react";
import { ColorInput, FileInput, IconPicker, LinkEditor, useAt } from "../extras";
import { Auto, ImagePicker, InlineInput, ItemList, newId, plain, RichInput, Section, Seg, Select, Slider, Switch, TextArea, TextInput, useField, usePanel } from "../kit";

const VIDEO_ACCEPT = "video/mp4,video/webm";
const AUDIO_ACCEPT = ".mp3,.m4a,.aac,.ogg,.oga,.wav,.weba,audio/*";
const VTT_ACCEPT = ".vtt,text/vtt";

type Track = { id: string; src: string; label: string; lang: string };
/** WebVTT caption tracks for an uploaded video. */
export function CaptionTracks({ at }: { at: (string | number)[] }) {
  const { ops } = usePanel();
  return (
    <ItemList<Track>
      label="Captions"
      at={at}
      noun="caption track"
      make={() => ({ id: newId(), src: "", label: "English", lang: "en" })}
      describe={(t) => ({ title: t.label || t.lang, subtitle: t.src ? "WebVTT file" : "No file yet" })}
    >
      {(t, _i, path) => (
        <>
          <FileInput label="Caption file (.vtt)" path={[...path, "src"]} accept={VTT_ACCEPT} allowUrl={false} />
          <div className="grid grid-cols-[2fr_1fr] gap-2">
            <TextInput label="Name" value={t.label} onChange={(x) => ops.set([...path, "label"], x ?? "")} placeholder="English" />
            <TextInput label="Language code" value={t.lang} onChange={(x) => ops.set([...path, "lang"], x ?? "")} placeholder="en" />
          </div>
        </>
      )}
    </ItemList>
  );
}

export function VideoPanel() {
  const [source, setSource] = useField<"file" | "embed">("source");
  const [title, setTitle] = useField<string>("title");
  const [caption, setCaption] = useField<string | undefined>("caption");
  const [transcript, setTranscript] = useField<string | undefined>("transcript");
  const [skip, setSkip] = useField<boolean>("preventSkip");
  const file = source === "file";
  return (
    <>
      <Section>
        <Seg
          label="Video from"
          value={source ?? "embed"}
          onChange={setSource}
          options={[
            { id: "embed", label: "YouTube or Vimeo", icon: <Link2 size={14} /> },
            { id: "file", label: "Upload", icon: <Upload size={14} /> },
          ]}
        />
        {file ? (
          <FileInput label="Video file" path={["content", "src"]} accept={VIDEO_ACCEPT} allowUrl={false} hint="MP4 or WebM. Large files upload in parts." />
        ) : (
          <VideoLink />
        )}
        <TextInput label="Title" value={title} onChange={(x) => setTitle(x ?? "")} placeholder="What the video is about" hint="Read to screen-reader users before they play it." />
        <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional, under the video" />
      </Section>
      <Section title="Accessibility">
        {file && <CaptionTracks at={["captions"]} />}
        {!file && <p className="text-[12px] text-ink-3">YouTube and Vimeo show their own captions.</p>}
        <RichInput label="Transcript" value={transcript} onChange={setTranscript} placeholder="Everything that's said and shown" hint="Learners open it under the video." />
      </Section>
      {file && (
        <Section>
          <ImagePicker label="Cover picture" path={["content", "poster"]} optional hint="Shown before the video plays." />
          <Switch label="No skipping ahead" hint="Learners can't jump past the furthest point they've watched." on={skip} onChange={setSkip} />
        </Section>
      )}
    </>
  );
}
/** The YouTube / Vimeo link (its own component so the hook isn't conditional). */
function VideoLink() {
  const [src, setSrc] = useField<string>("src");
  return <TextInput label="Video link" value={src} onChange={(x) => setSrc(x ?? "")} placeholder="https://www.youtube.com/watch?v=…" hint="Played privacy-enhanced: no tracking cookies until learners press play." />;
}

export function AudioPanel() {
  const [title, setTitle] = useField<string>("title");
  const [caption, setCaption] = useField<string | undefined>("caption");
  const [transcript, setTranscript] = useField<string | undefined>("transcript");
  const [skip, setSkip] = useField<boolean>("preventSkip");
  return (
    <>
      <Section>
        <FileInput label="Audio file" path={["content", "src"]} accept={AUDIO_ACCEPT} allowUrl={false} hint="MP3, M4A, OGG or WAV." />
        <TextInput label="Title" value={title} onChange={(x) => setTitle(x ?? "")} placeholder="What learners will hear" />
        <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional" />
      </Section>
      <Section title="Accessibility">
        <RichInput label="Transcript" value={transcript} onChange={setTranscript} hint={transcript ? undefined : "Strongly recommended: learners who can't hear it read it instead."} />
      </Section>
      <Section>
        <Switch label="No skipping ahead" hint="Learners can't jump past the furthest point they've listened to." on={skip} onChange={setSkip} />
      </Section>
    </>
  );
}

type Aspect = "16:9" | "4:3" | "1:1" | "9:16" | "fixed";
function FrameSize({ portrait = true }: { portrait?: boolean }) {
  const [aspect, setAspect] = useField<Aspect>("aspect");
  const [height, setHeight] = useField<number>("height");
  const opts = [
    { id: "16:9" as const, label: "16:9" },
    { id: "4:3" as const, label: "4:3" },
    { id: "1:1" as const, label: "Square" },
    ...(portrait ? [{ id: "9:16" as const, label: "9:16" }] : []),
    { id: "fixed" as const, label: "Fixed" },
  ];
  return (
    <>
      <Seg label="Shape" value={aspect ?? "16:9"} onChange={setAspect} options={opts} hint={aspect === "fixed" ? undefined : "Scales with the screen."} />
      {aspect === "fixed" && <Slider label="Height" value={height ?? 480} min={120} max={2000} step={10} onChange={setHeight} format={(n) => `${n}px`} />}
    </>
  );
}

export function EmbedPanel() {
  const [url, setUrl] = useField<string>("url");
  const [title, setTitle] = useField<string>("title");
  const [caption, setCaption] = useField<string | undefined>("caption");
  const [border, setBorder] = useField<boolean>("border");
  return (
    <>
      <Section>
        <TextInput label="Web address" value={url} onChange={(x) => setUrl(x ?? "")} placeholder="https://" hint="A form, map, slide deck or any page that allows embedding. It runs sandboxed." />
        <TextInput label="Title" value={title} onChange={(x) => setTitle(x ?? "")} placeholder="What it is" hint="Read to screen-reader users." />
        <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional" />
      </Section>
      <Section title="Frame">
        <FrameSize />
        <Switch label="Border" hint="Turn off for content that has its own edge." on={border !== false} onChange={setBorder} />
      </Section>
    </>
  );
}

export function AttachmentPanel() {
  const [title, setTitle] = useField<string | undefined>("title");
  const [desc, setDesc] = useField<string | undefined>("description");
  return (
    <Section>
      <Auto field="file" label="File" />
      <TextInput label="Title" value={title} onChange={setTitle} placeholder="Defaults to the file name" />
      <RichInput label="Description" value={desc} onChange={setDesc} placeholder="Optional: what's in it, when to use it" />
    </Section>
  );
}

export function StorylinePanel() {
  const [title, setTitle] = useField<string>("title");
  const [caption, setCaption] = useField<string | undefined>("caption");
  return (
    <>
      <Section>
        <Auto field="package" label="Storyline publish" />
        <TextInput label="Title" value={title} onChange={(x) => setTitle(x ?? "")} placeholder="What the interaction is" hint="Read to screen-reader users." />
        <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional" />
      </Section>
      <Section title="Frame">
        <FrameSize portrait={false} />
      </Section>
    </>
  );
}

const LANG_LABEL: Record<string, string> = { plaintext: "Plain text", javascript: "JavaScript", typescript: "TypeScript", csharp: "C#", powershell: "PowerShell", sql: "SQL", html: "HTML", css: "CSS", json: "JSON", yaml: "YAML", xml: "XML", php: "PHP" };
export function CodeSnippetPanel() {
  const [code, setCode] = useField<string>("code");
  const [lang, setLang] = useField<string>("language");
  const [filename, setFilename] = useField<string | undefined>("filename");
  const [wrap, setWrap] = useField<boolean>("wrap");
  const [caption, setCaption] = useField<string | undefined>("caption");
  return (
    <Section>
      <Select label="Language" value={lang ?? "plaintext"} onChange={(x) => setLang(x ?? "plaintext")} options={CODE_LANGUAGES.map((l) => ({ id: l, label: LANG_LABEL[l] ?? l[0]!.toUpperCase() + l.slice(1) }))} />
      <TextArea label="Code" value={code} onChange={(x) => setCode(x ?? "")} rows={10} mono />
      <TextInput label="File name" value={filename} onChange={setFilename} placeholder="Optional, e.g. app.py" />
      <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional" />
      <Switch label="Wrap long lines" hint="Off: learners scroll sideways." on={!!wrap} onChange={setWrap} />
      <ColorInput label="Background" path={["content", "background"]} placeholder="Dark" hint="The code's own colors adjust to it." />
    </Section>
  );
}

export function CodeBlockPanel() {
  const [title, setTitle] = useField<string>("title");
  const [height, setHeight] = useField<number>("height");
  const [tab, setTab] = useState<"html" | "css" | "js">("html");
  const { ops } = usePanel();
  const value = useAt<string>(["content", tab]);
  return (
    <>
      <Section>
        <TextInput label="Title" value={title} onChange={(x) => setTitle(x ?? "")} hint="What the activity is, for screen-reader users." />
      </Section>
      <Section title="Code">
        <Seg label="Edit" value={tab} onChange={setTab} options={[{ id: "html", label: "HTML" }, { id: "css", label: "CSS" }, { id: "js", label: "JavaScript" }]} />
        <TextArea key={tab} label={tab === "js" ? "JavaScript" : tab.toUpperCase()} value={value} onChange={(x) => ops.set(["content", tab], x ?? "")} rows={12} mono hint={tab === "js" ? "Runs sandboxed. Call window.parent.postMessage({ type: 'complete' }, '*') when the learner finishes." : undefined} />
      </Section>
      <Section>
        <Slider label="Height" value={height ?? 400} min={80} max={2000} step={10} onChange={setHeight} format={(n) => `${n}px`} />
      </Section>
    </>
  );
}

export function MathPanel() {
  const [latex, setLatex] = useField<string>("latex");
  const [caption, setCaption] = useField<string | undefined>("caption");
  return (
    <Section>
      <TextArea label="Formula (LaTeX)" value={latex} onChange={(x) => setLatex(x ?? "")} rows={3} mono placeholder="E = mc^2" hint="Shown as accessible math: screen readers read it out." />
      <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional" />
    </Section>
  );
}

export function BeforeAfterPanel() {
  const { block } = usePanel();
  const [bl, setBl] = useField<string>("beforeLabel");
  const [al, setAl] = useField<string>("afterLabel");
  const [start, setStart] = useField<number>("start");
  const [caption, setCaption] = useField<string | undefined>("caption");
  return (
    <>
      <Section title="Before">
        <ImagePicker label="Picture" path={["content", "before"]} />
        <TextInput label="Label" value={bl} onChange={(x) => setBl(x ?? "Before")} />
      </Section>
      <Section title="After">
        <ImagePicker label="Picture" path={["content", "after"]} hint="Same size and framing as the before picture." />
        <TextInput label="Label" value={al} onChange={(x) => setAl(x ?? "After")} />
      </Section>
      <Section>
        {block.variant === "slider" && <Slider label="Divider starts at" value={start ?? 0.5} min={0} max={1} step={0.05} onChange={setStart} format={(n) => `${Math.round(n * 100)}%`} />}
        <InlineInput label="Caption" value={caption} onChange={setCaption} placeholder="Optional" />
      </Section>
    </>
  );
}

type Card = { id: string; title: string; body: string; image?: { src?: string }; icon?: IconName; link?: unknown };
export function CardsPanel() {
  const { block, ops } = usePanel();
  const v = block.variant;
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [intro, setIntro] = useField<string | undefined>("intro");
  const [cols, setCols] = useField<number>("columns");
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
        <RichInput label="Introduction" value={intro} onChange={setIntro} placeholder="Optional" />
        <Seg label="Cards per row" value={String(cols ?? 3) as "3"} onChange={(n) => setCols(Number(n))} options={["2", "3", "4"].map((n) => ({ id: n as "3", label: n }))} hint="On wide screens. Phones show one per row." />
      </Section>
      <Section title="Cards" count={(block.content as { items: unknown[] }).items.length}>
        <ItemList<Card> label="Cards" field="items" noun="card" min={1} make={() => ({ id: newId(), title: "", body: "" })} describe={(c) => ({ title: c.title, subtitle: plain(c.body), thumb: v === "icon" ? undefined : c.image?.src })}>
          {(c, _i, path) => (
            <>
              {v === "icon" ? <IconPicker value={c.icon} onChange={(x) => ops.set([...path, "icon"], x)} optional={false} /> : <ImagePicker label="Picture" path={[...path, "image"]} optional={v !== "overlay"} aspect={v === "overlay" ? "3 / 4" : "16 / 10"} />}
              <TextInput label="Title" value={c.title} onChange={(x) => ops.set([...path, "title"], x ?? "")} />
              <RichInput label="Text" value={c.body} onChange={(x) => ops.set([...path, "body"], x ?? "")} />
              {c.link ? (
                <LinkEditor path={[...path, "link"]} label="Card goes to" removable />
              ) : (
                <button type="button" className="text-[12.5px] font-semibold text-accent" onClick={() => ops.set([...path, "link"], { kind: "url" })}>
                  + Make the card a link
                </button>
              )}
            </>
          )}
        </ItemList>
      </Section>
    </>
  );
}

export function HeroPanel() {
  const { block, ops } = usePanel();
  const [eyebrow, setEyebrow] = useField<string | undefined>("eyebrow");
  const [heading, setHeading] = useField<string>("heading");
  const [body, setBody] = useField<string | undefined>("body");
  const [height, setHeight] = useField<"auto" | "tall" | "screen">("height");
  const [align, setAlign] = useField<"start" | "center">("align");
  const cta = useAt<{ label: string } | undefined>(["content", "cta"]);
  return (
    <>
      <Section>
        <InlineInput label="Small label" value={eyebrow} onChange={setEyebrow} placeholder="Optional, e.g. Module 2" />
        <InlineInput label="Heading" value={heading} onChange={(x) => setHeading(x ?? "")} />
        <RichInput label="Text" value={body} onChange={setBody} placeholder="Optional" />
        <ImagePicker label="Picture" path={["content", "image"]} optional={block.variant === "centered"} aspect={block.variant === "split" ? "4 / 5" : "16 / 9"} />
      </Section>
      <Section title="Button">
        {cta ? (
          <>
            <TextInput label="Button label" value={cta.label} onChange={(x) => ops.set(["content", "cta", "label"], x ?? "")} />
            <LinkEditor path={["content", "cta", "action"]} />
            <button type="button" className="text-[12px] font-semibold text-ink-3 hover:text-red-700" onClick={() => ops.set(["content", "cta"], undefined)}>
              Remove button
            </button>
          </>
        ) : (
          <button type="button" className="text-[12.5px] font-semibold text-accent" onClick={() => ops.set(["content", "cta"], { label: "Get started", action: { kind: "url" } })}>
            + Add a button
          </button>
        )}
      </Section>
      <Section title="Look">
        <Seg label="Height" value={height ?? "tall"} onChange={setHeight} options={[{ id: "auto", label: "Fit text" }, { id: "tall", label: "Tall" }, { id: "screen", label: "Full screen" }]} />
        <Seg label="Text" value={align ?? "start"} onChange={setAlign} options={[{ id: "start", label: "Left" }, { id: "center", label: "Centered" }]} />
      </Section>
    </>
  );
}

type Step = { id: string; text: string; image?: { src?: string } };
export function ScrollytellingPanel() {
  const { block, ops } = usePanel();
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [side, setSide] = useField<"left" | "right">("side");
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
        {block.variant === "side" && <Seg label="Picture on the" value={side ?? "right"} onChange={setSide} options={[{ id: "left", label: "Left" }, { id: "right", label: "Right" }]} />}
      </Section>
      <Section title="Story" count={(block.content as { steps: unknown[] }).steps.length}>
        <ItemList<Step> label="Story steps" field="steps" noun="step" min={1} make={() => ({ id: newId(), text: "" })} describe={(s, i) => ({ title: plain(s.text), subtitle: s.image?.src ? undefined : i === 0 ? "Needs a picture" : "Keeps the previous picture", thumb: s.image?.src })}>
          {(s, i, path) => (
            <>
              <RichInput label="Text" value={s.text} onChange={(x) => ops.set([...path, "text"], x ?? "")} />
              <ImagePicker label="Picture" path={[...path, "image"]} optional={i > 0} hint={i > 0 ? "Leave empty to keep the previous step's picture." : "Shown while this step is in view."} />
            </>
          )}
        </ItemList>
      </Section>
    </>
  );
}

