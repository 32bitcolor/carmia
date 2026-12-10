import { Bell, ChevronRight } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { MarkAllRead } from "@/components/capture/MarkAllRead";
import { requireUser } from "@/lib/auth";
import { relative } from "@/lib/course-library";
import { prisma } from "@/lib/db";
import { captureErrorSummary, stripAnsi } from "@/lib/friendly-error";

export const metadata = { title: "Notifications" };

/**
 * Everything that concerns this person: review comments, shared courses,
 * images to review and screenshot refreshes that failed. Each one links to
 * where it can be dealt with.
 */
export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = items.filter((n) => !n.readAt).length;
  // Older refresh failures stored the raw automation log; show them in plain words.
  const body = (n: (typeof items)[number]) => {
    if (!n.body) return null;
    if (n.kind !== "refresh-failed") return stripAnsi(n.body);
    const [names, ...rest] = stripAnsi(n.body).split(/\.\s/);
    return `${names}. ${captureErrorSummary(rest.join(". "))}`;
  };
  return (
    <AppShell user={user} active="notifications">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex max-w-4xl flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Notifications</h1>
            <p className="mt-1 text-sm text-ink-2">{unread ? `${unread} unread` : "You're all caught up."}</p>
          </div>
          <div className="flex items-center gap-2">
            {unread > 0 && <MarkAllRead />}
            <Link href="/settings/account?tab=notifications" className="btn-ghost text-[13px]">
              Settings
            </Link>
          </div>
        </div>
        {items.length === 0 ? (
          <div className="card grid max-w-4xl place-items-center gap-2 px-6 py-16 text-center">
            <Bell size={28} className="text-ink-3" aria-hidden />
            <p className="text-[15px] font-semibold">No notifications yet</p>
            <p className="max-w-md text-sm text-ink-2">Review comments, courses shared with you, and images waiting for your review will show up here.</p>
          </div>
        ) : (
          <ul className="card max-w-4xl divide-y divide-line overflow-hidden">
            {items.map((n) => {
              const inner = (
                <>
                  <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-ink">
                      {n.title}
                      {!n.readAt && <span className="sr-only"> (unread)</span>}
                    </p>
                    {n.body && <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-2">{body(n)}</p>}
                    <p className="mt-1 text-[12px] text-ink-3">
                      <time dateTime={n.createdAt.toISOString()} title={n.createdAt.toUTCString()}>
                        {relative(n.createdAt)}
                      </time>
                    </p>
                  </div>
                  {n.href && <ChevronRight size={16} aria-hidden className="mt-1 shrink-0 text-ink-3" />}
                </>
              );
              const cls = `flex gap-3 px-4 py-3.5 ${n.readAt ? "" : "bg-accent/[0.04]"}`;
              return (
                <li key={n.id}>
                  {n.href ? (
                    <Link href={n.href} className={`${cls} transition hover:bg-black/[0.03]`}>
                      {inner}
                    </Link>
                  ) : (
                    <div className={cls}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
