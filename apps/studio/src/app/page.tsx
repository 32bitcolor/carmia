import { BookOpen, Languages, MessageSquareText, Plus, Radio, SearchX } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { CourseFilters } from "@/components/CourseFilters";
import { ImportCourseDialog } from "@/components/ImportCourseDialog";
import { requireUser } from "@/lib/auth";
import { listLibrary, relative, type LibraryCourse, type LibraryQuery } from "@/lib/course-library";
import { prisma } from "@/lib/db";
import { TEMPLATES } from "@/lib/templates";
import { createCourseAction } from "./actions";

export const metadata = { title: "Courses" };

type Search = { q?: string; owner?: string; status?: string; sort?: string; view?: string };

const STATUSES = ["draft", "review", "live", "translation"] as const;
const SORTS = ["updated", "created", "title", "title-desc"] as const;

function Badges({ c }: { c: LibraryCourse }) {
  const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold";
  return (
    <>
      {c.live && (
        <span className={`${pill} bg-emerald-100 text-emerald-900`}>
          <Radio size={11} aria-hidden /> Live
        </span>
      )}
      {c.inReview && (
        <span className={`${pill} bg-amber-100 text-amber-900`}>
          <MessageSquareText size={11} aria-hidden /> In review{c.openComments ? ` · ${c.openComments}` : ""}
          {c.openComments ? <span className="sr-only"> open comments</span> : null}
        </span>
      )}
      {c.translation && (
        <span className={`${pill} bg-sky-100 text-sky-900`}>
          <Languages size={11} aria-hidden /> {c.locale}
        </span>
      )}
    </>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const query: LibraryQuery = {
    q: sp.q?.slice(0, 200),
    owner: sp.owner,
    status: STATUSES.find((s) => s === sp.status),
    sort: SORTS.find((s) => s === sp.sort),
  };
  const [{ all, courses }, members] = await Promise.all([
    listLibrary(user.id, query),
    prisma.user.findMany({ where: { courses: { some: {} }, NOT: { id: user.id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const view = sp.view === "list" ? "list" : "grid";
  const filtered = !!(query.q || query.owner || query.status);

  return (
    <AppShell user={user} active="courses">
      <main className="mx-auto max-w-6xl px-6 py-8 lg:py-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Courses</h1>
            <p className="mt-1 text-sm text-ink-2" aria-live="polite">
              {all === 0 ? "Create your first course to get started." : filtered ? `${courses.length} of ${all} course${all === 1 ? "" : "s"}` : `${all} course${all === 1 ? "" : "s"}`}
            </p>
          </div>
          {user.role !== "VIEWER" && (
            <div className="flex flex-wrap items-end gap-3">
              <form action={createCourseAction} className="card flex flex-wrap items-end gap-3 p-3">
                <div>
                  <label className="label" htmlFor="title">
                    New course
                  </label>
                  <input className="field w-64" id="title" name="title" placeholder="Course title" />
                </div>
                <div>
                  <label className="label" htmlFor="template">
                    Start from
                  </label>
                  <select className="field w-72" id="template" name="template" defaultValue="blank">
                    {Object.entries(TEMPLATES).map(([id, t]) => (
                      <option key={id} value={id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <button className="btn-primary h-10">
                  <Plus size={16} /> Create
                </button>
              </form>
              <div className="card p-3">
                <ImportCourseDialog />
              </div>
            </div>
          )}
        </div>

        {all > 0 && (
          <div className="mt-8">
            <CourseFilters members={members} />
          </div>
        )}

        {filtered && courses.length === 0 ? (
          <div className="card mt-6 grid place-items-center gap-2 px-6 py-16 text-center">
            <SearchX size={28} className="text-ink-3" aria-hidden />
            <p className="text-[15px] font-semibold">No courses match</p>
            <p className="max-w-md text-sm text-ink-2">Try other words, or clear the filters. Search looks at course titles, descriptions and lesson titles.</p>
            <Link href={view === "list" ? "/?view=list" : "/"} className="btn-ghost mt-2 h-9 border border-line px-3 text-sm">
              Clear filters
            </Link>
          </div>
        ) : view === "list" ? (
          <div className="card mt-6 overflow-x-auto">
            <table className="w-full text-left text-[13.5px]">
              <caption className="sr-only">Courses</caption>
              <thead className="border-b border-line text-[12px] font-semibold text-ink-3">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    Title
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Lessons
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Owner
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id} className="border-b border-line last:border-0 hover:bg-black/[0.02]">
                    <td className="px-4 py-2.5">
                      <Link href={`/courses/${c.id}`} className="flex items-center gap-3 font-semibold text-ink hover:underline">
                        <span className="relative h-9 w-14 shrink-0 overflow-hidden rounded-md" style={{ background: `linear-gradient(135deg, ${c.color}, color-mix(in oklab, ${c.color} 55%, #000))` }} aria-hidden>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {c.cover && <img src={c.cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                        </span>
                        <span className="min-w-0 truncate">{c.title}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="flex flex-wrap gap-1">
                        <Badges c={c} />
                        {!c.live && !c.inReview && !c.translation && <span className="text-ink-3">Draft</span>}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{c.lessons}</td>
                    <td className="px-4 py-2.5 text-ink-2">{c.owner.id === user.id ? "You" : c.owner.name}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{relative(c.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <li key={c.id}>
                <Link href={`/courses/${c.id}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.18)]">
                  <div className="relative aspect-[16/9] overflow-hidden" style={{ background: `linear-gradient(135deg, ${c.color}, color-mix(in oklab, ${c.color} 55%, #000))` }}>
                    {c.cover && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.cover} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                    )}
                    <span className="absolute left-3 top-3 flex flex-wrap gap-1">
                      <Badges c={c} />
                    </span>
                  </div>
                  <div className="p-4">
                    <h2 className="truncate font-semibold tracking-tight">{c.title}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-3">
                      <BookOpen size={13} aria-hidden /> {c.lessons} lesson{c.lessons === 1 ? "" : "s"} · edited {relative(c.updatedAt)}
                      {c.owner.id !== user.id && <> · {c.owner.name}</>}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </AppShell>
  );
}
