"use client";

import { ArrowUpRight, BookOpen, Bot, Library, LayoutGrid, CircleHelp, Folder, FolderLock, LogOut, Menu, MessageSquareText, Palette, PanelLeftClose, PanelLeftOpen, Shield, Star, X, type LucideIcon, Images, Bell } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "@/app/actions";
import { Logo } from "./AuthCard";

export type NavSection = "courses" | "review" | "notifications" | "images" | "brand" | "banks" | "admin" | "account" | "connections" | "help";

interface Props {
  active?: NavSection;
  collapsed: boolean;
  user: { name: string; email: string; role: string };
  org: { name: string; logoSrc: string | null; tavoroUrl?: string | null };
  badges: { review: number; notifications?: number };
  shortcuts: { href: string; label: string; kind: "course" | "folder" | "team" }[];
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/**
 * The studio's left navigation. Wide screens: a sidebar that collapses to
 * icons (remembered in a cookie). Small screens: a top bar with a menu button
 * that opens the same navigation as a drawer.
 */
export function Sidebar({ active, collapsed: initial, user, org, badges, shortcuts }: Props) {
  const [collapsed, setCollapsed] = useState(initial);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  // Close the drawer on navigation.
  useEffect(() => setOpen(false), [pathname]);
  // Drawer: Escape closes it; focus moves in on open and back to the menu button on close.
  useEffect(() => {
    if (!open) return;
    const first = drawer.current?.querySelector<HTMLElement>("a, button");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      // Keep Tab inside the drawer while it's open.
      if (e.key === "Tab" && drawer.current) {
        const f = [...drawer.current.querySelectorAll<HTMLElement>("a[href], button:not([tabindex='-1'])")];
        const [a, z] = [f[0], f[f.length - 1]];
        if (e.shiftKey && document.activeElement === a) (e.preventDefault(), z?.focus());
        else if (!e.shiftKey && document.activeElement === z) (e.preventDefault(), a?.focus());
      }
    };
    window.addEventListener("keydown", onKey);
    const button = menuButton.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      button?.focus();
    };
  }, [open]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `cf_nav=${next ? "collapsed" : "open"}; path=/; max-age=31536000; samesite=lax`;
    document.querySelector(".cf-shell")?.toggleAttribute("data-collapsed", next);
  };

  const items: { id: NavSection; href: string; label: string; icon: LucideIcon; badge?: number; show?: boolean }[] = [
    { id: "courses", href: "/", label: "Courses", icon: BookOpen },
    { id: "review", href: "/review", label: "Review", icon: MessageSquareText, badge: badges.review },
    { id: "notifications", href: "/notifications", label: "Notifications", icon: Bell, badge: badges.notifications },
    { id: "images", href: "/images", label: "Images", icon: Images },
    { id: "banks", href: "/banks", label: "Question banks", icon: Library },
    { id: "brand", href: "/brand", label: "Brand kits", icon: Palette },
    { id: "connections", href: "/settings/connections", label: "AI connections", icon: Bot },
    { id: "admin", href: "/admin", label: "Admin", icon: Shield, show: user.role === "OWNER" },
  ];

  /** One navigation, rendered in the sidebar (wide) and the drawer (small). `narrow`: icons only. */
  const nav = (narrow: boolean) => (
    <div className="flex h-full flex-col">
      <div className={`flex h-14 shrink-0 items-center gap-2 ${narrow ? "justify-center px-2" : "pl-4 pr-11"}`}>
        <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label={narrow ? `${org.name}: courses` : undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {org.logoSrc ? <img src={org.logoSrc} alt="" className="size-7 shrink-0 rounded-md object-contain" /> : <Logo />}
          {!narrow && <span className="truncate text-[15px] font-bold tracking-tight">{org.name}</span>}
        </Link>
      </div>

      <nav aria-label="Main" className={`flex-1 space-y-0.5 overflow-y-auto py-2 ${narrow ? "px-2" : "px-3"}`}>
        {items
          .filter((i) => i.show !== false)
          .map((i) => {
            const on = active === i.id;
            return (
              <Link
                key={i.id}
                href={i.href}
                aria-current={on ? "page" : undefined}
                title={narrow ? i.label : undefined}
                className={`relative flex h-9 items-center gap-2.5 rounded-lg text-[14px] font-medium transition ${narrow ? "justify-center" : "px-2.5"} ${on ? "bg-black/[0.06] text-ink" : "text-ink-2 hover:bg-black/[0.04] hover:text-ink"}`}
              >
                <i.icon size={17} aria-hidden className="shrink-0" />
                <span className={narrow ? "sr-only" : "flex-1 truncate"}>{i.label}</span>
                {!!i.badge &&
                  (narrow ? (
                    <span className="absolute right-1 top-1 size-2 rounded-full bg-accent" aria-hidden />
                  ) : (
                    <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-[18px] text-accent-ink">{i.badge > 99 ? "99+" : i.badge}</span>
                  ))}
                {!!i.badge && <span className="sr-only">{i.id === "notifications" ? `, ${i.badge} unread` : `, ${i.badge} open comment${i.badge === 1 ? "" : "s"}`}</span>}
              </Link>
            );
          })}
        {shortcuts.length > 0 && (
          <div className="pt-4">
            {narrow ? (
              <div className="mx-auto mb-1 h-px w-6 bg-line" aria-hidden />
            ) : (
              <p className="flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-3">
                <Star size={11} aria-hidden /> SHORTCUTS
              </p>
            )}
            <ul aria-label="Shortcuts" className="space-y-0.5">
              {shortcuts.map((s) => {
                const Icon = s.kind === "course" ? BookOpen : s.kind === "team" ? FolderLock : Folder;
                return (
                  <li key={s.href}>
                    <Link href={s.href} title={s.label} className={`flex h-8 items-center gap-2.5 rounded-lg text-[13px] text-ink-2 transition hover:bg-black/[0.04] hover:text-ink ${narrow ? "justify-center" : "px-2.5"}`}>
                      <Icon size={15} aria-hidden className="shrink-0 text-ink-3" />
                      <span className={narrow ? "sr-only" : "truncate"}>{s.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      <div className={`shrink-0 space-y-0.5 border-t border-line py-2 ${narrow ? "px-2" : "px-3"}`}>
        {org.tavoroUrl && (
          // Sign in with Tavoro (docs/TAVORO.md): back to the rest of the team's work.
          <a
            href={`${org.tavoroUrl}/dashboard`}
            title={narrow ? "Open Tavoro" : undefined}
            className={`flex h-9 items-center gap-2.5 rounded-lg text-[14px] font-medium text-ink-2 transition hover:bg-black/[0.04] hover:text-ink ${narrow ? "justify-center" : "px-2.5"}`}
          >
            <LayoutGrid size={17} aria-hidden className="shrink-0" />
            <span className={narrow ? "sr-only" : "flex-1"}>Tavoro</span>
            {!narrow && <ArrowUpRight size={14} aria-hidden className="shrink-0 opacity-60" />}
          </a>
        )}
        <Link
          href="/help"
          aria-current={active === "help" ? "page" : undefined}
          title={narrow ? "Help" : undefined}
          className={`flex h-9 items-center gap-2.5 rounded-lg text-[14px] font-medium transition ${narrow ? "justify-center" : "px-2.5"} ${active === "help" ? "bg-black/[0.06] text-ink" : "text-ink-2 hover:bg-black/[0.04] hover:text-ink"}`}
        >
          <CircleHelp size={17} aria-hidden className="shrink-0" />
          <span className={narrow ? "sr-only" : ""}>Help</span>
        </Link>
        <Link
          href="/settings/account"
          aria-current={active === "account" ? "page" : undefined}
          title={narrow ? `${user.name} (account settings)` : undefined}
          className={`flex items-center gap-2.5 rounded-lg py-1.5 transition ${narrow ? "justify-center" : "px-2"} ${active === "account" ? "bg-black/[0.06]" : "hover:bg-black/[0.04]"}`}
        >
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[11.5px] font-bold text-accent-ink" aria-hidden>
            {initials(user.name)}
          </span>
          <span className={narrow ? "sr-only" : "min-w-0 flex-1 leading-tight"}>
            <span className="block truncate text-[13.5px] font-semibold text-ink">{user.name}</span>
            <span className="block truncate text-[12px] text-ink-3">{user.email}</span>
          </span>
        </Link>
        <form action={logoutAction}>
          <button title={narrow ? "Sign out" : undefined} className={`flex h-9 w-full items-center gap-2.5 rounded-lg text-[14px] font-medium text-ink-2 transition hover:bg-black/[0.04] hover:text-ink ${narrow ? "justify-center" : "px-2.5"}`}>
            <LogOut size={17} aria-hidden className="shrink-0" />
            <span className={narrow ? "sr-only" : ""}>Sign out</span>
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      {/* Wide screens: the sidebar. */}
      <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-line bg-white transition-[width] duration-200 lg:flex ${collapsed ? "w-[68px]" : "w-[248px]"}`}>
        {nav(collapsed)}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`absolute top-3.5 grid size-7 place-items-center rounded-md text-ink-3 transition hover:bg-black/[0.05] hover:text-ink ${collapsed ? "-right-3.5 border border-line bg-white shadow-sm" : "right-2"}`}
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </aside>

      {/* Small screens: a top bar and a drawer. */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden">
        <button ref={menuButton} type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="cf-drawer" className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-black/[0.05]">
          <Menu size={19} />
        </button>
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {org.logoSrc ? <img src={org.logoSrc} alt="" className="size-7 rounded-md object-contain" /> : <Logo />}
          <span className="truncate text-[15px] font-bold tracking-tight">{org.name}</span>
        </Link>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close menu" tabIndex={-1} className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div ref={drawer} id="cf-drawer" role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-white shadow-xl">
            {nav(false)}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-2 top-3.5 grid size-8 place-items-center rounded-md text-ink-3 hover:bg-black/[0.05] hover:text-ink">
              <X size={17} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
