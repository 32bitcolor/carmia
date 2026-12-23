import { ChevronRight, House } from "lucide-react";
import Link from "next/link";
import { helpTopics, type HelpMeta } from "@/lib/help";
import { TopicIcon } from "./topic-icons";

/** Every topic, with only the one being read open (opening another closes it). */
export function HelpNav({ id, articles, active, topic }: { /** Two menus share a page (one per screen size), and browsers close same-named groups together. */ id: string; articles: HelpMeta[]; active?: string; topic?: string }) {
  const row = "flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[14px] font-medium text-ink-2 hover:bg-black/[0.04] hover:text-ink";
  return (
    <nav aria-label="Help topics">
      <Link href="/help" className={row}>
        <House size={16} strokeWidth={1.9} aria-hidden /> Help home
      </Link>
      <div className="mt-1 space-y-0.5" key={topic}>
        {helpTopics(articles).map((t) => (
          <details key={t.id} name={`help-topics-${id}`} open={t.id === topic} className="group">
            <summary className={`${row} cursor-pointer list-none group-open:text-ink [&::-webkit-details-marker]:hidden`}>
              <span className="text-ink-3 group-open:text-accent">
                <TopicIcon id={t.id} size={16} />
              </span>
              <span className="flex-1 leading-snug">{t.title}</span>
              <ChevronRight size={14} aria-hidden className="shrink-0 text-ink-3 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
            </summary>
            <ul className="mt-0.5 mb-2 ml-[18px] border-l border-line pl-2">
              {t.articles.map((a) => (
                <li key={a.slug}>
                  <Link href={`/help/${a.slug}`} aria-current={active === a.slug ? "page" : undefined} className={`block rounded-md px-2.5 py-1.5 text-[13.5px] leading-snug ${active === a.slug ? "bg-accent/10 font-semibold text-ink" : "text-ink-2 hover:bg-black/[0.04] hover:text-ink"}`}>
                    {a.title}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </nav>
  );
}
