import Link from "next/link";
import { HelpSearch } from "@/components/help/HelpSearch";
import { HelpShell } from "@/components/help/HelpShell";
import { listHelp, SECTIONS } from "@/lib/help";

export const metadata = { title: "Help" };

export default async function HelpIndex() {
  const articles = listHelp();
  const index = articles.map((a) => ({ slug: a.slug, title: a.title, summary: a.summary, section: a.section, headings: a.toc, text: a.text }));
  return (
    <HelpShell articles={articles}>
      <div className="space-y-8">
        <div className="space-y-3">
          <h1 className="text-[30px] font-bold tracking-tight">How can we help?</h1>
          <p className="max-w-2xl text-ink-2">Guides for building courses, sharing them with reviewers and learning platforms, working with AI assistants, and running Carmia.</p>
          <HelpSearch index={index} autoFocus />
        </div>
        {SECTIONS.map((s) => {
          const list = articles.filter((a) => a.section === s);
          if (!list.length) return null;
          return (
            <section key={s} aria-labelledby={`sec-${s}`}>
              <h2 id={`sec-${s}`} className="mb-3 text-[13px] font-bold tracking-wide text-ink-3">
                {s.toUpperCase()}
              </h2>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {list.map((a) => (
                  <li key={a.slug}>
                    <Link href={`/help/${a.slug}`} className="card block h-full p-4 transition hover:border-accent/40 hover:shadow-md">
                      <span className="block text-[15px] font-semibold">{a.title}</span>
                      <span className="mt-1 block text-[13px] leading-snug text-ink-2">{a.summary}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </HelpShell>
  );
}
