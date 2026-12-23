import { ShowActiveTab } from "@/components/ShowActiveTab";
import { BookOpen, Building2, ChevronRight, Folder, FolderLock, Languages, Lock, MessageSquareText, Radio, SearchX, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { CourseFilters } from "@/components/CourseFilters";
import { ImportCourseDialog } from "@/components/ImportCourseDialog";
import { NewCourseButton } from "@/components/library/NewCourseDialog";
import { CourseMenu, DeletedCourseActions, FolderToolbar, NewFolderButton, ShortcutButton } from "@/components/library/LibraryControls";
import { atLeast, loadFolders } from "@/lib/access";
import { folderLevel } from "@/lib/access-rules";
import { requireUser, type SessionUser } from "@/lib/auth";
import { listLibrary, relative, TRASH_DAYS, type LibraryCourse, type LibraryFolder, type LibraryQuery, type LibraryView } from "@/lib/course-library";
import { prisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";
import { TEMPLATES } from "@/lib/templates";

export const metadata = { title: "Courses" };

type Search = { tab?: string; folder?: string; q?: string; owner?: string; status?: string; type?: string; sort?: string; view?: string; n?: string; import?: string };

/** Folders a person can add courses to, by path ("Team / Onboarding"), for the import dialog. */
async function importTargets(user: SessionUser) {
  const [rows, nodes] = await Promise.all([prisma.folder.findMany({ select: { id: true, name: true, parentId: true } }), loadFolders()]);
  const byId = new Map(rows.map((f) => [f.id, f]));
  const path = (id: string) => {
    const parts: string[] = [];
    for (let f = byId.get(id), i = 0; f && i < 32; f = f.parentId ? byId.get(f.parentId) : undefined, i++) parts.unshift(f.name);
    return parts.join(" / ");
  };
  return rows
    .filter((f) => atLeast(folderLevel(user, nodes, f.id), "edit"))
    .map((f) => ({ id: f.id, name: path(f.id) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Courses rendered per page: the rest come with "Show more" (a library of hundreds was a multi-megabyte page). */
const PAGE = 48;

const STATUSES = ["draft", "review", "live", "translation"] as const;
const SORTS = ["updated", "created", "title", "title-desc"] as const;
const TABS: { id: LibraryView; label: string; empty: string }[] = [
  { id: "all", label: "All", empty: "Courses you can open appear here." },
  { id: "mine", label: "My courses", empty: "Courses you create, and your private folders." },
  { id: "team", label: "Team folders", empty: "Team folders share every course in them with their members. Create one to work on courses together." },
  { id: "shared", label: "Shared with me", empty: "Courses other people share with you appear here." },
  { id: "shortcuts", label: "Shortcuts", empty: "Star a course or folder to keep it here and in the sidebar." },
  { id: "deleted", label: "Deleted", empty: `Deleted courses stay here for ${TRASH_DAYS} days, so you can restore them.` },
];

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

function Visibility({ c }: { c: LibraryCourse }) {
  return c.visibility === "ORG" ? (
    <span title="Everyone in the organization" className="inline-flex items-center">
      <Building2 size={13} aria-hidden />
      <span className="sr-only">Everyone in the organization</span>
    </span>
  ) : (
    <span title="Only people with access" className="inline-flex items-center">
      <Lock size={13} aria-hidden />
      <span className="sr-only">Only people with access</span>
    </span>
  );
}

function FolderCard({ f, href }: { f: LibraryFolder; href: string }) {
  const Icon = f.kind === "TEAM" ? FolderLock : Folder;
  return (
    <li className="relative">
      <Link href={href} className="card flex items-center gap-3 p-3.5 pr-12 transition hover:-translate-y-0.5 hover:shadow-[0_10px_28px_-14px_rgb(0_0_0/0.25)]">
        <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${f.kind === "TEAM" ? "bg-accent/10 text-accent" : "bg-black/[0.05] text-ink-2"}`} aria-hidden>
          <Icon size={19} />
        </span>
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[14px] font-semibold">{f.name}</span>
          <span className="mt-0.5 block truncate text-[12px] text-ink-3">
            {f.courses} course{f.courses === 1 ? "" : "s"}
            {f.folders ? ` · ${f.folders} folder${f.folders === 1 ? "" : "s"}` : ""}
            {f.kind === "TEAM" && (f.everyone ? " · everyone" : ` · ${f.members + 1} member${f.members === 0 ? "" : "s"}`)}
          </span>
        </span>
      </Link>
      <span className="absolute right-2.5 top-1/2 -translate-y-1/2">
        <ShortcutButton folderId={f.id} on={f.shortcut} label={f.name} />
      </span>
    </li>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tab = TABS.find((t) => t.id === sp.tab)?.id ?? "all";
  const query: LibraryQuery = {
    view: tab,
    folder: sp.folder,
    q: sp.q?.slice(0, 200),
    owner: sp.owner,
    status: STATUSES.find((s) => s === sp.status),
    type: sp.type === "course" || sp.type === "microlearning" || sp.type === "deck" ? sp.type : undefined,
    sort: SORTS.find((s) => s === sp.sort),
  };
  const importId = typeof sp.import === "string" ? sp.import.slice(0, 40) : undefined;
  const [lib, members, targets, kits, imported] = await Promise.all([
    listLibrary(user, importId ? { view: "all" } : query),
    prisma.user.findMany({ where: { courses: { some: { orgId: user.orgId } }, NOT: { id: user.id } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    user.role === "VIEWER" ? [] : importTargets(user),
    user.role === "VIEWER" ? [] : prisma.brandKit.findMany({ select: { id: true, name: true, isDefault: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] }),
    // "Open all" in the import status panel: the courses one bulk import made.
    importId ? prisma.importJob.findMany({ where: { batchId: importId, batch: { userId: user.id }, courseId: { not: null } }, select: { courseId: true } }) : null,
  ]);
  const { all, folder, path } = lib;
  const importedIds = imported ? new Set(imported.map((j) => j.courseId)) : null;
  const courses = importedIds ? lib.courses.filter((c) => importedIds.has(c.id)) : lib.courses;
  const folders = importedIds ? [] : lib.folders;
  const shown = Math.min(courses.length, Math.max(PAGE, Math.ceil((Number(sp.n) || PAGE) / PAGE) * PAGE));
  const page = courses.slice(0, shown);
  const layout = sp.view === "list" ? "list" : "grid";
  const filtered = !!(query.q || query.owner || query.status || query.type);
  // The tab a folder belongs to, for the breadcrumb and highlighted tab.
  const activeTab = folder ? (folder.kind === "TEAM" ? "team" : "mine") : tab;
  const tabInfo = TABS.find((t) => t.id === activeTab)!;
  const canAdd = !folder || folder.level === "edit" || folder.level === "manage";
  const keep = (extra: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ view: layout === "list" ? "list" : undefined, ...extra })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}` : "/";
  };
  const nothing = courses.length === 0 && folders.length === 0;
  // Owners who haven't finished (or skipped) first-run setup are offered it.
  const setupPending = user.role === "OWNER" && !(await orgSettings()).setupCompletedAt;

  return (
    <AppShell user={user} active="courses">
      <main className="mx-auto max-w-6xl px-6 py-8 lg:py-10">
        {setupPending && (
          <Link href="/welcome" className="card mb-6 flex items-center gap-3 px-4 py-3 text-sm transition hover:border-accent">
            <Sparkles size={18} className="shrink-0 text-accent" aria-hidden />
            <span className="min-w-0 flex-1">
              <strong className="font-semibold">Finish setting up Carmia</strong>
              <span className="text-ink-3"> · your organization&apos;s name and brand, email, and your team</span>
            </span>
            <ChevronRight size={16} className="shrink-0 text-ink-3" aria-hidden />
          </Link>
        )}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            {folder ? (
              <>
                <nav aria-label="Folder path" className="mb-1 flex flex-wrap items-center gap-1 text-[13px] text-ink-3">
                  <Link href={keep({ tab: activeTab })} className="hover:text-ink hover:underline">
                    {tabInfo.label}
                  </Link>
                  {path.map((p, i) => (
                    <span key={p.id} className="flex items-center gap-1">
                      <ChevronRight size={13} aria-hidden />
                      {i < path.length - 1 ? (
                        <Link href={keep({ folder: p.id })} className="hover:text-ink hover:underline">
                          {p.name}
                        </Link>
                      ) : (
                        <span aria-current="page" className="text-ink-2">
                          {p.name}
                        </span>
                      )}
                    </span>
                  ))}
                </nav>
                <h1 className="flex items-center gap-2.5 text-[28px] font-bold tracking-tight">
                  {folder.kind === "TEAM" ? <FolderLock size={24} className="text-accent" aria-hidden /> : <Folder size={24} className="text-ink-3" aria-hidden />}
                  <span className="truncate">{folder.name}</span>
                </h1>
              </>
            ) : importedIds ? (
              <>
                <nav aria-label="Folder path" className="mb-1 flex flex-wrap items-center gap-1 text-[13px] text-ink-3">
                  <Link href="/" className="hover:text-ink hover:underline">
                    Courses
                  </Link>
                  <ChevronRight size={13} aria-hidden />
                  <span aria-current="page" className="text-ink-2">
                    Import
                  </span>
                </nav>
                <h1 className="text-[28px] font-bold tracking-tight">Imported courses</h1>
              </>
            ) : (
              <h1 className="text-[28px] font-bold tracking-tight">Courses</h1>
            )}
            <p className="mt-1 text-sm text-ink-2" aria-live="polite">
              {importedIds
                ? `${courses.length} course${courses.length === 1 ? "" : "s"} from your import`
                : all === 0 && !folder
                ? user.role === "VIEWER" ? "" : "Create your first course, or bring in ones you have."
                : folder
                  ? `${courses.length} course${courses.length === 1 ? "" : "s"}${folders.length ? `, ${folders.length} folder${folders.length === 1 ? "" : "s"}` : ""}${folder.kind === "TEAM" ? (folder.everyone ? " · shared with everyone" : ` · shared with ${folder.members + 1} member${folder.members === 0 ? "" : "s"}`) : " · private"}`
                  : filtered
                    ? `${courses.length} of ${all} course${all === 1 ? "" : "s"}`
                    : tab === "all"
                      ? `${all} course${all === 1 ? "" : "s"}`
                      : `${courses.length} course${courses.length === 1 ? "" : "s"}${folders.length ? `, ${folders.length} folder${folders.length === 1 ? "" : "s"}` : ""}`}
            </p>
          </div>
          {user.role !== "VIEWER" && canAdd && (
            <div className="flex items-center gap-2">
              <ImportCourseDialog folder={folder ? { id: folder.id, name: targets.find((t) => t.id === folder.id)?.name ?? folder.name } : undefined} folders={targets} kits={kits} />
              <NewCourseButton templates={Object.entries(TEMPLATES).map(([id, t]) => ({ id, label: t.label, description: t.description }))} folder={folder ? { id: folder.id, name: folder.name } : undefined} />
            </div>
          )}
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-b border-line">
          <nav aria-label="Library" className="-mb-px flex gap-1 relative overflow-x-auto">
            {TABS.map((t) => {
              const on = activeTab === t.id;
              return (
                <Link
                  key={t.id}
                  href={keep({ tab: t.id === "all" ? undefined : t.id })}
                  aria-current={on && !folder ? "page" : undefined}
                  className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-[13.5px] font-semibold transition ${on ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink"}`}
                >
                  {t.label}
                </Link>
              );
            })}
            <ShowActiveTab />
          </nav>
          <div className="mb-2 flex flex-wrap gap-2">
            {folder ? (
              <FolderToolbar folder={folder} />
            ) : (
              user.role !== "VIEWER" &&
              (tab === "mine" || tab === "team") && <NewFolderButton kind={tab === "team" ? "TEAM" : "PRIVATE"} label={tab === "team" ? "New team folder" : "New folder"} />
            )}
          </div>
        </div>

        {(all > 0 || folder) && (
          <div className="mt-5">
            <CourseFilters members={members} />
          </div>
        )}

        {folders.length > 0 && (
          <section aria-label="Folders" className="mt-6">
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {folders.map((f) => (
                <FolderCard key={f.id} f={f} href={keep({ folder: f.id })} />
              ))}
            </ul>
          </section>
        )}

        {tab === "deleted" && !folder && courses.length > 0 ? (
          <div className="card mt-6 relative overflow-x-auto">
            <table className="w-full text-left text-[13.5px]">
              <caption className="sr-only">Deleted courses</caption>
              <thead className="border-b border-line text-[12px] font-semibold text-ink-3">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    Title
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Deleted
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Removed for good
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.map((c) => {
                  const left = Math.max(0, Math.ceil((+c.deletedAt! + TRASH_DAYS * 86_400_000 - Date.now()) / 86_400_000));
                  return (
                    <tr key={c.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-2.5 font-semibold">{c.title}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{relative(c.deletedAt!)}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{left <= 1 ? "Within a day" : `In ${left} days`}</td>
                      <td className="px-4 py-2">
                        <DeletedCourseActions id={c.id} title={c.title} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : nothing ? (
          <div className="card mt-6 grid place-items-center gap-2 px-6 py-16 text-center">
            {filtered ? <SearchX size={28} className="text-ink-3" aria-hidden /> : tab === "team" ? <Users size={28} className="text-ink-3" aria-hidden /> : <BookOpen size={28} className="text-ink-3" aria-hidden />}
            <p className="text-[15px] font-semibold">{filtered ? "No courses match" : folder ? "This folder is empty" : tab === "all" ? "No courses yet" : `Nothing in ${tabInfo.label} yet`}</p>
            <p className="max-w-md text-sm text-ink-2">{filtered ? "Try other words, or clear the filters. Search looks at course titles, descriptions and lesson titles." : folder ? "Create a course here, or move one in from its ⋯ menu." : tab === "all" && user.role !== "VIEWER" ? "Start with New course, or use Import to bring in Rise 360 courses, Word, PowerPoint, PDF or Markdown files." : tabInfo.empty}</p>
            {!filtered && !folder && tab === "all" && user.role !== "VIEWER" && (
              <p className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
                <Link href="/help/first-course" className="underline underline-offset-2">Create your first course</Link>
                <Link href="/help/switching-from-rise" className="underline underline-offset-2">Switching from Rise</Link>
              </p>
            )}
            {filtered && (
              <Link href={keep({ tab: tab === "all" ? undefined : tab, folder: folder?.id })} className="btn-ghost mt-2 h-9 border border-line px-3 text-sm">
                Clear filters
              </Link>
            )}
          </div>
        ) : courses.length === 0 ? null : layout === "list" ? (
          <div className="card mt-6 relative overflow-x-auto">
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
                  <th scope="col" className="px-2 py-2.5">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {page.map((c) => (
                  <tr key={c.id} className="border-b border-line last:border-0 hover:bg-black/[0.02]">
                    <td className="px-4 py-2.5">
                      <Link href={`/courses/${c.id}`} className="flex items-center gap-3 font-semibold text-ink hover:underline">
                        <span className="relative h-9 w-14 shrink-0 overflow-hidden rounded-md" style={{ background: `linear-gradient(135deg, ${c.color}, color-mix(in oklab, ${c.color} 55%, #000))` }} aria-hidden>
                          {c.cover && <img src={c.cover} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />}
                        </span>
                        <span className="min-w-0 truncate">{c.title}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="flex flex-wrap items-center gap-1 text-ink-3">
                        <Visibility c={c} />
                        <Badges c={c} />
                        {!c.live && !c.inReview && !c.translation && <span>Draft</span>}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">{c.micro ? "Microlearning" : c.deck ? "Training Deck" : c.lessons}</td>
                    <td className="px-4 py-2.5 text-ink-2">{c.owner.id === user.id ? "You" : c.owner.name}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{relative(c.updatedAt)}</td>
                    <td className="px-2 py-1.5">
                      <span className="flex items-center justify-end gap-1">
                        <ShortcutButton courseId={c.id} on={c.shortcut} label={c.title} />
                        <CourseMenu course={c} canCreate={user.role !== "VIEWER"} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {page.map((c) => (
              <li key={c.id} className="relative">
                <Link href={`/courses/${c.id}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.18)]">
                  <div className="relative aspect-[16/9] overflow-hidden" style={{ background: `linear-gradient(135deg, ${c.color}, color-mix(in oklab, ${c.color} 55%, #000))` }}>
                    {c.cover && (
                      <img src={c.cover} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                    )}
                    <span className="absolute left-3 top-3 flex flex-wrap gap-1">
                      <Badges c={c} />
                    </span>
                  </div>
                  <div className="p-4">
                    <h2 className="truncate font-semibold tracking-tight">{c.title}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-3">
                      <Visibility c={c} />
                      <span className="truncate">
                        {c.micro ? "Microlearning" : c.deck ? "Training Deck" : `${c.lessons} lesson${c.lessons === 1 ? "" : "s"}`} · edited {relative(c.updatedAt)}
                        {c.owner.id !== user.id && <> · {c.owner.name}</>}
                      </span>
                    </p>
                  </div>
                </Link>
                <span className="absolute right-2.5 top-2.5 flex gap-1.5">
                  <ShortcutButton courseId={c.id} on={c.shortcut} label={c.title} overlay />
                  <CourseMenu course={c} canCreate={user.role !== "VIEWER"} />
                </span>
              </li>
            ))}
          </ul>
        )}
        {shown < courses.length && (
          <div className="mt-8 flex flex-col items-center gap-2">
            <Link
              scroll={false}
              href={keep({ tab: tab === "all" ? undefined : tab, folder: folder?.id, q: query.q, owner: query.owner, status: query.status, type: query.type, sort: query.sort, n: String(shown + PAGE) })}
              className="btn-ghost h-10 border border-line px-4 text-sm"
            >
              Show more
            </Link>
            <p className="text-[13px] text-ink-3">
              Showing {shown} of {courses.length}
            </p>
          </div>
        )}
      </main>
    </AppShell>
  );
}
