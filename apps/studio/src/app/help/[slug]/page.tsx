import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HelpSearch } from "@/components/help/HelpSearch";
import { Crumbs, HelpColumns, HelpShell } from "@/components/help/HelpShell";
import { OnThisPage } from "@/components/help/OnThisPage";
import { getHelp, helpTopics, listHelp } from "@/lib/help";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const a = getHelp((await params).slug);
  return { title: a ? `${a.title} · Help` : "Help", ...(a && { description: a.summary }) };
}

export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getHelp(slug);
  if (!article) notFound();
  const all = listHelp();
  // Previous and next stay inside the topic: the article after its last one is about something else.
  const topic = helpTopics(all).find((t) => t.articles.some((a) => a.slug === slug));
  const i = topic?.articles.findIndex((a) => a.slug === slug) ?? -1;
  const prev = topic?.articles[i - 1];
  const next = topic?.articles[i + 1];
  const contents = article.toc.length > 2;
  return (
    <HelpShell>
      <HelpColumns articles={all} active={slug} topic={topic?.id}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Crumbs topic={topic} />
          <div className="sm:w-64">
            <HelpSearch />
          </div>
        </div>
        <div className={`mt-6 grid grid-cols-1 gap-x-12 ${contents ? "xl:grid-cols-[minmax(0,1fr)_200px]" : ""}`}>
          <article className="min-w-0">
            <h1 className="max-w-[24ch] text-[30px] leading-[1.15] font-bold tracking-tight text-balance sm:text-[36px]">{article.title}</h1>
            <p className="mt-3 max-w-[62ch] text-[17px] leading-relaxed text-ink-2">{article.summary}</p>
            {contents && (
              <details className="mt-5 max-w-[72ch] rounded-xl border border-line xl:hidden">
                <summary className="min-h-11 cursor-pointer px-4 py-2.5 text-[14px] font-semibold">On this page</summary>
                <ul className="border-t border-line px-4 py-2 text-[14px]">
                  {article.toc.map((h) => (
                    <li key={h.id}>
                      <a href={`#${h.id}`} className="block py-1.5 text-ink-2 hover:text-ink">
                        {h.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <div className="help-prose mt-8" dangerouslySetInnerHTML={{ __html: article.html }} />
            {(prev || next) && (
              <nav aria-label="More in this topic" className="mt-14 flex max-w-[72ch] flex-wrap justify-between gap-6 border-t border-line pt-6">
                {prev && (
                  <Link href={`/help/${prev.slug}`} className="group">
                    <span className="flex items-center gap-1.5 text-[13px] text-ink-3">
                      <ArrowLeft size={13} aria-hidden /> Previous
                    </span>
                    <span className="mt-0.5 block text-[15px] font-semibold group-hover:text-accent">{prev.title}</span>
                  </Link>
                )}
                {next && (
                  <Link href={`/help/${next.slug}`} className="group ml-auto text-right">
                    <span className="flex items-center justify-end gap-1.5 text-[13px] text-ink-3">
                      Next <ArrowRight size={13} aria-hidden />
                    </span>
                    <span className="mt-0.5 block text-[15px] font-semibold group-hover:text-accent">{next.title}</span>
                  </Link>
                )}
              </nav>
            )}
          </article>
          {contents && (
            <aside aria-label="On this page" className="hidden xl:block">
              <div className="sticky top-8 max-h-[calc(100dvh-4rem)] overflow-y-auto">
                <p className="mb-2.5 text-[13px] font-semibold">On this page</p>
                <OnThisPage toc={article.toc} />
              </div>
            </aside>
          )}
        </div>
      </HelpColumns>
    </HelpShell>
  );
}
