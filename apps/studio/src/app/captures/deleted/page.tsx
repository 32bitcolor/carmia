import { Trash2 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { DeletedCaptureActions } from "@/components/captures/DeleteCaptures";
import { requireUser } from "@/lib/auth";
import { CAPTURE_TRASH_DAYS, listDeletedCaptures } from "@/lib/capture-trash";
import { timeAgo } from "@/lib/format";

export const metadata = { title: "Deleted captures" };

export default async function DeletedCapturesPage() {
  const user = await requireUser();
  if (user.role === "VIEWER") redirect("/captures");
  const rows = await listDeletedCaptures(user);
  return (
    <AppShell user={user} active="captures">
      <main className="mx-auto max-w-5xl space-y-6 px-6 py-8 lg:py-10">
        <div>
          <p className="text-[13px] text-ink-3">
            <Link href="/captures" className="underline underline-offset-2">
              Captures
            </Link>{" "}
            / Deleted
          </p>
          <h1 className="mt-1 text-[28px] font-bold tracking-tight">Deleted captures</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">Collections and screens stay here for {CAPTURE_TRASH_DAYS} days, so you can restore them. A collection comes back with its screens, their versions and edits.</p>
        </div>
        {rows.length === 0 ? (
          <section className="grid place-items-center rounded-2xl border border-dashed border-line bg-white px-6 py-16 text-center">
            <Trash2 className="size-7 text-ink-3" aria-hidden="true" />
            <p className="mt-2 text-sm text-ink-2">Nothing deleted in the last {CAPTURE_TRASH_DAYS} days.</p>
          </section>
        ) : (
          <div className="card relative overflow-x-auto" tabIndex={0} role="region" aria-label="Deleted captures">
            <table className="w-full text-left text-[13.5px]">
              <caption className="sr-only">Deleted captures</caption>
              <thead className="border-b border-line text-[12px] font-semibold text-ink-3">
                <tr>
                  <th scope="col" className="px-4 py-2.5">Name</th>
                  <th scope="col" className="px-4 py-2.5">Deleted</th>
                  <th scope="col" className="px-4 py-2.5">Removed for good</th>
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <span className="block font-semibold">{r.name}</span>
                      <span className="block text-[12.5px] text-ink-3">
                        {r.kind === "collection" ? "Collection" : "Screen"} · {r.detail}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-ink-2">
                      {timeAgo(r.deletedAt)}
                      {r.by && ` by ${r.by}`}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-ink-2">{r.left <= 1 ? "Within a day" : `In ${r.left} days`}</td>
                    <td className="px-4 py-2">
                      <DeletedCaptureActions kind={r.kind} id={r.id} name={r.name} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </AppShell>
  );
}
