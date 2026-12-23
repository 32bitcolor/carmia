"use client";

import { AlertTriangle, CheckCircle2, Info, Lightbulb, Sparkles } from "lucide-react";
import type { IconName } from "@carmia/schema";
import { ColorInput, IconPicker, LinkEditor, SHAPES, useAt } from "../extras";
import { AutoAt, HeadingLevelSelect, ImagePicker, InlineInput, ItemList, ItemVideo, More, newId, PixelInput, plain, RichInput, Section, Seg, Select, Slider, StepSeg, Switch, TextInput, useField, usePanel } from "../kit";

/* Text: heading, body, columns. Everything is also editable on the canvas; the panel shows what the layout uses. */
export function TextPanel() {
  const { block, ops } = usePanel();
  const v = block.variant;
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [body, setBody] = useField<string>("body");
  const saved = useAt<string[] | undefined>(["content", "columns"]);
  // A block switched to columns starts with its text in the first one, as on the page.
  const cols = saved?.length ? saved : [body ?? "", ""];
  const pictures = useAt<{ image?: object }[] | undefined>(["content", "columnImages"]);
  const pics = pictures && cols.map((_, i) => pictures[i] ?? {});
  const hasHeading = v !== "paragraph" && v !== "columns";
  const hasBody = v !== "heading" && v !== "subheading";
  return (
    <>
      <Section>
        {hasHeading && <InlineInput label={v.startsWith("subheading") ? "Subheading" : "Heading"} value={heading} onChange={setHeading} />}
        {hasBody && v !== "columns" && <RichInput label="Text" value={body} onChange={(h) => setBody(h ?? "")} />}
        {v === "columns" && (
          <>
            {cols.map((c, i) => (
              <div key={i} className="space-y-1.5">
                <RichInput label={`Column ${i + 1}`} value={c} onChange={(h) => (saved?.length ? ops.set(["content", "columns", i], h ?? "") : ops.set(["content", "columns"], cols.map((x, j) => (j === i ? (h ?? "") : x))))} />
                {pics && <ImagePicker label={`Picture above column ${i + 1}`} path={["content", "columnImages", i, "image"]} optional aspect="4 / 3" />}
                {cols.length > 2 && (
                  <button type="button" className="text-[12px] font-semibold text-ink-3 hover:text-red-700" onClick={() => (ops.array(["content", "columns"], { remove: i }), pics && ops.array(["content", "columnImages"], { remove: i }))}>
                    Remove column {i + 1}
                  </button>
                )}
              </div>
            ))}
            {cols.length < 4 && (
              <button type="button" className="text-[12.5px] font-semibold text-accent" onClick={() => (ops.set(["content", "columns"], [...cols, ""]), pics && ops.set(["content", "columnImages"], [...pics, {}]))}>
                + Add a column
              </button>
            )}
            <Switch label="Pictures above the columns" on={!!pics} onChange={(on) => ops.set(["content", "columnImages"], on ? cols.map(() => ({})) : undefined)} />
          </>
        )}
        <p className="text-[11.5px] text-ink-3">Tip: you can also type straight into the block on the page.</p>
      </Section>
    </>
  );
}

export function StatementPanel() {
  const [t, setT] = useField<string>("text");
  const [by, setBy] = useField<string | undefined>("attribution");
  const [divider, setDivider] = useField<boolean>("divider");
  const v = usePanel().block.variant;
  const bar = v === "accent" || v === "shaded-accent" || v === "marker";
  return (
    <>
      <Section>
        <RichInput label="Statement" value={t} onChange={(h) => setT(h ?? "")} hint="One idea, short enough to read at a glance." />
        <InlineInput label="Attribution" value={by} onChange={setBy} placeholder="Optional: who said it, or the source" />
      </Section>
      {v !== "bold" && v !== "band" && v !== "shaded" && (
        <Section title="Divider">
          <Switch label={bar ? "Show the bar" : "Show the lines"} on={divider !== false} onChange={setDivider} />
          {divider !== false && (
            <>
              <StepSeg label={v === "accent" || v === "shaded-accent" ? "Length" : "Thickness"} field="dividerSize" usual={v === "marker" ? "M" : "S"} />
              <StepSeg label="Space around the words" field="dividerSpacing" />
            </>
          )}
        </Section>
      )}
    </>
  );
}

const NOTE_ICON = { info: Info, tip: Lightbulb, warning: AlertTriangle, success: CheckCircle2, accent: Sparkles };
export function NotePanel() {
  const { block } = usePanel();
  const [title, setTitle] = useField<string | undefined>("title");
  const [body, setBody] = useField<string>("body");
  const [icon, setIcon] = useField<IconName | undefined>("icon");
  const [hide, setHide] = useField<boolean>("hideIcon");
  const own = useAt<{ src?: string } | undefined>(["content", "iconImage"]);
  const Def = NOTE_ICON[block.variant as keyof typeof NOTE_ICON] ?? Info;
  return (
    <>
      <Section>
        <InlineInput label="Title" value={title} onChange={setTitle} placeholder="Optional" />
        <RichInput label="Text" value={body} onChange={(h) => setBody(h ?? "")} />
      </Section>
      <Section title="Look">
        <StepSeg label="Text size" field="size" />
        <Switch label="Show an icon" on={!hide} onChange={(on) => setHide(!on)} />
        {!hide && <ImagePicker label="Your own icon" path={["content", "iconImage"]} optional aspect="1 / 1" hint="A small picture, instead of one below." />}
        {!hide && !own?.src && <ColorInput label="Icon color" path={["content", "iconColor"]} placeholder="The style's color" />}
        {!hide && !own?.src && (
          <IconPicker
            value={icon}
            onChange={setIcon}
            hint={
              <span className="inline-flex items-center gap-1">
                Leave on default for this style&apos;s own <Def size={12} aria-hidden /> icon.
              </span>
            }
          />
        )}
        <ColorInput label="Color" path={["content", "color"]} hint="Instead of the style's color. Text stays readable automatically." placeholder="The style's color" />
      </Section>
    </>
  );
}

type QuoteMore = { id: string; text: string; name?: string; role?: string; avatar?: { src?: string } };
export function QuotePanel() {
  const { block, ops } = usePanel();
  const v = block.variant;
  const [t, setT] = useField<string>("text");
  const [name, setName] = useField<string | undefined>("name");
  const [role, setRole] = useField<string | undefined>("role");
  const portrait = v === "portrait";
  const [mark, setMark] = useField<boolean>("mark");
  const [divider, setDivider] = useField<boolean>("divider");
  const [border, setBorder] = useField<boolean>("border");
  const [align, setAlign] = useField<"left" | "center" | "right" | undefined>("align");
  const [overlay, setOverlay] = useField<"dark" | "light" | undefined>("overlay");
  const [wash, setWash] = useField<number | undefined>("overlayOpacity");
  return (
    <>
      {v === "on-image" && (
        <Section>
          <ImagePicker label="Background picture" path={["content", "image"]} aspect="16 / 7" hint="Washed over so the quote stays readable." />
          <Seg label="Over the picture" value={overlay ?? "dark"} onChange={(x) => setOverlay(x === "dark" ? undefined : x)} options={[{ id: "dark", label: "Dark" }, { id: "light", label: "Light" }]} />
          <Slider label="How strong" min={overlay === "light" ? 0.7 : 0.6} max={0.95} step={0.05} value={wash ?? (overlay === "light" ? 0.8 : 0.7)} onChange={setWash} format={(x) => `${Math.round(x * 100)}%`} hint="As low as it can go while the words stay readable." />
          <Seg label="Align" value={align ?? "left"} onChange={setAlign} options={[{ id: "left", label: "Left" }, { id: "center", label: "Center" }, { id: "right", label: "Right" }]} />
        </Section>
      )}
      <Section title={v === "carousel" ? "First quote" : undefined}>
        <RichInput label="Quote" value={t} onChange={(h) => setT(h ?? "")} />
        <div className="grid grid-cols-2 gap-2">
          <InlineInput label="Name" value={name} onChange={setName} placeholder="Optional" />
          <InlineInput label="Role" value={role} onChange={setRole} placeholder="Optional" />
        </div>
        <ImagePicker label={portrait ? "Portrait" : "Photo of the speaker"} path={["content", "avatar"]} optional aspect="1 / 1" />
      </Section>
      {v === "carousel" ? (
        <Section title="More quotes" count={(block.content as { more: unknown[] }).more.length}>
          <ItemList<QuoteMore>
            label="More quotes"
            field="more"
            noun="quote"
            max={8}
            make={() => ({ id: newId(), text: "" })}
            describe={(q) => ({ title: plain(q.text), subtitle: q.name, thumb: q.avatar?.src })}
          >
            {(q, _i, path) => (
              <>
                <RichInput label="Quote" value={q.text} onChange={(h) => ops.set([...path, "text"], h ?? "")} />
                <div className="grid grid-cols-2 gap-2">
                  <InlineInput label="Name" value={q.name} onChange={(x) => ops.set([...path, "name"], x)} />
                  <InlineInput label="Role" value={q.role} onChange={(x) => ops.set([...path, "role"], x)} />
                </div>
                <ImagePicker label="Photo" path={[...path, "avatar"]} optional aspect="1 / 1" />
              </>
            )}
          </ItemList>
        </Section>
      ) : (
        (block.content as { more: unknown[] }).more.length > 0 && (
          <Section>
            <p className="text-[12px] text-ink-3">This quote has {(block.content as { more: unknown[] }).more.length} more saved for the Carousel layout.</p>
          </Section>
        )
      )}
      <Section title="Look">
        <StepSeg label="Photo size" field="imageSize" usual={portrait ? "L" : "S"} />
        <StepSeg label="Space around the quote" field="spacing" />
        {!["centered", "centered-large", "shaded"].includes(v) && <Switch label="Show the quotation mark" on={mark !== false} onChange={setMark} />}
        {v === "centered" && <Switch label="Show the lines" hint="Above and below the quote." on={divider !== false} onChange={setDivider} />}
        {v === "centered" && divider !== false && <StepSeg label="Line length" field="dividerSize" usual="L" />}
        {v === "carousel" && <Switch label="Put each quote on a card" on={!!border} onChange={setBorder} />}
      </Section>
    </>
  );
}

export function ListPanel() {
  const { block, ops } = usePanel();
  const [heading, setHeading] = useField<string | undefined>("heading");
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
      </Section>
      <Section title={block.variant === "checklist" ? "Checklist" : "Items"} count={(block.content as { items: unknown[] }).items.length}>
        <ItemList<{ id: string; text: string }> label="List items" field="items" noun="item" min={1} make={() => ({ id: newId(), text: "" })} describe={(x) => ({ title: plain(x.text) })}>
          {(x, _i, path) => <RichInput label="Text" value={x.text} onChange={(h) => ops.set([...path, "text"], h ?? "")} />}
        </ItemList>
      </Section>
      <Section title="Look">
        <StepSeg label="Indent" field="indent" />
        <PixelInput label="Space between items" field="spacing" max={100} usual="Usual" />
        <ColorInput label={block.variant === "numbered" ? "Number color" : block.variant === "checklist" ? "Checkbox color" : block.variant === "cards" ? "Number color" : "Bullet color"} path={["content", "color"]} placeholder="Theme color" />
      </Section>
    </>
  );
}

export function DividerPanel() {
  const { block } = usePanel();
  const [n, setN] = useField<number | undefined>("number");
  const [label, setLabel] = useField<string | undefined>("label");
  const v = block.variant;
  return (
    <Section>
      {v === "numbered" && (
        <TextInput label="Number" value={n === undefined ? "" : String(n)} onChange={(x) => setN(x && /^\d+$/.test(x) ? Number(x) : undefined)} placeholder="Counts up automatically" hint="Leave empty to number sections in order." />
      )}
      {v !== "spacer" && <TextInput label="Label" value={label} onChange={setLabel} placeholder="Optional, e.g. Part two" />}
      {v !== "spacer" && <ColorInput label="Color" path={["content", "color"]} placeholder="Theme color" />}
      {v === "spacer" && <p className="text-[12.5px] text-ink-3">Empty space between sections. Set how much under Style → Padding.</p>}
    </Section>
  );
}

export function ContinueBlockPanel() {
  const [label, setLabel] = useField<string>("label");
  const [shape, setShape] = useField<string | undefined>("shape");
  const [full, setFull] = useField<boolean>("fullWidth");
  const [req, setReq] = useField<boolean>("requireCompletion");
  const [all, setAll] = useField<boolean>("requireAll");
  const [correct, setCorrect] = useField<boolean>("requireCorrect");
  const [hint, setHint] = useField<string | undefined>("hint");
  return (
    <>
      <Section>
        <TextInput label="Button label" value={label} onChange={(x) => setLabel(x ?? "Continue")} placeholder="Continue" />
      </Section>
      <Section title="Before learners can continue">
        <Select
          label="They finish"
          value={all ? "all" : req || correct ? "above" : undefined}
          empty="Nothing: the button always works"
          options={[{ id: "above", label: "The block above" }, { id: "all", label: "Every activity above" }]}
          onChange={(v) => (setAll(v === "all"), setReq(!!v), !v && correct && setCorrect(false))}
          hint="Opening every tab, flipping every card, answering a question, playing an uploaded video or audio to the end. YouTube, Vimeo and web embeds can't say when they're finished, so they're skipped."
        />
        <Switch label="Answer the question above correctly" hint="For a knowledge check directly above. Learners can try until they get it." on={correct} onChange={setCorrect} />
        {(all || req || correct) && <TextInput label="Message while locked" value={hint ?? ""} onChange={(x) => setHint(x?.trim() ? x : undefined)} placeholder={all ? "Complete 3 more activities above to continue." : correct ? "Answer the question above correctly to continue." : "Complete the activity above to continue."} />}
      </Section>
      <Section title="Look">
        <Seg label="Corners" value={(shape ?? "theme") as "theme"} onChange={(s) => setShape(s === "theme" ? undefined : s)} options={SHAPES} />
        <PixelInput label="Exact corners" field="radius" max={60} usual="As above" />
        <Switch label="Full width" hint="A bar across the column." on={full} onChange={setFull} />
        {!full && <PixelInput label="Width" field="width" min={100} max={1000} usual="Fits the label" />}
        <ColorInput label="Color" path={["content", "color"]} placeholder="Theme color" />
      </Section>
    </>
  );
}

/* Accordion and tabs share their items: a title, text, optional picture and narration. */
type Panel = { id: string; title: string; body: string; media?: { src?: string }; imageAlign?: string };
function PanelItems({ noun }: { noun: string }) {
  const { block, ops } = usePanel();
  return (
    <Section title={noun === "tab" ? "Tabs" : "Sections"} count={(block.content as { items: unknown[] }).items.length}>
      <ItemList<Panel> label={noun === "tab" ? "Tabs" : "Sections"} field="items" noun={noun} min={1} make={() => ({ id: newId(), title: "", body: "" })} describe={(x) => ({ title: x.title, subtitle: plain(x.body), thumb: x.media?.src })}>
        {(x, i, path) => (
          <>
            <TextInput label="Title" value={x.title} onChange={(t) => ops.set([...path, "title"], t ?? "")} />
            <RichInput label="Text" value={x.body} onChange={(h) => ops.set([...path, "body"], h ?? "")} />
            <ImagePicker label="Picture" path={[...path, "media"]} optional />
            {x.media?.src && (
              <Select
                label="Picture position"
                value={x.imageAlign}
                empty={noun === "tab" ? "Beside the text" : "Full width"}
                options={[{ id: "left", label: "Left, above the text" }, { id: "center", label: "Centered, above the text" }, { id: "right", label: "Right, above the text" }, ...(noun === "tab" ? [{ id: "full", label: "Full width, above the text" }] : [])]}
                onChange={(a) => ops.set([...path, "imageAlign"], a)}
              />
            )}
            <ItemVideo at={["items", i]} />
            <NarrationMore at={["items", i, "narration"]} />
          </>
        )}
      </ItemList>
    </Section>
  );
}
function NarrationMore({ at }: { at: (string | number)[] }) {
  return (
    <More label="Narration">
      <AutoAt at={at} label="Audio" />
    </More>
  );
}

export function AccordionPanel() {
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [multi, setMulti] = useField<boolean>("allowMultiple");
  const [zoom, setZoom] = useField<boolean>("zoom");
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
      </Section>
      <PanelItems noun="section" />
      <Section>
        <Switch label="Several open at once" hint="Off: opening one section closes the others." on={!!multi} onChange={setMulti} />
        <HeadingLevelSelect usual="Heading 3" />
        <Switch label="Zoom pictures to full screen" on={zoom !== false} onChange={setZoom} />
      </Section>
    </>
  );
}

export function TabsPanel() {
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [zoom, setZoom] = useField<boolean>("zoom");
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
      </Section>
      <PanelItems noun="tab" />
      <Section>
        <Switch label="Zoom pictures to full screen" on={zoom !== false} onChange={setZoom} />
      </Section>
    </>
  );
}

type Stat = { id: string; value: number; decimals: number; prefix: string; suffix: string; label: string; icon?: IconName };
export function StatsPanel() {
  const { block, ops } = usePanel();
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [source, setSource] = useField<string | undefined>("source");
  const show = (s: Stat) => `${s.prefix}${s.value.toLocaleString(undefined, { minimumFractionDigits: s.decimals, maximumFractionDigits: s.decimals })}${s.suffix}`;
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
      </Section>
      <Section title="Numbers" count={(block.content as { items: unknown[] }).items.length}>
        <ItemList<Stat>
          label="Numbers"
          field="items"
          noun="number"
          min={1}
          max={4}
          make={() => ({ id: newId(), value: 0, decimals: 0, prefix: "", suffix: "", label: "" })}
          describe={(s) => ({ title: show(s), subtitle: s.label })}
        >
          {(s, _i, path) => (
            <>
              <div className="grid grid-cols-[1fr_2fr_1fr] gap-2">
                <TextInput label="Before" value={s.prefix} onChange={(x) => ops.set([...path, "prefix"], x ?? "")} placeholder="$" />
                <TextInput label="Number" value={String(s.value)} onChange={(x) => x !== undefined && !Number.isNaN(Number(x)) && ops.set([...path, "value"], Number(x))} />
                <TextInput label="After" value={s.suffix} onChange={(x) => ops.set([...path, "suffix"], x ?? "")} placeholder="%" />
              </div>
              <Seg label="Decimal places" value={String(s.decimals) as "0"} onChange={(d) => ops.set([...path, "decimals"], Number(d))} options={["0", "1", "2", "3"].map((d) => ({ id: d as "0", label: d }))} />
              <InlineInput label="What it measures" value={s.label} onChange={(x) => ops.set([...path, "label"], x ?? "")} placeholder="of tickets solved on first contact" />
              <IconPicker value={s.icon} onChange={(ic) => ops.set([...path, "icon"], ic)} />
            </>
          )}
        </ItemList>
        <p className="text-[11.5px] text-ink-3">Numbers count up when learners scroll to them.</p>
      </Section>
      <Section>
        <InlineInput label="Source" value={source} onChange={setSource} placeholder="Optional, e.g. 2026 customer survey" />
      </Section>
    </>
  );
}

type Shot = { id: string; image: { src?: string; alt?: string }; caption?: string; link?: object };
export function GalleryPanel() {
  const { block, ops } = usePanel();
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [lightbox, setLightbox] = useField<boolean>("lightbox");
  return (
    <>
      <Section>
        <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
      </Section>
      <Section title="Pictures" count={(block.content as { items: unknown[] }).items.length}>
        <ItemList<Shot>
          label="Pictures"
          field="items"
          noun="picture"
          min={1}
          max={24}
          make={() => ({ id: newId(), image: { src: "", alt: "" } }) as Shot}
          describe={(s) => ({ title: s.caption || s.image.alt || "", subtitle: s.caption ? s.image.alt : undefined, thumb: s.image.src || undefined })}
        >
          {(s, _i, path) => (
            <>
              <ImagePicker label="Picture" path={[...path, "image"]} aspect={block.variant === "carousel" ? "16 / 9" : "1 / 1"} />
              <InlineInput label="Caption" value={s.caption} onChange={(x) => ops.set([...path, "caption"], x)} placeholder="Optional" />
              <More label={s.link ? "Link" : "Make this picture a link"}>
                <LinkEditor path={[...path, "link"]} label="Picture goes to" removable />
              </More>
            </>
          )}
        </ItemList>
      </Section>
      <Section>
        <Switch label="Open pictures full screen" hint="Learners click a picture to see it larger, then page through. Pictures with a link open that instead." on={lightbox !== false} onChange={setLightbox} />
      </Section>
    </>
  );
}

type Btn = { id: string; label: string; emphasis: "primary" | "secondary"; heading?: string; body?: string };
export function ButtonPanel() {
  const { block, ops } = usePanel();
  const v = block.variant;
  const [heading, setHeading] = useField<string | undefined>("heading");
  const [body, setBody] = useField<string | undefined>("body");
  const [align, setAlign] = useField<"start" | "center" | "end">("align");
  const [shape, setShape] = useField<string | undefined>("shape");
  const [full, setFull] = useField<boolean>("fullWidth");
  const single = v === "single";
  return (
    <>
      {v !== "list" && (
        <Section>
          <InlineInput label="Heading" value={heading} onChange={setHeading} placeholder="Optional" />
          <RichInput label="Text" value={body} onChange={setBody} placeholder="Optional, above the button" />
        </Section>
      )}
      <Section title={single ? "Button" : "Buttons"} count={single ? undefined : (block.content as { items: unknown[] }).items.length}>
        {single ? (
          <SingleButton />
        ) : (
          <ItemList<Btn>
            label="Buttons"
            field="items"
            noun="button"
            min={1}
            max={6}
            make={() => ({ id: newId(), label: "Learn more", emphasis: "primary" }) as Btn}
            describe={(b) => ({ title: v === "list" ? b.heading || b.label : b.label, subtitle: v === "list" ? b.label : b.emphasis === "secondary" ? "Outlined" : undefined })}
          >
            {(b, _i, path) => (
              <>
                {v === "list" && (
                  <>
                    <InlineInput label="Title" value={b.heading} onChange={(x) => ops.set([...path, "heading"], x)} />
                    <RichInput label="Description" value={b.body} onChange={(x) => ops.set([...path, "body"], x)} />
                  </>
                )}
                <TextInput label="Button label" value={b.label} onChange={(x) => ops.set([...path, "label"], x ?? "")} />
                <LinkEditor path={[...path, "action"]} />
                <Seg label="Style" value={b.emphasis ?? "primary"} onChange={(e) => ops.set([...path, "emphasis"], e)} options={[{ id: "primary", label: "Filled" }, { id: "secondary", label: "Outlined" }]} />
              </>
            )}
          </ItemList>
        )}
      </Section>
      <Section title="Look">
        <Seg label="Align" value={align ?? "start"} onChange={setAlign} options={[{ id: "start", label: "Left" }, { id: "center", label: "Center" }, { id: "end", label: "Right" }]} />
        <Seg label="Corners" value={(shape ?? "theme") as "theme"} onChange={(s) => setShape(s === "theme" ? undefined : s)} options={SHAPES} />
        <PixelInput label="Exact corners" field="radius" max={60} usual="As above" />
        <Switch label="Full width" on={full} onChange={setFull} />
        {!full && <PixelInput label="Width" field="width" min={80} max={760} usual="Fits the label" />}
        {!single && <PixelInput label="Space between buttons" field="spacing" max={100} usual="Usual" />}
        <ColorInput label="Color" path={["content", "color"]} placeholder="Theme color" />
      </Section>
    </>
  );
}
function SingleButton() {
  const { ops } = usePanel();
  const b = useAt<Btn>(["content", "items", 0]);
  if (!b) return null;
  const path = ["content", "items", 0];
  return (
    <>
      <TextInput label="Button label" value={b.label} onChange={(x) => ops.set([...path, "label"], x ?? "")} />
      <LinkEditor path={[...path, "action"]} />
      <Seg label="Style" value={b.emphasis ?? "primary"} onChange={(e) => ops.set([...path, "emphasis"], e)} options={[{ id: "primary", label: "Filled" }, { id: "secondary", label: "Outlined" }]} />
    </>
  );
}

