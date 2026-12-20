import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { switchableOrgs, type SessionUser } from "@/lib/auth";
import { courseAccess, listedCourseIds, loadFolders } from "@/lib/access";
import { folderLevel } from "@/lib/access-rules";
import { prisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";
import { ImportPanel } from "./import/ImportPanel";
import { Sidebar, type NavSection } from "./Sidebar";

export const NAV_COOKIE = "cf_nav";

/**
 * The signed-in studio layout: a left sidebar (collapsible on wide screens,
 * a drawer on small ones) beside the page. The course editor keeps its own
 * full-width layout and doesn't use this.
 */
export async function AppShell({ user, active, children }: { user: SessionUser; active?: NavSection; children: ReactNode }) {
  const [org, jar, openComments, starred, folders, unread, orgs] = await Promise.all([
    orgSettings(),
    cookies(),
    listedCourseIds(user)
      .then(async (ids) => (await prisma.comment.count({ where: { status: "OPEN", parentId: null, courseId: { in: ids } } })) + (await prisma.fileComment.count({ where: { status: "OPEN", parentId: null, fileReview: { deletedAt: null } } })))
      .catch(() => 0),
    prisma.shortcut.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" }, take: 30, include: { course: { select: { id: true, title: true } }, folder: { select: { id: true, name: true, kind: true } } } }).catch(() => []),
    loadFolders(),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }).catch(() => 0),
    switchableOrgs(user).catch(() => []),
  ]);
  // Only shortcuts to things this person can still open.
  const shortcuts: { href: string; label: string; kind: "course" | "folder" | "team" }[] = [];
  for (const s of starred) {
    if (s.course && (await courseAccess(user, s.course.id)) !== "none") shortcuts.push({ href: `/courses/${s.course.id}`, label: s.course.title, kind: "course" });
    else if (s.folder && folderLevel(user, folders, s.folder.id) !== "none") shortcuts.push({ href: `/?folder=${s.folder.id}`, label: s.folder.name, kind: s.folder.kind === "TEAM" ? "team" : "folder" });
    if (shortcuts.length >= 8) break;
  }
  const collapsed = jar.get(NAV_COOKIE)?.value === "collapsed";
  return (
    <div className="cf-shell min-h-dvh lg:grid lg:grid-cols-[auto_1fr]" data-collapsed={collapsed || undefined}>
      <Sidebar
        active={active}
        collapsed={collapsed}
        user={{ name: user.name, email: user.email, role: user.role }}
        org={{ name: org.name || "Carmia", logoSrc: org.logoSrc ?? null }}
        orgs={orgs}
        orgId={user.orgId}
        badges={{ review: openComments, notifications: unread }}
        shortcuts={shortcuts}
      />
      <div className="min-w-0">{children}</div>
      <ImportPanel />
    </div>
  );
}
