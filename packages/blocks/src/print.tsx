import { plainWords } from "@carmia/schema/text-style";
import "@carmia/schema/labels/print";
import type { LabelKey } from "@carmia/schema/labels";
import { canvasReadingOrder, type Block, type BlockOf, type InlineVideo, type BlockType, type Lesson } from "@carmia/schema";
import type { ComponentType, ReactNode } from "react";
import { Frame, Rich, useT, type BlockProps, Said, Words } from "./core.tsx";
import { GalleryBlock } from "./more-blocks.tsx";

/*
 * Print / PDF presentations of interactive blocks: the same content, shown
 * expanded (every accordion row, tab, card back, hotspot label, scenario scene)
 * because paper can't be clicked. Static blocks print as they are.
 */

const H = ({ children, level: L = "h3" }: { children: ReactNode; level?: "h2" | "h3" | "h4" | "h5" }) => <L className="cf-print__h">{children}</L>;
const plain = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** A video inside an item, on paper: what it is, where it is online, and its words. */
function ItemVideo({ video }: { video?: InlineVideo }) {
  const t = useT();
  if (!video?.src) return null;
  return (
    <>
      <p className="cf-print__note">
        {t("video")}: <Said text={video.title || t("printUntitled")} />
        {video.source === "embed" ? <span className="cf-print__url"> ({video.src})</span> : ` ${t("printOnline")}`}
      </p>
      {video.transcript && <Rich html={video.transcript} className="cf-prose" />}
    </>
  );
}

function Items({ block, items, level }: { block: Block; level?: "h2" | "h3" | "h4" | "h5"; items: { id: string; title: string; body: string; video?: InlineVideo }[] }) {
  return (
    <Frame block={block}>
      <div className="cf-print__items">
        {items.map((it, i) => (
          <section key={it.id} className="cf-print__item">
            <H level={level}>
              {i + 1}. <Said text={it.title} />
            </H>
            <Rich html={it.body} className="cf-prose" />
            <ItemVideo video={it.video} />
          </section>
        ))}
      </div>
    </Frame>
  );
}

const Accordion = ({ block }: BlockProps<BlockOf<"accordion">>) => <Items block={block} items={block.content.items} level={block.content.headingLevel} />;
const Tabs = ({ block }: BlockProps<BlockOf<"tabs">>) => <Items block={block} items={block.content.items} />;

function Flashcards({ block }: BlockProps<BlockOf<"flashcards">>) {
  return (
    <Frame block={block}>
      <table className="cf-datatable cf-print__cards">
        <tbody>
          {block.content.items.map((c) => (
            <tr key={c.id}>
              <th scope="row">
                <Rich html={c.front.text ?? ""} as="span" />
              </th>
              <td>
                <Rich html={c.back.text ?? ""} as="span" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Frame>
  );
}

const Gallery = ({ block }: BlockProps<BlockOf<"gallery">>) => <GalleryBlock block={{ ...block, variant: block.variant === "carousel" ? "grid-2" : block.variant }} />;

function Check({ block }: BlockProps<BlockOf<"knowledge-check">>) {
  const t = useT();
  const c = block.content;
  return (
    <Frame block={block}>
      <div className="cf-print__question" data-surface="raised">
        <p className="cf-kc__eyebrow">{t("knowledgeCheck")}</p>
        {c.bankId ? <p>{t("printBankQuestion")}</p> : <QuestionBody q={c} />}
      </div>
    </Frame>
  );
}

/** A question as printed: the prompt and its options, no answer key. */
function QuestionBody({ q }: { q: Pick<BlockOf<"knowledge-check">["content"], "kind" | "question" | "choices" | "pairs" | "sequence"> & Partial<Pick<BlockOf<"knowledge-check">["content"], "regions" | "image" | "numeric" | "scale" | "minWords">> }) {
  const t = useT();
  return (
    <>
      <Rich html={q.question} className="cf-kc__question" />
      {(q.kind === "single" || q.kind === "multiple") && (
        <ul className="cf-print__choices" data-kind={q.kind}>
          {q.choices.map((ch) => (
            <li key={ch.id}>
              <Rich html={ch.text} as="span" />
            </li>
          ))}
        </ul>
      )}
      {q.kind === "fill-in" && <p className="cf-print__blank">{t("answer")} ______________________</p>}
      {q.kind === "matching" && (
        <>
          <ul className="cf-print__choices">
            {q.pairs.map((p) => (
              <li key={p.id}><Said text={p.prompt} /> → ______________</li>
            ))}
          </ul>
          <p className="cf-print__note">{t("printOptions")} <Said text={[...q.pairs].reverse().map((p) => p.match).join(" · ")} /></p>
        </>
      )}
      {q.kind === "hotspot" && q.image && (
        <>
          <img className="cf-kc__image" src={q.image.src} alt={q.image.alt} />
          <p className="cf-print__note">{t("printChoose")} <Said text={(q.regions ?? []).map((r) => r.label).join(" · ")} /></p>
        </>
      )}
      {q.kind === "numeric" && <p className="cf-print__blank">{t("answer")} ____________ <Said text={q.numeric?.unit} /></p>}
      {q.kind === "likert" && (
        <p className="cf-print__note">
          <Said text={q.scale?.low} /> {Array.from({ length: q.scale?.points ?? 5 }, (_, i) => `☐ ${i + 1}`).join("  ")} <Said text={q.scale?.high} />
        </p>
      )}
      {q.kind === "reflection" && <div className="cf-print__lines" aria-hidden />}
      {q.kind === "ordering" && (
        <ul className="cf-print__choices">
          {[...q.sequence].reverse().map((s) => (
            <li key={s.id}><Said text={s.text} /></li>
          ))}
        </ul>
      )}
    </>
  );
}

function Quote({ block }: BlockProps<BlockOf<"quote">>) {
  const quotes = [{ id: "first", text: block.content.text, name: block.content.name, role: block.content.role }, ...block.content.more];
  return (
    <Frame block={block}>
      {quotes.map((q) => (
        <figure key={q.id} className="cf-quote__figure cf-print__quote">
          <blockquote className="cf-quote__text">
            <Rich html={q.text} />
          </blockquote>
          {(q.name || q.role) && <figcaption className="cf-quote__by"><Words text={q.name} />{q.name && q.role && ", "}<Words text={q.role} /></figcaption>}
        </figure>
      ))}
    </Frame>
  );
}

function Hotspots({ block }: BlockProps<BlockOf<"labeled-graphic">>) {
  const { image, markers } = block.content;
  return (
    <Frame block={block}>
      <div className="cf-hotspots__stage">
        <img src={image.src} alt={image.alt} className="cf-hotspots__img" />
        {markers.map((m, i) => (
          <span key={m.id} className="cf-hotspot" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }} aria-hidden>
            {i + 1}
          </span>
        ))}
      </div>
      <ol className="cf-print__legend">
        {markers.map((m) => (
          <li key={m.id}>
            <strong><Said text={m.title} /></strong> <Rich html={m.body} as="span" />
            <ItemVideo video={m.video} />
          </li>
        ))}
      </ol>
    </Frame>
  );
}

function Sorting({ block }: BlockProps<BlockOf<"sorting">>) {
  const t = useT();
  const { instructions, categories, items } = block.content;
  return (
    <Frame block={block}>
      {instructions && <Rich html={instructions} className="cf-prose" />}
      <p className="cf-print__note">{t("printSort")} <Said text={items.map((i) => i.text).join(" · ")} /></p>
      <div className="cf-print__cats">
        {categories.map((c) => (
          <div key={c.id} className="cf-print__cat">
            <H><Said text={c.title} /></H>
            <p className="cf-print__blank">&nbsp;</p>
          </div>
        ))}
      </div>
    </Frame>
  );
}

function Scenario({ block }: BlockProps<BlockOf<"scenario">>) {
  const t = useT();
  const { title, scenes, variables, characters } = block.content;
  const num = new Map(scenes.map((s, i) => [s.id, i + 1]));
  const to = (id?: string) => (!id || id === "end" || !num.has(id) ? t("printEnd") : t("printScene", { n: num.get(id)! }));
  const varName = (id: string) => variables.find((v) => v.id === id)?.name ?? "?";
  const OPS = { gte: "≥", gt: ">", lte: "≤", lt: "<", eq: "=" } as const;
  return (
    <Frame block={block}>
      {(title || block.content.intro?.heading) && <H level={block.content.headingLevel}><Said text={block.content.intro?.heading || title} /></H>}
      {block.content.intro?.body && <Rich html={block.content.intro.body} />}
      {variables.length > 0 && <p className="cf-print__note">{t("printTracks")} <Said text={variables.map((v) => t("printStartsAt", { name: v.name, n: v.initial })).join(", ")} /></p>}
      <ol className="cf-print__scenes">
        {scenes.map((s) => {
          const who = characters.find((c) => c.id === s.characterId)?.name ?? s.character?.name;
          return (
            <li key={s.id} id={`scene-${block.id}-${s.id}`}>
              {who && <strong><Said text={who} />: </strong>}
              <Rich html={s.text} as="span" />
              {s.choices.length > 0 ? (
                <ul>
                  {s.choices.map((c) => (
                    <li key={c.id}>
                      “<Said text={c.text} />” → {to(c.next)}
                      {c.effects.length > 0 && <span> [<Said text={c.effects.map((e) => `${varName(e.variableId)} ${e.op === "set" ? "=" : e.value >= 0 ? "+" : ""}${e.value}`).join(", ")} />]</span>}
                      {c.feedback && <em> ({plain(c.feedback)})</em>}
                    </li>
                  ))}
                </ul>
              ) : s.routes.length || s.next ? (
                <ul>
                  {s.routes.map((r) => (
                    <li key={r.id}>
                      {t("printIf")} <Said text={varName(r.variableId)} /> {OPS[r.op]} {r.value} → {to(r.next)}
                    </li>
                  ))}
                  {s.next && <li>{t("printOtherwise")} {to(s.next)}</li>}
                </ul>
              ) : (
                <p className="cf-print__note">{t("printEnding")}.</p>
              )}
            </li>
          );
        })}
      </ol>
    </Frame>
  );
}

function MediaNote({ block, kind, title, transcript, href, online }: { block: Block; kind: LabelKey; title: string; transcript?: string; href?: string; online?: boolean }) {
  const t = useT();
  return (
    <Frame block={block}>
      <div className="cf-print__media" data-surface="subtle">
        <p>
          <strong>{t(kind)}:</strong> <Said text={title || t("printUntitled")} />
          {online && ` ${t("printOnline")}`}
          {href && <span className="cf-print__url"> ({href})</span>}
        </p>
        {transcript && <Rich html={transcript} className="cf-prose" />}
      </div>
    </Frame>
  );
}
const Audio = ({ block }: BlockProps<BlockOf<"audio">>) => <MediaNote block={block} kind="audio" title={block.content.title} transcript={block.content.transcript} />;
const Video = ({ block }: BlockProps<BlockOf<"video">>) => <MediaNote block={block} kind="video" title={block.content.title || plainWords(block.content.caption)} transcript={block.content.transcript} href={block.content.source === "embed" ? block.content.src : undefined} />;
const Embed = ({ block }: BlockProps<BlockOf<"embed">>) => <MediaNote block={block} kind="embeddedContent" title={block.content.title} href={block.content.url} />;
const Storyline = ({ block }: BlockProps<BlockOf<"storyline">>) => <MediaNote block={block} kind="interactiveActivity" title={block.content.title || block.content.package.name} online />;
const CodeBlock = ({ block }: BlockProps<BlockOf<"code-block">>) => <MediaNote block={block} kind="interactiveActivity" title={block.content.title} online />;

const BeforeAfter = ({ block }: BlockProps<BlockOf<"before-after">>) => {
  const c = block.content;
  return (
    <Frame block={block}>
      <div className="cf-print__pair">
        {([[c.before, c.beforeLabel], [c.after, c.afterLabel]] as const).map(([m, label]) => (
          <figure key={label}>
            <img src={m.src} alt={m.alt} />
            <figcaption className="cf-print__note"><Said text={label} /></figcaption>
          </figure>
        ))}
      </div>
      {c.caption && <p className="cf-print__note"><Words text={c.caption} /></p>}
    </Frame>
  );
};

const InteractiveVideo = ({ block }: BlockProps<BlockOf<"interactive-video">>) => {
  const c = block.content;
  const t = useT();
  const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  return (
    <Frame block={block}>
      <div className="cf-print__media" data-surface="raised">
        <p>
          <strong>{t("printInteractiveVideo")}</strong> <Said text={c.title || t("printUntitled")} /> {t("printOnline")}
        </p>
        {c.chapters.length > 0 && <p className="cf-print__note">{t("printChapters")} <Said text={[...c.chapters].sort((a, b) => a.time - b.time).map((ch) => `${clock(ch.time)} ${ch.title}`).join(" · ")} /></p>}
        {c.questions.map((q, i) => (
          <div key={q.id} className="cf-print__question">
            <p className="cf-print__note">
              {t("questionNumber", { n: i + 1 })} ({t("at", { time: clock(q.time) })})
            </p>
            <QuestionBody q={q} />
          </div>
        ))}
        {c.transcript && <Rich html={c.transcript} className="cf-prose" />}
      </div>
    </Frame>
  );
};

/** A canvas on paper: every element in reading order, including the ones learners reveal (marked), without the layout. */
const Canvas = ({ block }: BlockProps<BlockOf<"canvas">>) => {
  const c = block.content;
  const t = useT();
  const shown = (html: string) => html.replace(/\{\{\s*([^}]+?)\s*\}\}/g, "…");
  return (
    <Frame block={block}>
      <div className="cf-print__media" data-surface="raised">
        <p>
          <strong>{t("printInteractive")}</strong> <Said text={c.title || t("interactiveCanvas")} /> {t("printFullyOnline")}
        </p>
        {canvasReadingOrder(c).map((e) => {
          const note = e.hidden ? <p className="cf-print__note">{t("printRevealed")}</p> : null;
          if (e.kind === "image" && e.image) return <figure key={e.id}>{note}<img src={e.image.src} alt={e.image.decorative ? "" : e.image.alt} /></figure>;
          if (e.kind === "button") return <p key={e.id} className="cf-print__note">{t("printButton")} <Said text={plain(e.text) || e.label} /></p>;
          if (e.kind === "icon" || !plain(e.text)) return null;
          return <div key={e.id}>{note}<Rich html={shown(e.text)} className="cf-prose" /></div>;
        })}
      </div>
    </Frame>
  );
};

export const PRINT_COMPONENTS: Partial<Record<BlockType, ComponentType<BlockProps<never>>>> = {
  accordion: Accordion,
  tabs: Tabs,
  flashcards: Flashcards,
  gallery: Gallery,
  "knowledge-check": Check,
  quote: Quote,
  "labeled-graphic": Hotspots,
  sorting: Sorting,
  scenario: Scenario,
  audio: Audio,
  video: Video,
  embed: Embed,
  storyline: Storyline,
  "code-block": CodeBlock,
  "before-after": BeforeAfter,
  "interactive-video": InteractiveVideo,
  canvas: Canvas,
} as never;

/** A quiz lesson on paper: its questions, numbered. */
export function PrintQuiz({ lesson }: { lesson: Lesson }) {
  const t = useT();
  const quiz = lesson.quiz;
  if (!quiz) return null;
  return (
    <section className="cf-print__quiz">
      <p className="cf-print__note">
        {t("printQuizSummary", { n: quiz.questions.length + quiz.draws.reduce((n, d) => n + d.count, 0), pass: quiz.passingScore })}
        {quiz.draws.length ? t("printRandom") : ""}
      </p>
      <ol className="cf-print__questions">
        {quiz.questions.map((q) => (
          <li key={q.id} className="cf-print__question" data-surface="raised">
            <QuestionBody q={q} />
          </li>
        ))}
      </ol>
    </section>
  );
}
