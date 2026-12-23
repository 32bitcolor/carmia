/**
 * A Rise block's own settings (its Format and Style panels) on the Carmia block it became. Names and values are
 * Rise's, read from an export with every one of them changed (2026-12-23), and its player's code for the sizes.
 * Only what an author changed is in an export, so nothing here touches a block left as Rise made it.
 */
type Settings = Record<string, unknown>;
type Out = { type: string; variant?: string; style?: Record<string, unknown>; content?: Record<string, unknown> };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : undefined);
const px = (v: unknown, max: number, min = 0) => {
  const n = num(v);
  return n === undefined ? undefined : Math.round(Math.min(max, Math.max(min, n)));
};
/** Rise keeps some S, M and L choices as numbers. */
const among = (v: unknown, m: number[], l: number[]) => {
  const n = num(v);
  return n === undefined ? undefined : l.includes(n) ? "L" : m.includes(n) ? "M" : "S";
};
const NOTE_SIZE: Record<string, string> = { med: "M", lg: "L" };
const REVEAL: Record<string, string> = { all: "all", incorrect: "selected", selected: "selected", none: "none" };

export function applyRiseSettings(riseVariant: string, s: Settings | undefined, items: Settings[], out: Out) {
  if (!s) return;
  const c = (out.content ??= {});
  const style = (out.style ??= {});
  /** Set what has a value; leave the rest to the block's defaults. */
  const put = (to: Record<string, unknown>, o: Record<string, unknown>) => Object.entries(o).forEach(([k, v]) => v !== undefined && (to[k] = v));
  const off = (k: string) => (s[k] === false ? false : undefined);

  put(style, { plainCards: s.cardMode === "TRANSPARENT" || undefined, cornerRadius: px(s.cornerRadius ?? s.mediaCornerRadius, 100) });
  const level = num(s.headingLevel);
  // A timeline's setting is a pair (the date's level, then the title's below it).
  const headingLevel = level && level >= 2 && level <= 5 ? `h${riseVariant === "timeline" ? Math.min(5, level + 1) : level}` : undefined;

  switch (out.type) {
    case "statement":
      put(c, { divider: off("divider"), dividerSize: among(s.dividerSize, [20, 78], [32, 120]), dividerSpacing: among(s.dividerPadding, [4.8], [5.6]) });
      break;
    case "note":
      put(c, { size: NOTE_SIZE[String(s.noteSize)], color: hex(s.noteColor), iconColor: hex(s.noteIconColor), hideIcon: s.noteIcon === false || undefined });
      break;
    case "quote": {
      const pad = among(s.quotePadding, [4], [6]);
      put(c, {
        imageSize: among(s.avatarSize, riseVariant === "c" ? [9.6, 12, 14.8] : [9.6, 10, 12, 14.8], [16, 18.6]),
        spacing: pad === "S" ? undefined : pad,
        divider: off("divider"),
        dividerSize: among(s.dividerSize, [76], [92]),
        mark: off("quoteIcon"),
        ...(out.variant === "carousel" && { border: s.showBorder !== false }),
      });
      if (out.variant === "on-image") {
        const wash = (items[0]?.background as { media?: { image?: { overlayColor?: string; overlayOpacity?: unknown } } } | undefined)?.media?.image;
        const strength = num(wash?.overlayOpacity);
        put(c, { align: ["left", "center", "right"].includes(String(s.quoteAlignment)) ? s.quoteAlignment : undefined, overlay: wash?.overlayColor === "light" ? "light" : undefined, overlayOpacity: strength === undefined ? undefined : Math.min(0.95, strength > 1 ? strength / 100 : strength) });
      }
      break;
    }
    case "list": {
      const n = num(s.bulletPadding);
      put(c, { indent: n !== undefined && n >= 9 ? "L" : undefined, spacing: px(s.itemSpacing, 100), color: hex(s.listItemColor) });
      break;
    }
    case "button":
      put(c, {
        align: ({ left: "start", center: "center", right: "end" } as Record<string, string>)[String(s.buttonAlignment)],
        color: hex(s.buttonColor) ?? hex(items[0]?.buttonColor),
        radius: px(s.buttonRadius, 60),
        // Rise counts these in tens of pixels.
        width: num(s.buttonWidth) === undefined ? undefined : px(num(s.buttonWidth)! * 10, 760, 80),
        spacing: num(s.buttonSpacing) === undefined ? undefined : px(num(s.buttonSpacing)! * 10, 100),
      });
      if (s.buttonShowDescription === false) {
        delete c.heading;
        delete c.body;
        for (const b of (c.items ?? []) as Record<string, unknown>[]) (delete b.heading, delete b.body);
      }
      break;
    case "continue": {
      const w = num(s.continueWidth);
      put(c, { color: hex(s.continueColor) ?? hex(items[0]?.buttonColor), radius: px(s.continueRadius, 60), ...(w !== undefined && (w >= 76 ? { fullWidth: true } : { width: px(w * 10, 1000, 100) })), requireAll: items[0]?.type === "completeAll" || undefined });
      break;
    }
    case "knowledge-check": {
      const n = num(s.retryCount);
      const colors = { ...(hex(s.correctAnswerColor) && { correct: hex(s.correctAnswerColor) }), ...(hex(s.incorrectAnswerColor) && { incorrect: hex(s.incorrectAnswerColor) }) };
      put(c, { requireCorrect: s.requireCorrectAnswer === true || undefined, allowRetry: n === 0 ? false : undefined, retries: n && n > 0 ? Math.min(10, n) : undefined, answerReveal: REVEAL[String(s.revealAnswers)], colors: Object.keys(colors).length ? colors : undefined });
      break;
    }
    case "table": {
      // Rise can fade the header's color into the page behind it.
      const color = hex(s.headerColor), a = Math.min(1, (num(s.headerColorOpacity) ?? 100) / 100);
      put(c, { cellPadding: among(s.cellPadding, [1.5], [3]) === "M" ? undefined : among(s.cellPadding, [1.5], [3]), headerColor: color && `#${[1, 3, 5].map((i) => Math.round(parseInt(color.slice(i, i + 2), 16) * a + 255 * (1 - a)).toString(16).padStart(2, "0")).join("")}` });
      break;
    }
    case "image":
      // Black is what both start with.
      if (out.variant === "text-on-image") put(c, { overlayColor: hex(s.opacityColor) === "#000000" ? undefined : hex(s.opacityColor) });
      break;
    case "code-snippet":
      put(c, { background: hex(s.snippetBackgroundColor), wrap: s.wrapWords === true || undefined });
      break;
    case "divider":
      if (out.variant === "numbered" && s.restartNumbering === true) c.number = Math.max(1, Math.round(num(s.restartNumberingValue) ?? 1));
      break;
    case "accordion":
      put(c, { headingLevel, allowMultiple: s.accordionBehavior === "onlyOne" ? undefined : true });
      break;
    case "process":
      put(c, { headingLevel, stepCount: off("showStepLabel"), stepLabel: typeof s.stepLabel === "string" && s.stepLabel.replace(/<[^>]*>/g, "").trim() ? s.stepLabel.replace(/<[^>]*>/g, "").trim().slice(0, 40) : undefined });
      break;
    case "labeled-graphic":
    case "scenario":
    case "chart":
      put(c, { headingLevel });
      break;
    case "gallery":
      put(c, { lightbox: off("zoomOnClick") });
      break;
    case "flashcards":
      put(c, { hint: off("showHint"), cardSize: ({ 1: "small", 2: "large" } as Record<string, string>)[String(s.flashcardSize)] });
      break;
    case "video":
    case "audio":
      put(c, { preventSkip: s.forwardSeekRestricted === true || undefined });
      break;
  }
}
