import Link from "next/link";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";
import { Logo } from "@/components/AuthCard";
import { currentUser } from "@/lib/auth";
import { SECTIONS, type HelpMeta } from "@/lib/help";

/** Help pages work signed in (with the app header) or signed out (for sign-in trouble). */
export async function HelpShell({ articles, active, children }: { articles: HelpMeta[]; active?: string; children: ReactNode }) {
  const user = await currentUser();
  return (
    <div className="min-h-screen">
      {user ? (
        <AppHeader user={user} active="help" />
      ) : (
        <header className="border-b border-line bg-white">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
            <Link href="/help" className="flex items-center gap-2.5">
              <Logo />
              <span className="text-[15px] font-bold tracking-tight">CourseForge Help</span>
            </Link>
            <Link href="/login" className="btn-ghost h-8 border border-line px-3 text-sm">
              Sign in
            </Link>
          </div>
        </header>
      )}
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[230px_1fr]">
        <nav aria-label="Help articles" className="hidden lg:block">
          <Link href="/help" className={`mb-3 block text-sm font-bold ${!active ? "text-accent" : ""}`}>
            Help centre
          </Link>
          {SECTIONS.map((s) => {
            const list = articles.filter((a) => a.section === s);
            if (!list.length) return null;
            return (
              <div key={s} className="mb-4">
                <p className="mb-1 px-2 text-[11px] font-semibold tracking-wide text-ink-3">{s.toUpperCase()}</p>
                <ul className="space-y-0.5">
                  {list.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/help/${a.slug}`} aria-current={active === a.slug ? "page" : undefined} className={`block rounded-md px-2 py-1 text-[13.5px] ${active === a.slug ? "bg-accent/10 font-semibold text-ink" : "text-ink-2 hover:bg-black/[0.04] hover:text-ink"}`}>
                        {a.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </nav>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
