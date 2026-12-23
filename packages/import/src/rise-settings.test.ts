import { Block, Course, starterBlock, type BlockType } from "@carmia/schema";
import { describe, expect, it } from "vitest";
import { convertRise } from "./rise.ts";
import { applyRiseSettings } from "./rise-settings.ts";

/** What a block became, with only the settings that changed. */
function apply(type: BlockType, settings: object, { variant, rise = "", items = [] }: { variant?: string; rise?: string; items?: Record<string, unknown>[] } = {}) {
  const before = { ...starterBlock(type), style: {}, id: "b", ...(variant && { variant }) } as { type: string; content: Record<string, unknown>; style?: Record<string, unknown> };
  const out = structuredClone(before);
  applyRiseSettings(rise, settings as Record<string, unknown>, items, out);
  // Whatever comes out is a block this version of Carmia takes.
  expect(Block.safeParse(out).error?.issues ?? []).toEqual([]);
  const changed = Object.fromEntries(Object.entries(out.content).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before.content[k])));
  return { ...changed, ...(out.style && Object.keys(out.style).length && { style: out.style }) };
}

// Names and values as Rise writes them (an export of 2026-12-23 with every setting changed).
describe("a Rise block's settings", () => {
  it("statement, note and list", () => {
    expect(apply("statement", { divider: true, dividerSize: 120, dividerPadding: 5.6, statementWidth: 92 })).toEqual({ dividerSize: "L", dividerSpacing: "L" });
    expect(apply("statement", { divider: false })).toEqual({ divider: false });
    expect(apply("note", { noteIcon: true, noteSize: "lg", noteIconColor: "#558800", cornerRadius: 10 })).toEqual({ size: "L", iconColor: "#558800", style: { cornerRadius: 10 } });
    expect(apply("list", { bulletPadding: 10, itemSpacing: 24, listItemColor: "#AA1177" })).toEqual({ indent: "L", spacing: 24, color: "#aa1177" });
  });
  it("quotes", () => {
    expect(apply("quote", { avatarSize: 16, quotePadding: 6, dividerSize: 52, quoteIcon: false }, { variant: "centered", rise: "a" })).toEqual({ imageSize: "L", spacing: "L", dividerSize: "S", mark: false });
    // Rise's portrait layout counts its sizes differently: 10 is its small one.
    expect(apply("quote", { avatarSize: 10 }, { variant: "portrait", rise: "c" })).toEqual({ imageSize: "S" });
    expect(apply("quote", { quoteAlignment: "center" }, { variant: "on-image", rise: "background", items: [{ background: { media: { image: { overlayColor: "light", overlayOpacity: 80 } } } }] })).toEqual({ align: "center", overlay: "light", overlayOpacity: 0.8 });
    expect(apply("quote", { cardMode: "TRANSPARENT", showBorder: false }, { variant: "carousel", rise: "carousel" })).toEqual({ border: false, style: { plainCards: true } });
  });
  it("buttons and Continue", () => {
    expect(apply("button", { buttonWidth: 28, buttonSpacing: 5, buttonAlignment: "left", buttonRadius: 6, buttonColor: "#2255CC" })).toEqual({ align: "start", width: 280, spacing: 50, radius: 6, color: "#2255cc" });
    expect(apply("continue", { continueWidth: 92 }, { items: [{ type: "completeAll" }] })).toEqual({ fullWidth: true, requireAll: true });
    expect(apply("continue", { continueWidth: 30, continueRadius: 4, continueColor: "brand" })).toEqual({ width: 300, radius: 4 });
  });
  it("knowledge checks, headings and players", () => {
    expect(apply("knowledge-check", { retryCount: 3, revealAnswers: "incorrect", incorrectAnswerColor: "#aa1177" })).toEqual({ retries: 3, answerReveal: "selected", colors: { incorrect: "#aa1177" } });
    expect(apply("knowledge-check", { retryCount: 0, revealAnswers: "none" })).toEqual({ allowRetry: false, answerReveal: "none" });
    expect(apply("knowledge-check", { retryCount: -1 })).toEqual({});
    expect(apply("knowledge-check", { requireCorrectAnswer: true })).toEqual({ requireCorrect: true });
    expect(apply("accordion", { accordionBehavior: "onlyOne", headingLevel: 5 })).toEqual({ headingLevel: "h5" });
    expect(apply("accordion", {})).toEqual({ allowMultiple: true }); // Rise's own default
    expect(apply("process", { headingLevel: 4 }, { rise: "timeline", variant: "timeline" })).toEqual({ headingLevel: "h5" });
    expect(apply("audio", { forwardSeekRestricted: true })).toEqual({ preventSkip: true });
    expect(apply("gallery", { zoomOnClick: false })).toEqual({ lightbox: false });
    expect(apply("flashcards", { flashcardSize: "1" })).toEqual({ cardSize: "small" });
  });
  it("tables, code, washes, steps and dividers", () => {
    expect(apply("table", { cellPadding: 3, headerColor: "#204060", headerColorOpacity: 50 })).toEqual({ cellPadding: "L", headerColor: "#90a0b0" });
    expect(apply("table", { cellPadding: 1.5 })).toEqual({});
    expect(apply("code-snippet", { snippetBackgroundColor: "#FAFAFA", wrapWords: true })).toEqual({ background: "#fafafa", wrap: true });
    expect(apply("image", { opacityColor: "#000000" }, { variant: "text-on-image" })).toEqual({});
    expect(apply("image", { opacityColor: "#FFCC00" }, { variant: "text-on-image" })).toEqual({ overlayColor: "#ffcc00" });
    expect(apply("process", { showStepLabel: false, stepLabel: "<p>Phase</p>" }, { variant: "slides" })).toEqual({ stepCount: false, stepLabel: "Phase" });
    expect(apply("divider", { restartNumbering: true }, { variant: "numbered" })).toEqual({ number: 1 });
    expect(apply("divider", { restartNumbering: true, restartNumberingValue: 4 }, { variant: "numbered" })).toEqual({ number: 4 });
    expect(apply("divider", { restartNumbering: false }, { variant: "numbered" })).toEqual({});
    expect(apply("flashcards", { showHint: false })).toEqual({ hint: false });
  });
  it("ignores what isn't a value", () => {
    expect(apply("button", { buttonWidth: null, buttonColor: "red", buttonRadius: "x", buttonSpacing: 9999 })).toEqual({ spacing: 100 });
  });
});

describe("what a Rise block's items carry", () => {
  const image = (o: object = {}) => ({ image: { key: "a.jpg", ...o } });
  const convert = (items: object[]) =>
    Course.parse(
      convertRise({
        course: {
          id: "c",
          title: "C",
          lessons: [
            { id: "riseLessonOne", title: "One", type: "blocks", items },
            { id: "riseLessonTwo", title: "Two", type: "blocks", items: [{ id: "riseBlockX", type: "text", family: "text", variant: "paragraph", items: [{ id: "p", paragraph: "<p>Hi</p>" }] }] },
          ],
        },
      } as unknown as Parameters<typeof convertRise>[0]).course,
    );
  it("links on pictures and buttons, to lessons too", () => {
    const c = convert([
      { id: "g", type: "image", family: "gallery", variant: "two column", items: [{ id: "1", media: image({ alt: "A cat", link: { type: "url", destination: "https://example.com/a" } }) }, { id: "2", media: image({ link: { type: "lesson", destination: "riseLessonTwo" } }) }, { id: "3", media: image({ link: { type: "block", destination: "riseBlockX" } }) }, { id: "4", media: image({ link: { type: "lesson", destination: "gone" } }) }] },
      { id: "b", type: "interactive", family: "buttons", variant: "button", items: [{ id: "1", label: "Next", type: "lesson", destination: "riseLessonTwo" }] },
    ]);
    const two = { kind: "lesson", lessonId: c.lessons[1]!.id };
    const [gallery, button] = c.lessons[0]!.blocks as unknown as { content: { items: { link?: object; action?: object; image: { alt: string } }[] } }[];
    expect(gallery!.content.items.map((x) => x.link)).toEqual([{ kind: "url", url: "https://example.com/a" }, two, two, undefined]);
    expect(gallery!.content.items[0]!.image.alt).toBe("A cat");
    expect(button!.content.items[0]!.action).toEqual(two);
  });
  it("where pictures sit, markers, columns and axes", () => {
    const at = (align?: string, fillWidth?: boolean) => ({ id: `${align}${fillWidth}`, title: "T", description: "<p>x</p>", media: image({ ...(align && { align }), ...(fillWidth !== undefined && { fillWidth }) }) });
    const [acc, map, cols, chart] = convert([
      { id: "a", type: "interactive", family: "interactive", variant: "accordion", items: [at("center", false), at("left", true), at()] },
      { id: "m", type: "interactive", family: "interactive-fullscreen", variant: "labeledgraphic", media: image(), items: [{ id: "1", x: 1, y: 1, title: "A", icon: "18", cardPosition: "right" }, { id: "2", x: 1, y: 1, title: "B", icon: "09" }, { id: "3", x: 1, y: 1, title: "C", icon: "26" }] },
      { id: "t", type: "text", family: "text", variant: "two column", settings: { images: true }, items: [{ id: "1", paragraph: "<p>a</p>", media: image() }, { id: "2", paragraph: "<p>b</p>" }] },
      { id: "c", type: "chart", family: "chart", variant: "bar", itemsLabel: "Month", valuesLabel: "Tickets", items: [{ id: "1", type: "May", value: "4" }] },
    ]).lessons[0]!.blocks as unknown as { content: Record<string, unknown> }[];
    expect((acc!.content.items as { imageAlign?: string }[]).map((x) => x.imageAlign)).toEqual(["center", "full", undefined]);
    expect((map!.content.markers as { mark?: string; icon?: string; side?: string }[]).map((x) => [x.mark, x.icon, x.side])).toEqual([["2", undefined, "right"], [undefined, "arrow-left", undefined], ["0", undefined, undefined]]);
    expect((cols!.content.columnImages as { image?: object }[]).map((x) => !!x.image)).toEqual([true, false]);
    expect([chart!.content.categoryLabel, chart!.content.valueLabel]).toEqual(["Month", "Tickets"]);
  });
  it("scenes: background, narration, who's speaking, and the expression with each feedback", () => {
    const poses = { neutral: { key: "n.png" }, happy: { key: "h.png" }, disappointed: { key: "d.png" } };
    const c = convert([
      {
        id: "s", type: "interactive", family: "interactive-fullscreen", variant: "scenario", settings: { audioPosition: "top" },
        items: [{
          id: "one", title: "Scene 1", blurBackground: false, background: { media: image() }, character: { id: "x", name: "Ana", poses },
          slides: [
            { id: "a", type: "text", title: "Start", description: "<p>Monday.</p>", emotion: "neutral", hasCharacter: true, goTo: "next", responses: [], media: { audio: { key: "a.mp3", transcript: "Monday." } } },
            { id: "b", type: "dialogue", description: "<p>Hi</p>", emotion: "neutral", hasCharacter: true, responses: [{ id: "r", action: "continue", goTo: "end", emotion: "happy", feedback: "<p>Yes</p>", description: "<p>Good</p>" }, { id: "q", action: "tryAgain", emotion: "disappointed", feedback: "<p>No</p>", description: "<p>Bad</p>" }] },
          ],
        }],
      },
    ]).lessons[0]!.blocks[0]!;
    type Sc = { id: string; blur: boolean; speaking: boolean; narration?: { src: string; position: string }; choices: { emotion?: string; next: string }[] };
    const [a, b] = (c.content as unknown as { scenes: Sc[] }).scenes;
    expect([a!.blur, a!.speaking, b!.speaking]).toEqual([false, false, true]);
    expect(a!.narration).toMatchObject({ src: expect.stringContaining("a.mp3"), position: "top" });
    expect(b!.choices.map((x) => x.emotion)).toEqual(["happy", "disappointed"]);
    expect(b!.choices[1]!.next).toBe(b!.id);
  });
});
