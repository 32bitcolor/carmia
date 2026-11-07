import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { MarkAllRead } from "@/components/capture/MarkAllRead";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const metadata = { title: "Notifications" };

/** In-app notifications (for now: image updates waiting for review after a screenshot refresh). */
export default async function NotificationsPage() {
  const user = await requireUser();
  const items = await prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100 });
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <AppShell user={user} active="notifications">
      <main className="mx-auto max-w-3xl space-y-6 px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Notifications</h1>
            <p className="mt-1 text-sm text-ink-2">{unread ? `${unread} unread` : "You're all caught up."}</p>
          </div>
          {unread > 0 && <MarkAllRead />}
        </div>
        {items.length === 0 ? (
          <p className="card p-8 text-center text-sm text-ink-2">No notifications yet.</p>
        ) : (
          <ul className="card divide-y divide-line overflow-hidden">
            {items.map((n) => (
              <li key={n.id} className={`flex gap-3 px-4 py-3.5 ${n.readAt ? "" : "bg-accent/[0.04]"}`}>
                <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent"}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold">
                    {n.href ? (
                      <Link href={n.href} className="hover:underline">
                        {n.title}
                      </Link>
                    ) : (
                      n.title
                    )}
                    {!n.readAt && <span className="sr-only"> (unread)</span>}
                  </p>
                  {n.body && <p className="mt-0.5 text-[13px] text-ink-2">{n.body}</p>}
                  <p className="mt-1 text-[12px] text-ink-3">{n.createdAt.toLocaleString()}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
