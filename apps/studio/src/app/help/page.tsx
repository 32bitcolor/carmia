import { ArrowRight, ChevronRight, LifeBuoy } from "lucide-react";
import Link from "next/link";
import { HelpSearch } from "@/components/help/HelpSearch";
import { HelpShell } from "@/components/help/HelpShell";
import { TopicIcon } from "@/components/help/topic-icons";
import { helpTopics, listHelp } from "@/lib/help";

export const metadata = { title: "Help" };

const START = [
  { slug: "first-course", image: "editor.png", crop: "", title: "Create your first course", text: "From a blank page to something you can share, in about ten minutes." },
  { slug: "switching-from-rise", image: "bulk-import-chosen.png", crop: "origin-top scale-[1.12] -translate-y-[7%]", title: "Bring your Rise courses", text: "Export them from Rise, drop them in, and check what came across." },
  { slug: "lms-packages", image: "lms-dialog.png", crop: "origin-top scale-[1.12] -translate-y-[7%]", title: "Publish to your LMS", text: "Pick the right package, set how it tracks, and test it." },
];
const POPULAR = [
  { href: "/help/web-captures", label: "Capture screenshots" },
  { href: "/help/questions-and-quizzes", label: "Quizzes" },
  { href: "/help/themes-and-brand-kits", label: "Brand kits" },
  { href: "/help/ai-assistants", label: "Connect Claude" },
  { href: "/help/two-factor", label: "Two-factor sign-in" },
];

export default async function HelpIndex() {
  const topics = helpTopics(listHelp());
  return (
    <HelpShell>
      <div className="border-b border-line bg-gradient-to-b from-accent/[0.13] to-accent/[0.03] px-5 pt-12 pb-12 text-center sm:pt-16 sm:pb-14">
        <h1 className="text-[32px] leading-tight font-bold tracking-tight sm:text-[42px]">How can we help?</h1>
        <div className="mx-auto mt-6 max-w-[640px]">
          <HelpSearch large />
        </div>
        <ul aria-label="Popular articles" className="mx-auto mt-5 flex max-w-[720px] flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[14px]">
          {POPULAR.map((p) => (
            <li key={p.href}>
              <Link href={p.href} className="inline-block py-1 font-medium text-ink-2 underline decoration-ink-3/40 underline-offset-4 hover:text-ink hover:decoration-accent">
                {p.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="mx-auto max-w-[1160px] px-5 pb-14 sm:px-8">
        <section aria-labelledby="start" className="pt-10 sm:pt-12">
          <h2 id="start" className="text-[20px] font-bold tracking-tight">
            Start here
          </h2>
          <ul className="mt-5 grid grid-cols-1 gap-x-7 gap-y-6 sm:grid-cols-3">
            {START.map((s) => (
              <li key={s.slug}>
                <Link href={`/help/${s.slug}`} className="group flex items-center gap-4 sm:block">
                  <span className="block aspect-[16/10] w-28 shrink-0 overflow-hidden rounded-xl border border-line bg-canvas transition group-hover:border-accent/50 group-hover:shadow-lg motion-reduce:transition-none sm:w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/help/${s.image}`} alt="" loading="lazy" className={`size-full object-cover object-top ${s.crop}`} />
                  </span>
                  <span className="block sm:mt-3.5">
                    <span className="block text-[16px] font-semibold group-hover:text-accent">{s.title}</span>
                    <span className="mt-0.5 block text-[14px] leading-snug text-ink-2">{s.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="topics" className="pt-12 pb-12 sm:pt-16">
          <h2 id="topics" className="text-[20px] font-bold tracking-tight">
            Browse by topic
          </h2>
          <ul className="mt-3 divide-y divide-line sm:mt-7 sm:grid sm:grid-cols-2 sm:gap-x-10 sm:gap-y-10 sm:divide-y-0 lg:grid-cols-3">
            {topics.map((t) => (
              <li key={t.id} className="sm:flex sm:gap-3.5">
                <span aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent sm:grid">
                  <TopicIcon id={t.id} size={20} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3>
                    <Link href={`/help/topics/${t.id}`} className="flex items-center gap-3 py-3.5 text-[16px] font-semibold hover:text-accent sm:py-0">
                      <span aria-hidden className="text-accent sm:hidden">
                        <TopicIcon id={t.id} size={20} />
                      </span>
                      <span className="flex-1">{t.title}</span>
                      <ChevronRight size={17} aria-hidden className="text-ink-3 sm:hidden" />
                    </Link>
                  </h3>
                  <div className="hidden sm:block">
                    <p className="mt-0.5 text-[13.5px] leading-snug text-ink-3">{t.blurb}</p>
                    <ul className="mt-2.5">
                      {t.articles.slice(0, 3).map((a) => (
                        <li key={a.slug}>
                          <Link href={`/help/${a.slug}`} className="block py-1 text-[14px] leading-snug text-ink-2 underline-offset-4 hover:text-ink hover:underline">
                            {a.title}
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {t.articles.length > 3 && (
                      <Link href={`/help/topics/${t.id}`} aria-label={`All ${t.articles.length} articles in ${t.title}`} className="mt-1 inline-flex items-center gap-1 py-1 text-[13.5px] font-semibold text-accent hover:underline">
                        All {t.articles.length} articles <ArrowRight size={13} aria-hidden />
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <Link href="/help/troubleshooting" className="group flex items-center gap-4 rounded-2xl bg-canvas px-5 py-5 sm:px-7">
          <LifeBuoy size={24} strokeWidth={1.8} className="shrink-0 text-accent" aria-hidden />
          <span className="flex-1">
            <span className="block text-[16px] font-semibold">Something not working?</span>
            <span className="block text-[14px] text-ink-2">Sign-in trouble, uploads, LMS quirks: the answers people need most.</span>
          </span>
          <ArrowRight size={18} aria-hidden className="shrink-0 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-accent motion-reduce:transition-none" />
        </Link>
      </div>
    </HelpShell>
  );
}
