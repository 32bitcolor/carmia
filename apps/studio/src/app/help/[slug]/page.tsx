import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HelpSearch } from "@/components/help/HelpSearch";
import { HelpShell } from "@/components/help/HelpShell";
import { getHelp, listHelp } from "@/lib/help";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const a = getHelp((await params).slug);
  return { title: a ? `${a.title} · Help` : "Help" };
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getHelp(slug);
  if (!article) notFound();
  const all = listHelp();
  const i = all.findIndex((a) => a.slug === slug);
  const prev = all[i - 1];
  const next = all[i + 1];
  const index = all.map((a) => ({ slug: a.slug, title: a.title, summary: a.summary, section: a.section, headings: a.toc, text: a.text }));
  return (
    <HelpShell articles={all} active={slug}>
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[1fr_200px]">
        <article className="min-w-0">
          <div className="mb-6">
            <HelpSearch index={index} />
          </div>
          <p className="text-[12.5px] font-semibold text-accent">{article.section}</p>
          <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight">{article.title}</h1>
          <p className="mt-2 text-[16px] text-ink-2">{article.summary}</p>
          <div className="help-prose mt-6" dangerouslySetInnerHTML={{ __html: article.html }} />
          <nav aria-label="More articles" className="mt-10 grid grid-cols-1 gap-3 border-t border-line pt-6 sm:grid-cols-2">
            {prev ? (
              <Link href={`/help/${prev.slug}`} className="card p-3 text-sm hover:border-accent/40">
                <span className="flex items-center gap-1 text-[12px] text-ink-3">
                  <ArrowLeft size={13} /> Previous
                </span>
                <span className="font-semibold">{prev.title}</span>
              </Link>
            ) : (
              <span />
            )}
            {next && (
              <Link href={`/help/${next.slug}`} className="card p-3 text-right text-sm hover:border-accent/40">
                <span className="flex items-center justify-end gap-1 text-[12px] text-ink-3">
                  Next <ArrowRight size={13} />
                </span>
                <span className="font-semibold">{next.title}</span>
              </Link>
            )}
          </nav>
        </article>
        {article.toc.length > 2 && (
          <aside aria-label="On this page" className="hidden xl:block">
            <div className="sticky top-20">
              <p className="mb-2 text-[11px] font-semibold tracking-wide text-ink-3">ON THIS PAGE</p>
              <ul className="text-[13px]">
                {article.toc.map((h) => (
                  <li key={h.id}>
                    <a href={`#${h.id}`} className="block min-h-6 py-1 leading-snug text-ink-2 hover:text-ink">
                      {h.text}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        )}
      </div>
    </HelpShell>
  );
}
