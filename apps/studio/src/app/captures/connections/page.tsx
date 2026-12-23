import Link from "next/link";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ConnectionForm } from "@/components/captures/ConnectionForm";
import { connectionState, mayManage, serverRecaptureOn } from "@/lib/app-connections";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "App connections · Captures" };

const TONE = { ok: "bg-emerald-50 text-emerald-800", warn: "bg-amber-50 text-amber-900", off: "bg-canvas text-ink-2" } as const;

export default async function ConnectionsPage() {
  const user = await requireUser();
  if (user.role === "VIEWER" || !(await serverRecaptureOn())) notFound();
  const list = await prisma.appConnection.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, startUrl: true, status: true, checkedAt: true, connectedAt: true, checkNote: true, createdById: true, createdBy: { select: { name: true } }, _count: { select: { collections: { where: { deletedAt: null } } } } },
  });
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <Link href="/captures" className="text-sm text-ink-2 hover:underline">
            Captures
          </Link>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">App connections</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">
            Apps Carmia's server browser can sign in to, so it can recapture their screens for you. You sign in once, yourself, in a live view: single sign-on, password, push approval or a code. Carmia keeps only the signed-in session, encrypted, and checks it daily; if the app signs it out, you get a notice to sign in again.
          </p>
        </div>
        {list.length > 0 && (
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-white">
            {list.map((c) => {
              const st = connectionState(c);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <Link href={`/captures/connections/${c.id}`} className="font-semibold hover:underline">
                      {c.name}
                    </Link>
                    <p className="truncate text-[13px] text-ink-3">
                      {new URL(c.startUrl).host} · added by {c.createdBy.name} · {c._count.collections} collection{c._count.collections === 1 ? "" : "s"}
                      {c.checkedAt && ` · checked ${timeAgo(c.checkedAt)}`}
                    </p>
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${TONE[st.tone]}`}>{st.label}</span>
                  {c.status !== "connected" && mayManage(user, c) && (
                    <Link href={`/captures/connections/${c.id}?connect=1`} className="btn-ghost h-8 border border-line px-2.5 text-[13px]">
                      {c.status === "expired" ? "Reconnect" : "Sign in"}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <section className="card space-y-4 p-5" aria-labelledby="add-h">
          <h2 id="add-h" className="text-lg font-semibold">
            Add an app
          </h2>
          <ConnectionForm />
        </section>
      </main>
    </AppShell>
  );
}
