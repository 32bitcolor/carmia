import "server-only";
import { BLOCK_CATALOG, QuestionKind } from "@courseforge/schema";
import { Marked } from "marked";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cache } from "react";

/**
 * The help centre: Markdown articles in docs/help (front matter: title,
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
export interface HelpArticle extends HelpMeta {
  html: string;
  toc: { id: string; text: string }[];
  text: string;
}

export const SECTIONS = ["Getting started", "Building courses", "Sharing and publishing", "AI assistants", "Your account", "Administration", "Self-hosting"] as const;

function dir() {
  const candidates = [process.env.HELP_DIR, join(process.cwd(), "docs/help"), join(process.cwd(), "../../docs/help")].filter(Boolean) as string[];
  return candidates.find((d) => existsSync(d)) ?? candidates.at(-1)!;
}

function frontMatter(src: string): { meta: Record<string, string>; body: string } {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(src);
  if (!m) return { meta: {}, body: src };
  const meta = Object.fromEntries(m[1]!.split("\n").map((l) => l.split(/:\s*/, 2) as [string, string]).filter(([k, v]) => k && v !== undefined).map(([k, v]) => [k.trim(), v.trim().replace(/^"|"$/g, "")]));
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
  likert: "A rating scale of 3–7 points with labelled ends. There's no right answer and it never counts towards a score.",
  reflection: "A free-text response with an optional minimum word count; your sample answer is shown afterwards. Not scored.",
};
const questionKinds = () => QuestionKind.options.map((k) => `- **${k === "likert" ? "Rating (likert)" : k[0]!.toUpperCase() + k.slice(1)}**: ${KIND_HELP[k] ?? ""}`).join("\n");

function render(body: string) {
  const toc: HelpArticle["toc"] = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const text = this.parser.parseInline(tokens);
        const id = slugify(text);
        if (depth === 2) toc.push({ id, text: text.replace(/<[^>]+>/g, "") });
        return `<h${depth} id="${id}"><a href="#${id}" class="help-anchor" aria-hidden="true" tabindex="-1">#</a>${text}</h${depth}>`;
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
  const expanded = body.replace("{{blocks}}", blocksReference()).replace("{{question-kinds}}", questionKinds());
  const html = marked.parse(expanded, { async: false }) as string;
  return { html, toc, text: expanded.replace(/[#*_`>|[\]()-]/g, " ").replace(/\s+/g, " ") };
}

export const listHelp = cache((): HelpArticle[] => {
  const d = dir();
  if (!existsSync(d)) return [];
  return readdirSync(d)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const { meta, body } = frontMatter(readFileSync(join(d, f), "utf8"));
      const slug = f.replace(/\.md$/, "");
      return { slug, title: meta.title ?? slug, summary: meta.summary ?? "", section: meta.section ?? "Getting started", order: Number(meta.order ?? 50), ...render(body) };
    })
    .sort((a, b) => SECTIONS.indexOf(a.section as (typeof SECTIONS)[number]) - SECTIONS.indexOf(b.section as (typeof SECTIONS)[number]) || a.order - b.order);
});

export const getHelp = (slug: string) => listHelp().find((a) => a.slug === slug);
