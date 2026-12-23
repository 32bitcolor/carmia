import "server-only";
import { BLOCK_CATALOG, BLOCK_SCHEMAS, Course, Lesson, QuestionKind, type BlockType } from "@carmia/schema";
import { z } from "zod";
import { buildMcpServer } from "./mcp/server";
import { Marked } from "marked";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cache } from "react";
import { escapeHtml } from "./escape";

/**
 * The help center: Markdown articles in docs/help (front matter: title,
 * summary, section, order). {{blocks}} and {{question-kinds}} expand to
 * references generated from the schema, so they never go stale.
 */
export interface HelpMeta {
  slug: string;
  title: string;
  summary: string;
  section: string;
  order: number;
}
interface HelpArticle extends HelpMeta {
  html: string;
  toc: { id: string; text: string }[];
  text: string;
}

/** The help center's topics, in the order people meet them. An article's front matter names its topic (`section`). */
export const TOPICS = [
  { id: "getting-started", title: "Getting started", blurb: "Your first course, and bringing over what you have." },
  { id: "lessons-and-blocks", title: "Lessons and blocks", blurb: "Text, media, layouts and everything on the page." },
  { id: "questions-and-practice", title: "Questions and practice", blurb: "Quizzes, scenarios, surveys and their results." },
  { id: "screenshots-and-images", title: "Screenshots and images", blurb: "Capture your app, edit screens, keep them current." },
  { id: "look-and-brand", title: "Look and brand", blurb: "Colors, fonts, covers and shared brand kits." },
  { id: "review-and-share", title: "Review and share", blurb: "Collect feedback, check quality, send a link." },
  { id: "learning-platforms", title: "Learning platforms", blurb: "SCORM, xAPI, cmi5, LTI and your LMS." },
  { id: "translation", title: "Translation", blurb: "One course in every language your learners speak." },
  { id: "ai-assistants", title: "AI assistants", blurb: "Build and update courses with Claude and others." },
  { id: "accounts-and-administration", title: "Accounts and administration", blurb: "People, roles, sign-in and organization settings." },
  { id: "running-carmia", title: "Running Carmia", blurb: "Hosting, upgrades, fixes and the developer docs." },
] as const;
export type TopicId = (typeof TOPICS)[number]["id"];

/** Each topic with its articles, in order. */
export function helpTopics(articles: HelpMeta[]) {
  return TOPICS.map((t) => ({ ...t, articles: articles.filter((a) => a.section === t.title).map(({ slug, title, summary }) => ({ slug, title, summary })) })).filter((t) => t.articles.length);
}

function dir() {
  const candidates = [process.env.HELP_DIR, join(process.cwd(), "docs/help"), join(process.cwd(), "../../docs/help")].filter(Boolean) as string[];
  return candidates.find((d) => existsSync(d)) ?? candidates.at(-1)!;
}

function frontMatter(src: string): { meta: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta = Object.fromEntries(m[1]!.split("\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)] as [string, string]).filter(([k, v]) => k && v !== undefined).map(([k, v]) => [k.trim(), v.trim().replace(/^"|"$/g, "")]));
  return { meta, body: src.slice(m[0].length) };
}

const slugify = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, "").replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function blocksReference(): string {
  const groups: Record<string, string> = { text: "Text", media: "Media", interactive: "Interactive", assessment: "Assessment", structure: "Structure" };
  return Object.entries(groups)
    .map(([cat, label]) => {
      const rows = Object.values(BLOCK_CATALOG).filter((b) => b.category === cat);
      return `### ${label}\n\n${rows.map((b) => `**${b.label}.** ${b.useWhen}\n\n${Object.entries(b.variants).length > 1 ? `Layouts: ${Object.entries(b.variants).map(([k, v]) => `*${k.replace(/-/g, " ")}* (${v.charAt(0).toLowerCase()}${v.slice(1)})`).join(", ")}.\n\n` : ""}`).join("")}`;
    })
    .join("\n");
}

const KIND_HELP: Record<string, string> = {
  single: "One right answer from 2–8 choices, with optional feedback per choice.",
  multiple: "Several right answers; learners select all that apply.",
  "fill-in": "Learners type the answer. List every accepted spelling; matching ignores case, extra spaces and end punctuation unless you turn on case sensitivity.",
  matching: "2–10 prompt → answer pairs, shown with the answers shuffled in drop-downs (prompts can have images).",
  ordering: "2–10 items written in the correct order; learners see them shuffled and reorder them by dragging or with the move buttons.",
  hotspot: "Learners click the right part of an image. Draw the regions on the picture in the editor and label each one (keyboard and screen-reader users choose regions by label).",
  numeric: "A number, right within a tolerance you set (for example 40 ± 5), typed into a field or chosen on a slider with a unit.",
  likert: "A rating scale of 3–7 points with labeled ends. There's no right answer and it never counts towards a score.",
  reflection: "A free-text response with an optional minimum word count; your sample answer is shown afterwards. Not scored.",
};
/* ---------------------------------------------------- developer references */

type JsonSchema = { type?: string | string[]; description?: string; properties?: Record<string, JsonSchema>; items?: JsonSchema; enum?: unknown[]; anyOf?: JsonSchema[]; required?: string[]; default?: unknown; $ref?: string };
const cell = (s: string) => escapeHtml(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
function typeOf(p: JsonSchema): string {
  if (p.enum) return p.enum.map((v) => `\`${String(v)}\``).join(" \\| ");
  if (p.anyOf) return p.anyOf.map(typeOf).filter((t) => t !== "null").join(" or ");
  if (p.type === "array") return `list of ${p.items ? typeOf(p.items) : "values"}`;
  if (p.type === "object" || p.properties) return "object";
  return Array.isArray(p.type) ? p.type.join(" or ") : (p.type ?? "any");
}
function fieldTable(schema: z.ZodType, skip: string[] = []): string {
  const js = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as JsonSchema;
  const req = new Set(js.required ?? []);
  const rows = Object.entries(js.properties ?? {})
    .filter(([k]) => !skip.includes(k))
    .map(([k, p]) => `| \`${k}\`${req.has(k) ? "" : " *(optional)*"} | ${cell(typeOf(p))} | ${cell(p.description ?? "")} |`);
  return rows.length ? `| Field | Type | Description |\n|---|---|---|\n${rows.join("\n")}\n` : "_No content fields._\n";
}
/** The course document: top level, lessons, and each block's content fields, from the Zod schema. */
function courseFormat(): string {
  const blocks = (Object.keys(BLOCK_CATALOG) as BlockType[])
    .map((t) => {
      const meta = BLOCK_CATALOG[t];
      return `### ${meta.label} (\`${t}\`)\n\n${escapeHtml(meta.useWhen)}\n\nVariants: ${Object.keys(meta.variants).map((v) => `\`${v}\``).join(", ")}.\n\n${fieldTable(BLOCK_SCHEMAS[t].shape.content)}`;
    })
    .join("\n");
  return `## Course\n\n${fieldTable(Course)}\n## Lesson\n\n${fieldTable(Lesson)}\n## Blocks\n\nEvery block has \`id\`, \`type\`, \`variant\` (its layout), \`style\` (surface, spacing, width, entrance) and a \`content\` object whose fields depend on the type:\n\n${blocks}`;
}

let mcpToolsCache: string | null = null;
/** Every MCP tool with its inputs, read from the server's own registrations (no network, no user). */
function mcpTools(): string {
  if (mcpToolsCache) return mcpToolsCache;
  const server = buildMcpServer({ user: { id: "docs", name: "Docs", email: "docs@example.invalid", role: "VIEWER" }, agent: "docs" } as never);
  const tools = (server as unknown as { _registeredTools: Record<string, { title?: string; description?: string; inputSchema?: z.ZodType; _meta?: { ui?: { visibility?: string[] } } }> })._registeredTools;
  mcpToolsCache = Object.entries(tools)
    .filter(([, t]) => !(t._meta?.ui?.visibility && !t._meta.ui.visibility.includes("model")))
    .map(([name, t]) => {
      const js = t.inputSchema ? (z.toJSONSchema(t.inputSchema, { io: "input", unrepresentable: "any" }) as JsonSchema) : {};
      const req = new Set(js.required ?? []);
      const args = Object.entries(js.properties ?? {}).map(([k, p]) => `- \`${k}\`${req.has(k) ? "" : " (optional)"}: ${typeOf(p)}${p.description ? `. ${escapeHtml(p.description)}` : ""}`);
      return `### \`${name}\`\n\n${t.title ? `**${t.title}.** ` : ""}${escapeHtml(t.description ?? "")}\n\n${args.length ? args.join("\n") : "No inputs."}\n`;
    })
    .join("\n");
  return mcpToolsCache;
}

const questionKinds = () => QuestionKind.options.map((k) => `- **${k === "likert" ? "Rating (likert)" : k[0]!.toUpperCase() + k.slice(1)}**: ${KIND_HELP[k] ?? ""}`).join("\n");

function render(body: string) {
  const toc: HelpArticle["toc"] = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const id = slugify(text);
        if (depth === 2) toc.push({ id, text: decodeEntities(text.replace(/<[^>]+>/g, "")) });
        return `<h${depth} id="${id}"><a href="#${id}" class="help-anchor" aria-hidden="true" tabindex="-1">#</a>${text}</h${depth}>`;
      },
      // Code can scroll sideways, so keyboard users must be able to focus it (WCAG 2.1.1).
      code({ text, lang }) {
        const esc = escapeHtml(text);
        return `<pre tabindex="0" aria-label="Code${lang ? ` (${lang})` : ""}"><code${lang ? ` class="language-${lang}"` : ""}>${esc}</code></pre>\n`;
      },
      image({ href, text, title }) {
        return `<figure><img src="${href}" alt="${text}" loading="lazy" />${title ? `<figcaption>${title}</figcaption>` : ""}</figure>`;
      },
      link({ href, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const external = /^https?:\/\//.test(href);
        return `<a href="${href}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${inner}</a>`;
      },
    },
  });
  let expanded = body.replace("{{blocks}}", blocksReference()).replace("{{question-kinds}}", questionKinds());
  if (expanded.includes("{{course-format}}")) expanded = expanded.replace("{{course-format}}", courseFormat());
  if (expanded.includes("{{mcp-tools}}")) expanded = expanded.replace("{{mcp-tools}}", mcpTools());
  const html = marked.parse(expanded, { async: false }) as string;
  return { html, toc, text: expanded.replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\]\([^)]*\)/g, "] ").replace(/[#*_`>|[\]()-]/g, " ").replace(/\s+/g, " ") };
}

const at = (a: HelpMeta) => TOPICS.findIndex((t) => t.title === a.section);
export const listHelp = cache((): HelpArticle[] => {
  const d = dir();
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .filter((f) => f.endsWith(".md"))
    .flatMap((f) => {
      const { meta, body } = frontMatter(readFileSync(join(d, f), "utf8"));
      const slug = f.replace(/\.md$/, "");
      return [{ slug, title: meta.title ?? slug, summary: meta.summary ?? "", section: meta.section ?? "Getting started", order: Number(meta.order ?? 50), ...render(body) }];
    })
    .sort((a, b) => at(a) - at(b) || a.order - b.order);
});

export const getHelp = (slug: string) => listHelp().find((a) => a.slug === slug);

/** Heading text arrives as HTML; the table of contents renders it as text, so decode entities (&#39; → '). */
function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : (named[e.toLowerCase()] ?? m),
  );
}
