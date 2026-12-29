"use client";

import { BarChart3, Bell, BookOpen, Bot, Building2, Check, ChevronsUpDown, CircleHelp, Folder, FolderLock, Images, MousePointerClick, Library, LogOut, Menu, MessageSquareText, Moon, Palette, PanelLeftClose, PanelLeftOpen, Settings, Shield, Star, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { logoutAction, switchOrgAction } from "@/app/actions";
import { Logo } from "./AuthCard";
import { setAppearance, useDark } from "./use-dark";

export type NavSection = "courses" | "review" | "analytics" | "notifications" | "images" | "captures" | "brand" | "banks" | "admin" | "account" | "connections" | "help";

interface Props {
  active?: NavSection;
  collapsed: boolean;
  user: { name: string; email: string; role: string };
  org: { name: string; logoSrc: string | null };
  /** The organizations this person can switch to (the switcher shows when there's more than one). */
  orgs?: { id: string; name: string; role: string }[];
  orgId?: string;
  badges: { review: number; notifications?: number };
  shortcuts: {
    href: string;
    label: string;
    kind: "course" | "folder" | "team";
  }[];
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
export function Sidebar({ active, collapsed: initial, user, org, orgs = [], orgId, badges, shortcuts }: Props) {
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

  type Item = {
    id: NavSection;
    href: string;
    label: string;
    icon: LucideIcon;
    badge?: number;
    badgeLabel?: string;
  };
  // The navigation is grouped by what people come to do: their work, the
  // libraries the whole team shares, then settings at the bottom.
  const work: Item[] = [
    { id: "courses", href: "/", label: "Courses", icon: BookOpen },
    {
      id: "review",
      href: "/review",
      label: "In review",
      icon: MessageSquareText,
      badge: badges.review,
      badgeLabel: `open comment${badges.review === 1 ? "" : "s"}`,
    },
    { id: "analytics", href: "/analytics", label: "Analytics", icon: BarChart3 },
    {
      id: "notifications",
      href: "/notifications",
      label: "Notifications",
      icon: Bell,
      badge: badges.notifications,
      badgeLabel: "unread",
    },
  ];
  const library: Item[] = [
    { id: "images", href: "/images", label: "Images", icon: Images },
    { id: "captures", href: "/captures", label: "Captures", icon: MousePointerClick },
    { id: "banks", href: "/banks", label: "Question banks", icon: Library },
    { id: "brand", href: "/brand", label: "Brand kits", icon: Palette },
  ];
  const settings: Item[] = [
    {
      id: "connections",
      href: "/settings/connections",
      label: "AI connections",
      icon: Bot,
    },
    ...(user.role === "OWNER" ? [{ id: "admin" as const, href: "/admin", label: "Admin", icon: Shield }] : []),
    { id: "help", href: "/help", label: "Help", icon: CircleHelp },
  ];

  const row = (narrow: boolean, on = false) =>
    `relative flex h-9 items-center gap-2.5 rounded-lg text-[14px] font-medium transition ${narrow ? "justify-center" : "px-2.5"} ${on ? "bg-shade/[0.06] text-ink" : "text-ink-2 hover:bg-shade/[0.04] hover:text-ink"}`;

  const link = (i: Item, narrow: boolean) => {
    const on = active === i.id;
    const inner = (
      <>
        <i.icon size={17} aria-hidden className="shrink-0" />
        <span className={narrow ? "sr-only" : "flex-1 truncate"}>{i.label}</span>
        {!!i.badge &&
          (narrow ? (
            <span className="absolute right-1 top-1 size-2 rounded-full bg-accent" aria-hidden />
          ) : (
            <span className="rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-[18px] text-accent-ink" aria-hidden>
              {i.badge > 99 ? "99+" : i.badge}
            </span>
          ))}
        {!!i.badge && <span className="sr-only">{`, ${i.badge} ${i.badgeLabel}`}</span>}
      </>
    );
    return (
      <li key={i.id}>
        <Link href={i.href} aria-current={on ? "page" : undefined} title={narrow ? i.label : undefined} className={row(narrow, on)}>
          {inner}
        </Link>
      </li>
    );
  };

  /** A labeled group; when narrow, a thin divider stands in for the label. */
  const group = (label: string | null, narrow: boolean, children: React.ReactNode, icon?: React.ReactNode) => (
    <div className={label ? "pt-4" : ""}>
      {label &&
        (narrow ? (
          <div className="mx-auto mb-2 h-px w-6 bg-line" aria-hidden />
        ) : (
          <p className="flex items-center gap-1.5 px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wide text-ink-3" aria-hidden>
            {icon}
            {label}
          </p>
        ))}
      <ul aria-label={label ?? undefined} className="space-y-0.5">
        {children}
      </ul>
    </div>
  );

  /** One navigation, rendered in the sidebar (wide) and the drawer (small). `narrow`: icons only. */
  const nav = (narrow: boolean, drawer = false) => (
    <div className="flex h-full flex-col">
      <div className={`flex h-14 shrink-0 items-center gap-2 ${narrow ? "justify-center px-2" : "pl-4 pr-11"}`}>
        <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label={narrow ? `${org.name}: courses` : undefined}>
          {org.logoSrc ? <img src={org.logoSrc} alt="" className="size-7 shrink-0 rounded-md object-contain dark:bg-paper dark:p-0.5" /> : <Logo />}
          {!narrow && <span className="truncate text-[15px] font-bold tracking-tight">{org.name}</span>}
        </Link>
      </div>

      {/* One landmark for the whole navigation, settings and account included. */}
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col">
        <div className={`flex-1 overflow-y-auto py-2 ${narrow ? "px-2" : "px-3"}`}>
          {group(
            null,
            narrow,
            work.map((i) => link(i, narrow)),
          )}
          {group(
            "Library",
            narrow,
            library.map((i) => link(i, narrow)),
          )}
          {shortcuts.length > 0 &&
            group(
              "Shortcuts",
              narrow,
              shortcuts.map((s) => {
                const Icon = s.kind === "course" ? BookOpen : s.kind === "team" ? FolderLock : Folder;
                return (
                  <li key={s.href}>
                    <Link href={s.href} title={s.label} className={`flex h-8 items-center gap-2.5 rounded-lg text-[13px] text-ink-2 transition hover:bg-shade/[0.04] hover:text-ink ${narrow ? "justify-center" : "px-2.5"}`}>
                      <Icon size={15} aria-hidden className="shrink-0 text-ink-3" />
                      <span className={narrow ? "sr-only" : "truncate"}>{s.label}</span>
                    </Link>
                  </li>
                );
              }),
              <Star size={11} aria-hidden />,
            )}
        </div>

        <div className={`shrink-0 border-t border-line py-2 ${narrow ? "px-2" : "px-3"}`}>
          <ul aria-label="Settings and help" className="space-y-0.5">
            {settings.map((i) => link(i, narrow))}
            <li>
              <DarkModeSwitch narrow={narrow} className={row(narrow)} />
            </li>
          </ul>
          <AccountMenu narrow={narrow} beside={!drawer} user={user} org={org.name} orgs={orgs} orgId={orgId} active={active === "account"} />
        </div>
      </nav>
    </div>
  );

  return (
    <>
      {/* Wide screens: the sidebar. */}
      <aside className={`sticky top-0 z-30 hidden h-dvh shrink-0 flex-col border-r border-line bg-panel transition-[width] duration-200 lg:flex ${collapsed ? "w-[68px]" : "w-[248px]"}`}>
        {nav(collapsed)}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`absolute top-3.5 grid size-7 place-items-center rounded-md text-ink-3 transition hover:bg-shade/[0.05] hover:text-ink ${collapsed ? "-right-3.5 border border-line bg-panel shadow-sm" : "right-2"}`}
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </aside>

      {/* Small screens: a top bar and a drawer. */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-panel px-4 lg:hidden">
        <button ref={menuButton} type="button" onClick={() => setOpen(true)} aria-label="Open menu" aria-expanded={open} aria-controls="cf-drawer" className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-shade/[0.05]">
          <Menu size={19} />
        </button>
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {org.logoSrc ? <img src={org.logoSrc} alt="" className="size-7 rounded-md object-contain dark:bg-paper dark:p-0.5" /> : <Logo />}
          <span className="truncate text-[15px] font-bold tracking-tight">{org.name}</span>
        </Link>
      </header>
      {/* Above the import card (z-40), which on a phone would cover the bottom of the menu. */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" aria-label="Close menu" tabIndex={-1} className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <div ref={drawer} id="cf-drawer" role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] bg-panel shadow-xl">
            {nav(false, true)}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="absolute right-2 top-3.5 grid size-8 place-items-center rounded-md text-ink-3 hover:bg-shade/[0.05] hover:text-ink">
              <X size={17} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/** Light or dark, for this person on this device. The knob is placed by CSS, so it's right before the page's scripts run. */
function DarkModeSwitch({ narrow, className }: { narrow: boolean; className: string }) {
  const dark = useDark();
  return (
    <button type="button" role="switch" aria-checked={dark} title={narrow ? `Dark mode: ${dark ? "on" : "off"}` : undefined} onClick={() => setAppearance(dark ? "light" : "dark")} className={`${className} w-full text-left`}>
      <Moon size={17} aria-hidden className={`shrink-0 ${narrow ? "dark:fill-current" : ""}`} />
      <span className={narrow ? "sr-only" : "flex-1 truncate"}>Dark mode</span>
      {!narrow && (
        <span aria-hidden className="relative h-5 w-9 shrink-0 rounded-full bg-control transition dark:bg-accent">
          <span className="absolute top-0.5 left-0.5 size-4 rounded-full bg-panel shadow transition-transform motion-reduce:transition-none dark:translate-x-4" />
        </span>
      )}
    </button>
  );
}

/** The person's avatar at the foot of the sidebar: opens their account settings and sign-out. */
/** `beside`: the menu opens to the right of the sidebar (covering none of it); in the drawer it opens above. */
function AccountMenu({ narrow, beside, user, org, orgs, orgId, active }: { narrow: boolean; beside: boolean; user: Props["user"]; org: string; orgs: NonNullable<Props["orgs"]>; orgId?: string; active: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") (e.stopPropagation(), setOpen(false), button.current?.focus());
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = [...(wrap.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
        e.preventDefault();
      }
    };
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("mousedown", onDown);
    return () => (window.removeEventListener("keydown", onKey, true), window.removeEventListener("mousedown", onDown));
  }, [open]);
  const role = user.role === "OWNER" ? "Owner" : user.role === "VIEWER" ? "Viewer" : "Editor";
  const item = "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-medium text-ink-2 outline-none transition hover:bg-shade/[0.05] hover:text-ink focus-visible:bg-shade/[0.05] focus-visible:text-ink";
  return (
    <div ref={wrap} className="relative mt-1">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={narrow ? `${user.name}: account and sign out` : undefined}
        onClick={() => setOpen((o) => !o)}
        className={`flex w-full items-center gap-2.5 rounded-lg py-1.5 text-left transition ${narrow ? "justify-center" : "px-2"} ${active || open ? "bg-shade/[0.06]" : "hover:bg-shade/[0.04]"}`}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent text-[11.5px] font-bold text-accent-ink" aria-hidden>
          {initials(user.name)}
        </span>
        <span className={narrow ? "sr-only" : "min-w-0 flex-1 leading-tight"}>
          <span className="block truncate text-[13.5px] font-semibold text-ink">{user.name}</span>
          <span className="block truncate text-[12px] text-ink-3">{user.email}</span>
        </span>
        {!narrow && <ChevronsUpDown size={14} aria-hidden className="shrink-0 text-ink-3" />}
      </button>
      {open && (
        <div role="menu" aria-label="Account" className={`absolute z-50 w-60 rounded-xl border border-line bg-panel p-1.5 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.25)] ${beside ? "bottom-0 left-full ml-3" : "inset-x-0 bottom-full mb-2 w-auto"}`}>
          <div className="px-2.5 pb-2 pt-1.5">
            <p className="truncate text-[13.5px] font-semibold text-ink">{user.name}</p>
            <p className="truncate text-[12px] text-ink-3">{user.email}</p>
            <p className="mt-1 truncate text-[11.5px] font-semibold text-ink-3">{orgs.length > 1 ? `${role} in ${org}` : role}</p>
          </div>
          <div className="my-1 h-px bg-line" aria-hidden />
          {orgs.length > 1 && (
            <>
              <p className="px-2.5 pb-1 pt-1 text-[11px] font-semibold tracking-wide text-ink-3" id="cf-orgs-label">
                ORGANIZATIONS
              </p>
              <div role="group" aria-labelledby="cf-orgs-label">
                {orgs.map((o) => (
                  <form key={o.id} action={switchOrgAction}>
                    <input type="hidden" name="orgId" value={o.id} />
                    <button role="menuitemradio" aria-checked={o.id === orgId} className={item}>
                      <Building2 size={16} aria-hidden className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate text-left">{o.name}</span>
                      {o.id === orgId && <Check size={15} aria-hidden className="shrink-0 text-accent" />}
                    </button>
                  </form>
                ))}
              </div>
              <div className="my-1 h-px bg-line" aria-hidden />
            </>
          )}
          <Link role="menuitem" href="/settings/account" className={item} onClick={() => setOpen(false)}>
            <Settings size={16} aria-hidden className="shrink-0" /> Account settings
          </Link>
          <Link role="menuitem" href="/settings/account?tab=notifications" className={item} onClick={() => setOpen(false)}>
            <Bell size={16} aria-hidden className="shrink-0" /> Notification settings
          </Link>
          <form action={logoutAction}>
            <button role="menuitem" className={item}>
              <LogOut size={16} aria-hidden className="shrink-0" /> Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
