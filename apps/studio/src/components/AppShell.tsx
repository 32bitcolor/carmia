import { cookies } from "next/headers";
import type { ReactNode } from "react";
import type { SessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { orgSettings } from "@/lib/org";
import { Sidebar, type NavSection } from "./Sidebar";

export const NAV_COOKIE = "cf_nav";

/**
 * The signed-in studio layout: a left sidebar (collapsible on wide screens,
 * a drawer on small ones) beside the page. The course editor keeps its own
 * full-width layout and doesn't use this.
 */
export async function AppShell({ user, active, children }: { user: SessionUser; active?: NavSection; children: ReactNode }) {
  const [org, jar, openComments] = await Promise.all([
    orgSettings(),
    cookies(),
    prisma.comment.count({ where: { status: "OPEN", parentId: null } }).catch(() => 0),
  ]);
  const collapsed = jar.get(NAV_COOKIE)?.value === "collapsed";
  return (
    <div className="cf-shell min-h-screen lg:grid lg:grid-cols-[auto_1fr]" data-collapsed={collapsed || undefined}>
      <Sidebar
        active={active}
        collapsed={collapsed}
        user={{ name: user.name, email: user.email, role: user.role }}
        org={{ name: org.name || "CourseForge", logoSrc: org.logoSrc ?? null }}
        badges={{ review: openComments }}
      />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
