import "@fontsource-variable/manrope";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/dm-sans";
import "@courseforge/blocks/styles.css";
import "./canvas.css";
import { notFound } from "next/navigation";
import { CourseWorkspace } from "@/components/CourseWorkspace";
import { requireUser } from "@/lib/auth";
import { listKits } from "@/lib/brand-kits";
import { prisma } from "@/lib/db";
import { readPreferences } from "@/lib/preferences";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const c = await prisma.course.findUnique({ where: { id: (await params).id }, select: { title: true } });
  return { title: c?.title ?? "Course" };
}

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ comments?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!(await prisma.course.findUnique({ where: { id }, select: { id: true } }))) notFound();
  const kits = (await listKits()).map((k) => ({ id: k.id, name: k.name, version: k.version }));
  const prefs = readPreferences((await prisma.user.findUnique({ where: { id: user.id }, select: { preferences: true } }))?.preferences);
  return <CourseWorkspace courseId={id} collabUrl={process.env.COLLAB_PUBLIC_URL ?? "ws://localhost:3200"} user={{ id: user.id, name: user.name, role: user.role }} kits={kits} prefs={prefs} startWithComments={(await searchParams).comments === "1"} />;
}
