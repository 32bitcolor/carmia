import { Library, Plus } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireUser } from "@/lib/auth";
import { listLibraryBanks } from "@/lib/library-banks";
import { createBlankLibraryBankAction } from "./actions";

export const metadata = { title: "Question banks" };

const KIND: Record<string, string> = { single: "single choice", multiple: "multiple choice", "fill-in": "fill-in", matching: "matching", ordering: "ordering", hotspot: "hotspot", numeric: "numeric", likert: "rating", reflection: "reflection" };

export default async function BanksPage() {
  const user = await requireUser();
  const banks = await listLibraryBanks();
  return (
    <AppShell user={user} active="banks">
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Question banks</h1>
            <p className="mt-1 max-w-2xl text-sm text-ink-2">
              Questions your whole team shares. Add a bank to any course and its quizzes draw random questions from it. When the bank improves, each course can update its copy; nothing changes in a course until its author chooses to.
            </p>
          </div>
          {user.role !== "VIEWER" && (
            <form action={createBlankLibraryBankAction} className="flex items-center gap-2">
              <input name="title" aria-label="New bank title" placeholder="Bank title" className="field h-9 w-56" />
              <button className="btn-primary h-9">
                <Plus size={15} /> New bank
              </button>
            </form>
          )}
        </div>

        {banks.length === 0 ? (
          <div className="card grid place-items-center gap-2 px-6 py-16 text-center">
            <p className="text-[15px] font-semibold">No shared banks yet</p>
            <p className="max-w-md text-sm text-ink-2">Create one here, or open a course&rsquo;s Question banks and choose &ldquo;Save to library&rdquo; to share a bank you&rsquo;ve already written.</p>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {banks.map((b) => (
              <li key={b.id}>
                <Link href={`/banks/${b.id}`} className="card group block h-full space-y-2 p-4 transition hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgb(0_0_0/0.18)]">
                  <p className="flex items-center gap-2 text-[15px] font-semibold">
                    <Library size={15} className="shrink-0 text-ink-3" aria-hidden /> <span className="truncate">{b.title}</span>
                  </p>
                  {b.description && <p className="line-clamp-2 text-[13px] text-ink-2">{b.description}</p>}
                  <p className="text-[13px] text-ink-3">
                    {b.questions} question{b.questions === 1 ? "" : "s"}
                    {Object.keys(b.kinds).length > 0 && ` · ${Object.entries(b.kinds).map(([k, n]) => `${n} ${KIND[k] ?? k}`).join(", ")}`}
                  </p>
                  <p className="text-[12.5px] text-ink-3">
                    Version {b.version} · {b.createdBy} · Updated {new Date(b.updatedAt).toLocaleDateString()}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
