import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "@carmia/blocks/styles.css";
import "./canvas.css";
import { notFound } from "next/navigation";
import { CourseWorkspace } from "@/components/editor/CourseWorkspace";
import { ImportPanel } from "@/components/import/ImportPanel";
import { courseAccess } from "@/lib/access";
import { followToOrg, requireUser } from "@/lib/auth";
import { orgOfCourse } from "@/lib/org-links";
import { listKits } from "@/lib/brand-kits";
import { prisma } from "@/lib/db";
import { readPreferences } from "@/lib/preferences";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const id = (await params).id;
  if ((await courseAccess(user, id)) === "none") return { title: "Course" };
  const c = await prisma.course.findUnique({ where: { id }, select: { title: true } });
  return { title: c?.title ?? "Course" };
}

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ comments?: string; share?: string; lesson?: string; block?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const level = await courseAccess(user, id);
  if (level === "none") {
    // A link to a course in another of your organizations switches to it (and you land on the course).
    await followToOrg(user, await orgOfCourse(id), `/courses/${id}`);
    notFound();
  }
  const kits = (await listKits()).map(({ id, name, version, isDefault, kit }) => ({
    id, name, version, isDefault,
    logo: (kit.logo.primary ?? kit.logo.mark ?? kit.logo.onDark)?.src,
    colors: [kit.colors.primary, kit.colors.secondary, kit.colors.accent, kit.colors.neutral].filter((c): c is string => !!c),
    headingColor: kit.colors.heading,
    heading: { family: kit.typography.heading.family, weight: kit.typography.heading.weight, fallback: kit.typography.heading.fallback },
    body: { family: kit.typography.body.family, fallback: kit.typography.body.fallback },
    faces: [...kit.typography.heading.faces, ...kit.typography.body.faces].slice(0, 12),
    mode: kit.mode,
    locked: kit.locks.length > 0,
  }));
  const prefs = readPreferences((await prisma.user.findUnique({ where: { id: user.id }, select: { preferences: true } }))?.preferences);
  const sp = await searchParams;
  return (
    <>
      <CourseWorkspace courseId={id} collabUrl={process.env.COLLAB_PUBLIC_URL ?? "ws://localhost:3200"} user={{ id: user.id, name: user.name, role: level === "view" ? "VIEWER" : user.role }} access={level} kits={kits} prefs={prefs} startWithComments={sp.comments === "1"} startWithShare={sp.share === "1"} startAt={sp.lesson ? { lessonId: sp.lesson, blockId: sp.block } : undefined} />
      {/* Bulk imports keep reporting while you edit one of the new courses. */}
      <ImportPanel />
    </>
  );
}
