import type { ColorRole } from "./colors.ts";
import { normalizeColor } from "./colors.ts";
import { parseCss, parseTailwindConfig } from "./css.ts";
import { emptyDraft, mergeDrafts, type Draft } from "./draft.ts";
import { fallbackOf } from "./fonts.ts";
import { parseTokens } from "./tokens.ts";

/** A file from a skill package / design-system folder: text, or bytes for binaries. */
export type PackageFiles = Record<string, string | Uint8Array>;

const COLOR_RE = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^)]*\)/gi;
const IMAGE_RE = /\.(svg|png|jpe?g|webp|gif|avif)$/i;
const FONT_RE = /\.(woff2?|ttf|otf)$/i;

const strip = (s: string) =>
  s
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*|__|\*|_(?=\S)|(?<=\S)_/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")
    .replace(/^>\s*/, "")
    .trim();

type Section = "voice" | "do" | "dont" | "dosdonts" | "imagery" | "colors" | "type" | "logo" | null;
function sectionOf(heading: string): Section {
  const h = heading.toLowerCase();
  if (/do'?s?\s*(and|&|\/)\s*don'?t/.test(h)) return "dosdonts";
  if (/\b(don'?ts?|avoid|never|misuse|incorrect|what not)\b/.test(h)) return "dont";
  if (/^(do'?s|dos|do\b)|best practice|always/.test(h)) return "do";
  if (/voice|tone|personality|writing|messaging|copy|language/.test(h)) return "voice";
  if (/imagery|photo|illustration|image|visual style|iconography/.test(h)) return "imagery";
  if (/colou?r|palette/.test(h)) return "colors";
  if (/typ(e|ography|eface)|font/.test(h)) return "type";
  if (/logo|wordmark/.test(h)) return "logo";
  return null;
}

const STOP = new Set(["use", "the", "for", "and", "with", "our", "all", "body", "text", "headings", "heading", "font", "fonts", "typeface", "primary", "secondary", "regular", "bold", "medium", "light", "weight", "size", "none", "default", "system", "sans", "serif", "sans-serif", "monospace", "fallback", "family", "copy", "titles", "display"]);

/** "Poppins (with Arial fallback)" / "Mulish, sans-serif" / "Söhne Breit – headlines" → "Poppins". */
function fontName(raw: string): string | null {
  const s = strip(raw).replace(/^["']|["']$/g, "");
  const name = s.split(/\s*(?:\(|,|;|\.\s|\s[–—-]\s|\swith\s|\sfor\s|\sat\s|\sin\s|\s\/\s|\sor\s|\s\|\s)/)[0]!.replace(/["'.]/g, "").trim();
  const words = name.split(/\s+/);
  if (!name || words.length > 4 || name.length > 40 || name.length < 3) return null;
  if (!/^[A-Z0-9]/.test(name) || STOP.has(name.toLowerCase()) || STOP.has(words[0]!.toLowerCase())) return null;
  if (/^(\d|#)|https?:/.test(name)) return null;
  return name;
}

const WEIGHTS: Record<string, number> = { thin: 100, extralight: 200, light: 300, regular: 400, book: 400, medium: 500, semibold: 600, demibold: 600, bold: 700, extrabold: 800, heavy: 800, black: 900 };
const weightIn = (s: string) => {
  const m = s.toLowerCase().replace(/[\s-]/g, "").match(/\b([1-9]00)\b|(extralight|semibold|demibold|extrabold|thin|light|regular|book|medium|bold|heavy|black)/);
  return m ? (m[1] ? Number(m[1]) : WEIGHTS[m[2]!]) : undefined;
};

/** The generic family a typography line implies ("Lora (with Georgia fallback)" → serif). */
function fallbackHint(line: string, family: string) {
  const l = line.toLowerCase().replace(family.toLowerCase(), "");
  if (/\bmono(space)?\b|courier|consolas/.test(l)) return "mono" as const;
  if (/(?<!sans[- ])\bserif\b|georgia|times|garamond/.test(l)) return "serif" as const;
  if (/sans|arial|helvetica|system-ui/.test(l)) return "sans" as const;
  return fallbackOf(family);
}

/** Brand name from a title like "# Acme Brand Guidelines" or a description "Applies Acme's official brand…". */
function brandName(title: string | undefined, description: string | undefined, frontName: string | undefined): string | undefined {
  const t = title?.replace(/\b(brand|design|style|styling|visual identity|identity|guidelines?|guide|system|skill|kit|standards?|book|manual)\b/gi, "").replace(/[–—:|-]+\s*$/, "").trim();
  if (t && t.length >= 2 && t.length <= 40) return t;
  const m = description?.match(/\b([A-Z][\w&.-]*(?:\s[A-Z][\w&.-]*){0,2})['’]s\b/);
  if (m) return m[1];
  return frontName?.replace(/[-_](brand|guidelines?|design|style|skill)\b/gi, "").replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()) || undefined;
}

/**
 * Read a markdown brand document: colors with their role from the line and
 * heading around them, typefaces from typography lines, and voice / do / don't
 * / imagery guidance from their sections. Fenced code goes through the CSS
 * and token parsers.
 */
export function parseMarkdown(md: string, origin = "SKILL.md", weight = 1): Draft {
  const d = emptyDraft("skill", origin);
  let text = md.replace(/\r\n/g, "\n");
  const front = text.match(/^---\n([\s\S]*?)\n---\n/);
  let frontName: string | undefined;
  if (front) {
    frontName = front[1]!.match(/^name:\s*(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
    const desc = front[1]!.match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
    if (desc) d.description = desc;
    text = text.slice(front[0].length);
  }

  // Code fences → structured parsers.
  text = text.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang: string, code: string) => {
    if (/json/i.test(lang) || /^\s*[{[]/.test(code)) mergeDrafts(d, parseTokens(code, `${origin} (code)`));
    else if (/--[\w-]+\s*:|@theme|font-family/.test(code)) mergeDrafts(d, parseCss(code, `${origin} (code)`));
    else if (/colors\s*:|fontFamily\s*:/.test(code)) mergeDrafts(d, parseTailwindConfig(code, `${origin} (code)`));
    return "\n";
  });
  d.notes = d.notes.filter((n) => !n.includes("(code)"));

  const title = text.match(/^#\s+(.+)$/m)?.[1];
  const name = brandName(title ? strip(title) : undefined, d.description, frontName);
  if (name) d.name = name;

  const headings: { level: number; text: string }[] = [];
  let tableHeader = "";
  let colorIndex = 0;
  const voice: string[] = [];
  const imagery: string[] = [];
  const section = () => {
    for (let i = headings.length - 1; i >= 0; i--) {
      const s = sectionOf(headings[i]!.text);
      if (s) return s;
    }
    return null;
  };

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trimEnd();
    const h = line.match(/^(#{1,6})\s+(.+)$/);
    if (h) {
      const level = h[1]!.length;
      while (headings.length && headings[headings.length - 1]!.level >= level) headings.pop();
      headings.push({ level, text: strip(h[2]!) });
      tableHeader = "";
      continue;
    }
    if (!line.trim()) continue;
    const isTable = /^\s*\|/.test(line);
    if (isTable && /^\s*\|[\s:|-]+\|\s*$/.test(line)) continue; // separator row
    const cells = isTable ? line.split("|").slice(1, -1).map((c) => strip(c)) : [];
    if (isTable && !tableHeader && !COLOR_RE.test(line)) {
      tableHeader = cells.join(" ");
      COLOR_RE.lastIndex = 0;
      continue;
    }
    COLOR_RE.lastIndex = 0;
    const plain = strip(line);
    const where = headings.map((x) => x.text).join(" › ");
    const sec = section();

    // Guidance lines may mention colors ("Don't use pure black (#000000)"): they stay guidance.
    const guidanceMark = /^(✅|✓|✔|👍|❌|✗|✘|🚫|👎|do:|don'?t\b|avoid\b|never\b)/i.test(plain) || sec === "do" || sec === "dont" || sec === "dosdonts" || sec === "voice";

    // Colors, named by the words just before each value.
    const found = guidanceMark ? [] : [...line.matchAll(COLOR_RE)];
    if (found.length) {
      for (const f of found) {
        const hex = normalizeColor(f[0]);
        if (!hex) continue;
        let label = "";
        if (isTable) label = cells.find((c) => c && !c.match(COLOR_RE) && !/^(rgb|hsl|cmyk|pantone)/i.test(c)) ?? "";
        else label = strip(line.slice(0, f.index)).replace(/[:=–—-]\s*$/, "").replace(/\(\s*$/, "").trim().split(/[,;]/).pop()!.trim();
        if (!label) {
          // "#d97757 – Orange, primary accent"
          label = strip(line.slice((f.index ?? 0) + f[0].length)).replace(/^[\s:=–—)(-]+/, "").split(/[,;.(]/)[0]!.trim();
        }
        label = label.replace(/^(hex|color|colour)\s*/i, "").slice(0, 40); // brand files may use UK "colour"
        const ctx = `${plain} ${isTable ? tableHeader : ""} ${where}`;
        const role: ColorRole | undefined = /\b(primary|main brand|brand colou?r)\b/i.test(label) ? "primary" : undefined;
        d.colors.push({ value: hex, ...(label && { name: label }), context: ctx, weight: weight * (1 + 1 / (++colorIndex + 1)), ...(role && { role }) });
      }
      continue;
    }

    // Typefaces.
    const typeLine = sec === "type" || /\b(font|typeface|typography)\b/i.test(plain);
    if (typeLine) {
      let candidate: string | null = null;
      let label = "";
      if (isTable && cells.length >= 2) {
        label = cells[0]!;
        candidate = cells.slice(1).map(fontName).find(Boolean) ?? fontName(cells[0]!);
      } else {
        const i = plain.indexOf(":");
        if (i > 0) {
          label = plain.slice(0, i);
          candidate = fontName(plain.slice(i + 1));
        } else {
          const m = plain.match(/^(?:use\s+)?([A-Z][\w-]*(?:\s[A-Z][\w-]*){0,2})\s+(?:for|in)\s+(.+)$/);
          if (m) (candidate = fontName(m[1]!)), (label = m[2]!);
        }
      }
      if (candidate) {
        const ctx = `${label} ${plain}`;
        const role = /head|title|display|h[1-3]\b|headline/i.test(label || ctx) ? "heading" : /body|text|paragraph|copy|base|ui|interface/i.test(label || ctx) ? "body" : undefined;
        d.fonts.push({ family: candidate, ...(role && { role }), fallback: fallbackHint(plain, candidate), ...(role === "heading" && weightIn(plain) && { weight: weightIn(plain) }), score: 4 * weight });
        continue;
      }
    }

    // Guidance.
    const bullet = /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
    const mark = plain.match(/^(✅|✓|✔|👍|do:|do\b(?!n))\s*/i) ? "do" : plain.match(/^(❌|✗|✘|🚫|👎|don'?t:?|avoid:?|never)\s*/i) ? "dont" : null;
    const body = plain.replace(/^(✅|✓|✔|👍|❌|✗|✘|🚫|👎)\s*/, "").replace(/^(do|don'?t|avoid)\s*:\s*/i, "").trim();
    if (mark === "dont" || (bullet && sec === "dont")) d.guidance.dont.push(body);
    else if (mark === "do" || (bullet && sec === "do")) d.guidance.do.push(body);
    else if (sec === "voice") voice.push(bullet ? `• ${body}` : body);
    else if (sec === "imagery") imagery.push(bullet ? `• ${body}` : body);
  }
  d.guidance.voice = voice.join("\n").slice(0, 4000);
  d.guidance.imagery = imagery.join("\n").slice(0, 2000);
  return d;
}

const FACE_WEIGHT = /(thin|hairline|extralight|ultralight|light|regular|book|normal|medium|semibold|demibold|extrabold|ultrabold|bold|heavy|black)/i;

/** "Mulish-SemiBoldItalic.woff2" → { family: "Mulish", weight: "600", style: "italic" }. "Inter[wght].ttf" → variable. */
export function faceFromFilename(path: string): { family: string; weight: string; style: "normal" | "italic" } {
  const base = path.split("/").pop()!.replace(FONT_RE, "");
  const variable = /\[|variable|-vf\b/i.test(base);
  const italic = /italic|oblique/i.test(base);
  const [fam, rest = ""] = base.split(/[-_ ]|\[/, 2).length > 1 ? [base.split(/[-_]|\[/)[0]!, base.slice(base.split(/[-_]|\[/)[0]!.length)] : [base, ""];
  const w = rest.replace(/italic|oblique/gi, "").match(FACE_WEIGHT)?.[1]?.toLowerCase().replace("ultra", "extra").replace("hairline", "thin").replace("demi", "semi").replace("normal", "regular");
  const weight = variable ? "100 900" : String((w && { thin: 100, extralight: 200, light: 300, regular: 400, book: 400, medium: 500, semibold: 600, bold: 700, extrabold: 800, heavy: 800, black: 900 }[w]) || 400);
  return { family: fam!.replace(/([a-z])([A-Z])/g, "$1 $2"), weight, style: italic ? "italic" : "normal" };
}

/**
 * A Claude / ChatGPT design-skill package or design-system folder:
 * SKILL.md (+ references), token JSON, CSS, Tailwind config, logo images and
 * font files. SKILL.md (or README) is the primary document.
 */
export function parseSkillPackage(files: PackageFiles, origin = "skill package"): Draft {
  const d = emptyDraft("skill", origin);
  const entries = Object.entries(files).filter(([p]) => !/(^|\/)(\.|__MACOSX)/.test(p));
  const decode = (v: string | Uint8Array) => (typeof v === "string" ? v : new TextDecoder().decode(v));
  const main = entries.find(([p]) => /(^|\/)skill\.md$/i.test(p)) ?? entries.find(([p]) => /(^|\/)readme\.md$/i.test(p)) ?? entries.find(([p]) => /\.md$/i.test(p));
  if (main) mergeDrafts(d, parseMarkdown(decode(main[1]), main[0], 1.5));
  else d.notes.push("No SKILL.md or markdown file was found in the package.");

  for (const [p, v] of entries) {
    if (main && p === main[0]) continue;
    if (/\.(md|txt)$/i.test(p)) {
      const sub = parseMarkdown(decode(v), p, 0.6);
      sub.name = undefined;
      sub.description = undefined;
      mergeDrafts(d, sub);
    } else if (/\.json$/i.test(p) && !/package(-lock)?\.json$/i.test(p)) mergeDrafts(d, parseTokens(decode(v), p));
    else if (/\.css$/i.test(p)) mergeDrafts(d, parseCss(decode(v), p));
    else if (/tailwind\.config\.(js|cjs|mjs|ts)$/i.test(p)) mergeDrafts(d, parseTailwindConfig(decode(v), p));
    else if (IMAGE_RE.test(p) && /logo|wordmark|brandmark|lockup|\bmark\b|symbol|icon/i.test(p.split("/").pop()!)) {
      const file = p.split("/").pop()!.toLowerCase();
      const kind = /dark|white|reverse|inverse|negative|knockout|light-on/.test(file) ? "onDark" : /mark|icon|symbol|glyph|favicon|avatar/.test(file) && !/wordmark|lockup/.test(file) ? "mark" : "primary";
      d.logos.push({ kind, src: p, alt: "", score: /\.svg$/i.test(p) ? 6 : 5 });
    } else if (FONT_RE.test(p)) {
      const f = faceFromFilename(p);
      d.faces.push({ ...f, url: p });
    }
  }
  // Packaged font files are strong evidence for the families they contain.
  for (const fam of new Set(d.faces.map((f) => f.family))) if (!d.fonts.some((f) => f.family.toLowerCase() === fam.toLowerCase())) d.fonts.push({ family: fam, score: 1 });
  d.notes = [...new Set(d.notes)].filter((n) => !/No colou?rs? or fonts? were found|No color or font tokens/.test(n) || !d.colors.length);
  return d;
}
