import { Bot, LogOut, Palette, Settings, Users } from "lucide-react";
import Link from "next/link";
import { logoutAction } from "@/app/actions";
import type { SessionUser } from "@/lib/auth";
import { Logo } from "./AuthCard";

export function AppHeader({ user, active }: { user: SessionUser; active?: "courses" | "brand" | "members" | "account" | "connections" }) {
  const link = (on: boolean) => `btn-ghost h-8 px-2.5 ${on ? "bg-black/[0.05] text-ink" : ""}`;
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-white/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[15px] font-bold tracking-tight">CourseForge</span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1 text-sm">
            <Link href="/" className={link(active === "courses")} aria-current={active === "courses" ? "page" : undefined}>
              Courses
            </Link>
            <Link href="/brand" className={link(active === "brand")} aria-current={active === "brand" ? "page" : undefined}>
              <Palette size={15} /> Brand kits
            </Link>
            {user.role === "OWNER" && (
              <Link href="/settings/members" className={link(active === "members")} aria-current={active === "members" ? "page" : undefined}>
                <Users size={15} /> Members
              </Link>
            )}
            <Link href="/settings/connections" className={link(active === "connections")} aria-current={active === "connections" ? "page" : undefined}>
              <Bot size={15} /> AI connections
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-1 text-sm">
          <Link href="/settings/account" className={link(active === "account")} aria-current={active === "account" ? "page" : undefined}>
            <Settings size={15} /> {user.name}
          </Link>
          <form action={logoutAction}>
            <button className="btn-ghost h-8 px-2" aria-label="Sign out" title="Sign out">
              <LogOut size={16} />
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
