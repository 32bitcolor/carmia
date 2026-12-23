import { Block, starterBlock, type BlockType } from "@carmia/schema";
import { describe, expect, it } from "vitest";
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
    expect(apply("accordion", { accordionBehavior: "onlyOne", headingLevel: 5 })).toEqual({ headingLevel: "h5" });
    expect(apply("accordion", {})).toEqual({ allowMultiple: true }); // Rise's own default
    expect(apply("process", { headingLevel: 4 }, { rise: "timeline", variant: "timeline" })).toEqual({ headingLevel: "h5" });
    expect(apply("audio", { forwardSeekRestricted: true })).toEqual({ preventSkip: true });
    expect(apply("gallery", { zoomOnClick: false })).toEqual({ lightbox: false });
    expect(apply("flashcards", { flashcardSize: "1" })).toEqual({ cardSize: "small" });
  });
  it("ignores what isn't a value", () => {
    expect(apply("button", { buttonWidth: null, buttonColor: "red", buttonRadius: "x", buttonSpacing: 9999 })).toEqual({ spacing: 100 });
  });
});
