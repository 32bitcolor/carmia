import { Menu } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { Logo } from "@/components/AuthCard";
import { currentUser } from "@/lib/auth";
import type { HelpMeta } from "@/lib/help";
import { HelpNav } from "./HelpNav";

/** Help pages work signed in (with the sidebar) or signed out (for sign-in trouble). */
export async function HelpShell({ children }: { children: ReactNode }) {
  const user = await currentUser();
  if (user)
    return (
      <AppShell user={user} active="help">
        <main className="min-h-dvh bg-panel">{children}</main>
      </AppShell>
    );
  return (
    <div className="min-h-dvh bg-panel">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between px-5 sm:px-8">
          <Link href="/help" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[15px] font-bold tracking-tight">Carmia Help</span>
          </Link>
          <Link href="/login" className="btn-ghost h-8 border border-line px-3 text-sm">
            Sign in
          </Link>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}

/** An article or a topic beside the menu. On small screens the menu folds away above it. */
export function HelpColumns({ articles, active, topic, children }: { articles: HelpMeta[]; active?: string; topic?: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1240px] grid-cols-1 gap-x-12 gap-y-5 px-5 py-6 sm:px-8 lg:grid-cols-[250px_minmax(0,1fr)] lg:py-9">
      <details className="rounded-xl border border-line lg:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2.5 px-3.5 text-[14px] font-semibold [&::-webkit-details-marker]:hidden">
          <Menu size={17} aria-hidden /> Browse help
        </summary>
        <div className="border-t border-line p-2">
          <HelpNav id="fold" articles={articles} active={active} topic={topic} />
        </div>
      </details>
      <div className="hidden lg:block">
        <div className="sticky top-6 -ml-2.5 max-h-[calc(100dvh-3rem)] overflow-y-auto pb-6">
          <HelpNav id="side" articles={articles} active={active} topic={topic} />
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Help › Topic, above an article or a topic's list. */
export function Crumbs({ topic }: { topic?: { id: string; title: string } }) {
  return (
    <nav aria-label="Breadcrumb" className="text-[13px] font-medium">
      <ol className="flex flex-wrap items-center gap-1.5">
        <li>
          <Link href="/help" className="text-ink-2 hover:text-ink hover:underline">
            Help
          </Link>
        </li>
        {topic && (
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="text-ink-3">
              /
            </span>
            <Link href={`/help/topics/${topic.id}`} className="text-accent hover:underline">
              {topic.title}
            </Link>
          </li>
        )}
      </ol>
    </nav>
  );
}
