import { Marked } from "marked";
import { htmlToCourse } from "./html.ts";
import { Report, type ImportResult } from "./types.ts";

export interface MarkdownOptions {
  fileName?: string;
  /** Resolve a relative image path (e.g. from a zip next to the .md) to a `media:` reference, or null. */
  resolveImage?: (path: string) => string | null;
  report?: Report;
}

/**
 * Markdown (GitHub flavour) → course. `#` is the course title, `##` lessons,
 * `###` text-block headings (if there's no single `#`, `#` is the lesson level).
 * GitHub alerts (> [!TIP]) become notes; a question ending in "?" followed by
 * a task list (- [x] / - [ ]) becomes a knowledge check. YAML front matter
 * `title:` / `description:` are used when present.
 */
export function markdownToCourse(md: string, opts: MarkdownOptions = {}): ImportResult {
  const r = opts.report ?? new Report();
  let src = md.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  let title: string | undefined;
  let description: string | undefined;
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(src);
  if (fm) {
    src = src.slice(fm[0].length);
    const field = (k: string) => new RegExp(`^${k}:\\s*(.+)$`, "m").exec(fm[1]!)?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2");
    title = field("title");
    description = field("description");
  }
  const marked = new Marked({ gfm: true, breaks: false });
  marked.use({
    walkTokens(t) {
      if (t.type === "image" && opts.resolveImage && !/^(https?:|data:)/i.test(t.href)) {
        const ref = opts.resolveImage(decodeURI(t.href.replace(/^<|>$/g, "")));
        if (ref) t.href = ref;
      }
    },
  });
  const html = marked.parse(src, { async: false }) as string;
  const { course } = htmlToCourse(html, { fileName: opts.fileName, title, report: r });
  // Relative images that couldn't be resolved would be broken links: drop them.
  for (const l of course.lessons) l.blocks = (l.blocks ?? []).filter((b) => b.type !== "image" || /^(https?:|media:|data:image\/)/.test((b.content as { image: { src: string } }).image.src) || (r.skip("image not found", "The image file wasn't in the upload; import a .zip with the Markdown file and its images"), r.converted--, false));
  if (description) course.description = `<p>${description.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p>`;
  return { course, report: r.done("markdown"), media: new Map() };
}
