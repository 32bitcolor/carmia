import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HelpSearch } from "@/components/help/HelpSearch";
import { Crumbs, HelpColumns, HelpShell } from "@/components/help/HelpShell";
import { TopicIcon } from "@/components/help/topic-icons";
import { helpTopics, listHelp } from "@/lib/help";

type Props = { params: Promise<{ topic: string }> };
const find = async ({ params }: Props) => {
  const { topic } = await params;
  return helpTopics(listHelp()).find((t) => t.id === topic);
};
export async function generateMetadata(props: Props) {
  const t = await find(props);
  return { title: t ? `${t.title} · Help` : "Help" };
}

export default async function HelpTopicPage(props: Props) {
  const topic = await find(props);
  if (!topic) notFound();
  return (
    <HelpShell>
      <HelpColumns articles={listHelp()} topic={topic.id}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Crumbs />
          <div className="sm:w-64">
            <HelpSearch />
          </div>
        </div>
        <div className="mt-6 flex items-center gap-4">
          <span aria-hidden className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent/10 text-accent">
            <TopicIcon id={topic.id} size={24} />
          </span>
          <div>
            <h1 className="text-[28px] leading-tight font-bold tracking-tight">{topic.title}</h1>
            <p className="mt-0.5 text-[15.5px] text-ink-2">{topic.blurb}</p>
          </div>
        </div>
        <ul className="mt-7 max-w-[760px] divide-y divide-line border-y border-line">
          {topic.articles.map((a) => (
            <li key={a.slug}>
              <Link href={`/help/${a.slug}`} className="group flex items-center gap-4 py-4">
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-semibold group-hover:text-accent">{a.title}</span>
                  <span className="mt-0.5 block text-[14px] leading-snug text-ink-2">{a.summary}</span>
                </span>
                <ChevronRight size={17} aria-hidden className="shrink-0 text-ink-3 group-hover:text-accent" />
              </Link>
            </li>
          ))}
        </ul>
      </HelpColumns>
    </HelpShell>
  );
}
