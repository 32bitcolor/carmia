import { Y, tryReadCourse } from "@courseforge/collab";
import { PRESETS } from "@courseforge/design";
import { BookOpen, LogOut, Plus } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/AuthCard";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { TEMPLATES } from "@/lib/templates";
import { createCourseAction, logoutAction } from "./actions";

export const metadata = { title: "Courses" };

function relative(d: Date) {
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export default async function Dashboard() {
  const user = await requireUser();
  const rows = await prisma.course.findMany({ orderBy: { updatedAt: "desc" }, include: { owner: { select: { name: true } } } });
  const courses = rows.map((r) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, new Uint8Array(r.yjsState));
    const c = tryReadCourse(doc);
    const preset = PRESETS[c?.theme.preset ?? "meridian"] ?? PRESETS.meridian!;
    return { ...r, lessons: c?.lessons.length ?? 0, cover: c?.cover.image?.src, color: c?.theme.brand.primary ?? preset.primary };
  });

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-line bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[15px] font-bold tracking-tight">CourseForge</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="text-ink-3">{user.name}</span>
            <form action={logoutAction}>
              <button className="btn-ghost" aria-label="Sign out">
                <LogOut size={16} />
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight">Courses</h1>
            <p className="mt-1 text-sm text-ink-3">{courses.length === 0 ? "Create your first course to get started." : `${courses.length} course${courses.length === 1 ? "" : "s"}`}</p>
          </div>
          {user.role !== "VIEWER" && (
            <form action={createCourseAction} className="card flex flex-wrap items-end gap-3 p-3">
              <div>
                <label className="label" htmlFor="title">New course</label>
                <input className="field w-64" id="title" name="title" placeholder="Course title" />
              </div>
              <div>
                <label className="label" htmlFor="template">Start from</label>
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
          )}
        </div>

        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((c) => (
            <li key={c.id}>
              <Link href={`/courses/${c.id}`} className="card group block overflow-hidden transition hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgb(0_0_0/0.18)]">
                <div className="relative aspect-[16/9] overflow-hidden" style={{ background: `linear-gradient(135deg, ${c.color}, color-mix(in oklab, ${c.color} 55%, #000))` }}>
                  {c.cover && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.cover} alt="" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]" />
                  )}
                </div>
                <div className="p-4">
                  <h2 className="truncate font-semibold tracking-tight">{c.title}</h2>
                  <p className="mt-1 flex items-center gap-1.5 text-[13px] text-ink-3">
                    <BookOpen size={13} /> {c.lessons} lesson{c.lessons === 1 ? "" : "s"} · edited {relative(c.updatedAt)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
