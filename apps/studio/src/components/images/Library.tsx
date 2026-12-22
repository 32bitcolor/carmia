"use client";

import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Images,
  Inbox,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  History,
  RefreshCw,
  ScanSearch,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { startRefreshAction } from "@/app/capture-actions";
import { createFolderAction, deleteFolderAction, deleteImagesAction, moveFolderAction, organizeImagesAction, renameFolderAction } from "@/app/image-actions";
import { ageLabel, PAGE, SORTS, type FolderView, type LibraryFilters, type LibraryItem } from "@/lib/image-library-types";
import { CaptureDialog, RefreshAllButton, type RecipeView } from "../capture/CaptureTools";
import { CrawlDialog } from "../capture/CrawlDialog";
import { Modal } from "../library/Modal";
import { fmtBytes, folderOptions, ItemDetails, LocalDate } from "./ItemDetails";
import { keepOriginalImages, setKeepOriginalImages } from "@/lib/upload";

export interface LibraryProps {
  filters: LibraryFilters;
  items: LibraryItem[];
  total: number;
  totals: { all: number; unfiled: number; archived: number; stale: number; unused: number };
  folders: FolderView[];
  labels: { label: string; count: number }[];
  apps: { id: string; name: string }[];
  staleAfterDays: number;
  /** Screen capture is on (lib/features.ts): show run history, new screenshots and refreshes. */
  capture: boolean;
  recipes: Record<string, RecipeView>;
  profiles: { id: string; name: string; startUrl: string }[];
  canEdit: boolean;
  isOwner: boolean;
  /** A screenshot run in progress (refresh, schedule or capture every page). */
  activeRun?: { id: string; text: string; pct: number | null } | null;
}

const DRAG = "application/x-courseforge-images";
const sel = "field h-9 w-auto! max-w-full pr-8 text-[13px] max-sm:min-w-0 max-sm:flex-[1_1_40%]";
const menuItem = "flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] text-ink-2 transition hover:bg-black/[0.04] hover:text-ink disabled:opacity-50";

/** A button that opens a small panel (Escape or a click outside closes it). */
function Popover({ label, icon, children, disabled }: { label: string; icon: ReactNode; children: (close: () => void) => ReactNode; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>("[data-pop] input, [data-pop] button")?.focus();
    const down = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => (window.removeEventListener("mousedown", down), window.removeEventListener("keydown", key));
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" aria-expanded={open} disabled={disabled} onClick={() => setOpen((o) => !o)}>
        {icon} {label}
      </button>
      {open && (
        <div data-pop className="absolute left-0 top-9 z-40 max-h-80 w-64 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-[0_16px_40px_-12px_rgb(0_0_0/0.3)]">
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** Ask for a name (new folder, rename). */
function NameDialog({ title, initial = "", action, onClose }: { title: string; initial?: string; action: (name: string) => Promise<{ ok: boolean; error?: string }>; onClose: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    const r = await action(name);
    setBusy(false);
    if (!r.ok) return setError(r.error ?? "That didn't work.");
    onClose();
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary h-9 px-4" disabled={busy || !name.trim()} onClick={submit}>
            {busy && <Loader2 size={15} className="animate-spin" />} Save
          </button>
        </>
      }
    >
      <label className="label" htmlFor="name-dialog">
        Folder name
      </label>
      <input className="field" id="name-dialog" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && submit()} maxLength={80} autoFocus />
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {error}
        </p>
      )}
    </Modal>
  );
}

/** The image library: folders, search and filters, grid or list, bulk organizing, uploads. */
export function Library(p: LibraryProps) {
  const { filters: f } = p;
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [query, setQuery] = useState(f.q);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // ?open=<item id> opens an item's details (e.g. an image just saved from a capture).
  const [details, setDetails] = useState<LibraryItem | null>(() => p.items.find((i) => i.id === params.get("open")) ?? null);
  // Below 1024px the folder list folds away behind a toggle so the pictures come first.
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [editing, setEditing] = useState<RecipeView | "new" | null>(null);
  const [crawling, setCrawling] = useState(false);
  const [dialog, setDialog] = useState<null | { kind: "new-folder" | "rename" | "move-folder" | "delete-folder" }>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [keep, setKeep] = useState(false);
  useEffect(() => setKeep(keepOriginalImages()), []);

  const folderById = new Map(p.folders.map((x) => [x.id, x]));
  const current = folderById.get(f.folder);
  const children = p.folders.filter((x) => x.parentId === (current?.id ?? (f.folder === "all" ? null : "__none")));
  const trail: FolderView[] = [];
  for (let c = current; c; c = c.parentId ? folderById.get(c.parentId) : undefined) trail.unshift(c);
  const labelNames = p.labels.map((l) => l.label);

  // URL is the state: every filter change replaces the query string (and resets paging and selection).
  const set = (patch: Record<string, string | string[] | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
      else if (v) next.set(k, v);
    }
    if (!("limit" in patch)) next.delete("limit");
    setSelected(new Set());
    router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false });
  };
  useEffect(() => {
    const t = setTimeout(() => query !== f.q && set({ q: query.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  // Details stay in step with fresh data after an edit.
  useEffect(() => {
    if (details) setDetails(p.items.find((i) => i.id === details.id) ?? details);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.items]);

  const refresh = () => router.refresh();
  const ids = [...selected];
  const selItems = p.items.filter((i) => selected.has(i.id));
  const bulk = async (fn: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, ok: string) => {
    setBusy(true);
    setNote("");
    const r = await fn();
    setBusy(false);
    if (!r.ok) return setNote(r.error ?? "That didn't work.");
    setNote(ok);
    setSelected(new Set());
    refresh();
  };
  const moveTo = (ids: string[], folderId: string | null) => bulk(() => organizeImagesAction(ids, { folderId }), `Moved ${ids.length} image${ids.length === 1 ? "" : "s"} to ${folderId ? folderById.get(folderId)?.name : "no folder"}.`);
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const upload = async (files: File[]) => {
    const images = files.filter((x) => x.type.startsWith("image/"));
    if (!images.length) return setNote("Choose image files (PNG, JPEG, WebP, GIF or SVG).");
    setUploading({ done: 0, total: images.length });
    const failed: string[] = [];
    const folder = current?.id ? `&folder=${current.id}` : "";
    for (const [i, file] of images.entries()) {
      const r = await fetch(`/api/assets?name=${encodeURIComponent(file.name)}${folder}${keep ? "&keep=1" : ""}`, { method: "POST", headers: { "content-type": file.type }, body: file }).catch(() => null);
      if (!r?.ok) failed.push(file.name);
      setUploading({ done: i + 1, total: images.length });
    }
    setUploading(null);
    setNote(failed.length ? `Couldn't upload ${failed.join(", ")}.` : `Uploaded ${images.length} image${images.length === 1 ? "" : "s"}${current ? ` to ${current.name}` : ""}.`);
    refresh();
  };

  // Drag images onto a folder in the sidebar to move them (the whole selection if the dragged one is selected).
  const dragStart = (e: React.DragEvent, id: string) => {
    const moving = selected.has(id) ? ids : [id];
    e.dataTransfer.setData(DRAG, JSON.stringify(moving));
    e.dataTransfer.effectAllowed = "move";
  };
  const dropProps = (target: string | null) =>
    p.canEdit
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes(DRAG)) return;
            e.preventDefault();
            setDropTarget(target ?? "unfiled");
          },
          onDragLeave: () => setDropTarget(null),
          onDrop: (e: React.DragEvent) => {
            const raw = e.dataTransfer.getData(DRAG);
            setDropTarget(null);
            if (!raw) return;
            e.preventDefault();
            void moveTo(JSON.parse(raw) as string[], target);
          },
        }
      : {};

  const filterCount = [f.type !== "all", !!f.app, f.labels.length > 0, !!f.added, !!f.fresh, !!f.usage, !!f.q].filter(Boolean).length;
  const navLink = (key: string, label: string, icon: ReactNode, count: number, href: Record<string, string | null>, target?: string | null) => {
    const active = key === f.folder || (key === "stale" && f.fresh === "stale" && f.folder === "all") || (key === "unused" && f.usage === "unused" && f.folder === "all");
    const plain = key === "all" ? active && !f.fresh && !f.usage : active;
    return (
      <li key={key}>
        <button
          type="button"
          className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition ${plain ? "bg-accent/10 font-semibold text-ink" : "text-ink-2 hover:bg-black/[0.04]"} ${dropTarget === (target === null ? "unfiled" : target) && target !== undefined ? "ring-2 ring-accent" : ""}`}
          aria-current={plain ? "page" : undefined}
          onClick={() => set({ fresh: null, usage: null, ...href })}
          {...(target !== undefined && dropProps(target))}
        >
          {icon}
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span className="text-[11.5px] tabular-nums text-ink-3">{count}</span>
        </button>
      </li>
    );
  };
  const tree = (parent: string | null, depth: number): ReactNode[] =>
    p.folders
      .filter((x) => x.parentId === parent)
      .flatMap((x) => [
        <li key={x.id} style={{ paddingLeft: depth * 12 }}>
          <button
            type="button"
            className={`flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition ${f.folder === x.id ? "bg-accent/10 font-semibold text-ink" : "text-ink-2 hover:bg-black/[0.04]"} ${dropTarget === x.id ? "ring-2 ring-accent" : ""}`}
            aria-current={f.folder === x.id ? "page" : undefined}
            onClick={() => set({ folder: x.id, fresh: null, usage: null })}
            {...dropProps(x.id)}
          >
            <Folder size={14} aria-hidden className="shrink-0" />
            <span className="min-w-0 flex-1 truncate">{x.name}</span>
            <span className="text-[11.5px] tabular-nums text-ink-3">{x.count}</span>
          </button>
        </li>,
        ...tree(x.id, depth + 1),
      ]);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Images</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">{p.capture ? "Every picture in your courses and screenshots of your apps, in folders and with labels." : "Every picture in your courses, in folders and with labels."} Stale images (not updated or checked in {p.staleAfterDays} days) are flagged.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {p.capture && (
            <Link href="/images/runs" className="btn-ghost h-9 px-3 text-[13.5px]">
              <History size={15} aria-hidden /> Run history
            </Link>
          )}
          {p.isOwner && Object.keys(p.recipes).length > 0 && <RefreshAllButton />}
          {p.isOwner && p.profiles.length > 0 && (
            <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={() => setCrawling(true)}>
              <ScanSearch size={15} aria-hidden /> Capture every page
            </button>
          )}
          {p.canEdit && (
            <>
              <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={() => fileInput.current?.click()} disabled={!!uploading}>
                {uploading ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} aria-hidden />} {uploading ? `Uploading ${uploading.done} of ${uploading.total}…` : "Upload"}
              </button>
              <input ref={fileInput} type="file" accept="image/*" multiple hidden aria-hidden onChange={(e) => (void upload([...(e.target.files ?? [])]), (e.target.value = ""))} />
              <label className="flex items-center gap-1.5 text-[12.5px] text-ink-2" title="Optimized uploads are resized to 2400 px at most, metadata stripped, and saved as WebP. Keep the original for pixel-exact screenshots and diagrams.">
                <input type="checkbox" checked={keep} onChange={(e) => (setKeep(e.target.checked), setKeepOriginalImages(e.target.checked))} /> Keep original
              </label>
              {p.capture && <button type="button" className="btn-primary h-9 px-3.5 text-[13.5px]" onClick={() => setEditing("new")} disabled={!p.profiles.length} title={p.profiles.length ? undefined : "An organization owner adds apps to capture in Admin → Screen capture"}>
                <Camera size={16} aria-hidden /> New screenshot
              </button>}
            </>
          )}
        </div>
      </div>

      {p.activeRun && (
        <Link href={`/images/runs/${p.activeRun.id}`} className="card flex flex-wrap items-center gap-x-4 gap-y-2 border-accent/40 px-4 py-3 hover:border-accent">
          <Loader2 size={16} className="animate-spin text-accent" aria-hidden />
          <span className="text-[13.5px] font-semibold">Screenshot run in progress</span>
          <span className="text-[13px] text-ink-2">{p.activeRun.text}</span>
          {p.activeRun.pct !== null && (
            <span className="h-1.5 w-40 overflow-hidden rounded-full bg-canvas ring-1 ring-line" aria-hidden>
              <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(p.activeRun.pct, 3)}%` }} />
            </span>
          )}
          <span className="ml-auto text-[13px] font-semibold text-accent">View progress →</span>
        </Link>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <div className="lg:sticky lg:top-6 lg:self-start">
        <button type="button" className="btn-ghost h-9 w-full justify-between border border-line px-3 text-[13.5px] lg:hidden" aria-expanded={foldersOpen} aria-controls="image-folders" onClick={() => setFoldersOpen((o) => !o)}>
          <span className="flex items-center gap-2">
            <FolderOpen size={15} aria-hidden /> Folders and labels
          </span>
          <ChevronDown size={15} aria-hidden className={`transition-transform ${foldersOpen ? "rotate-180" : ""}`} />
        </button>
        <nav
          id="image-folders"
          aria-label="Image folders"
          className={`space-y-4 max-lg:mt-2 max-lg:rounded-xl max-lg:border max-lg:border-line max-lg:bg-white max-lg:p-2 ${foldersOpen ? "" : "max-lg:hidden"}`}
          onClick={(e) => (e.target as HTMLElement).closest("li button") && setFoldersOpen(false)}
        >
          <ul className="space-y-0.5">
            {navLink("all", "All images", <Images size={14} aria-hidden />, p.totals.all, { folder: null })}
            {navLink("unfiled", "Not in a folder", <Inbox size={14} aria-hidden />, p.totals.unfiled, { folder: "unfiled" }, null)}
            {navLink("stale", "Stale", <AlertTriangle size={14} aria-hidden />, p.totals.stale, { folder: null, fresh: "stale" })}
            {navLink("unused", "Not used in courses", <ScanSearch size={14} aria-hidden />, p.totals.unused, { folder: null, usage: "unused" })}
          </ul>
          <div>
            <div className="mb-1 flex items-center justify-between px-2">
              <h2 className="text-[11.5px] font-semibold uppercase tracking-wide text-ink-3">Folders</h2>
              {p.canEdit && (
                <button type="button" className="rounded p-1 text-ink-3 hover:bg-black/[0.05] hover:text-ink" aria-label="New folder" title="New folder" onClick={() => setDialog({ kind: "new-folder" })}>
                  <FolderPlus size={14} />
                </button>
              )}
            </div>
            {p.folders.length ? <ul className="space-y-0.5">{tree(null, 0)}</ul> : <p className="px-2 text-[12.5px] text-ink-3">No folders yet.</p>}
          </div>
          {p.labels.length > 0 && (
            <div>
              <h2 className="mb-1.5 px-2 text-[11.5px] font-semibold uppercase tracking-wide text-ink-3">Labels</h2>
              <div className="flex flex-wrap gap-1 px-1">
                {p.labels.slice(0, 24).map((l) => {
                  const on = f.labels.some((x) => x.toLowerCase() === l.label.toLowerCase());
                  return (
                    <button key={l.label} type="button" aria-pressed={on} onClick={() => set({ label: on ? f.labels.filter((x) => x.toLowerCase() !== l.label.toLowerCase()) : [...f.labels, l.label] })} className={`rounded-full px-2 py-0.5 text-[12px] ring-1 transition ${on ? "bg-accent text-white ring-accent" : "bg-white text-ink-2 ring-line hover:ring-ink-3"}`}>
                      {l.label} <span className={on ? "text-white/80" : "text-ink-3"}>{l.count}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <ul>{navLink("archived", "Archived", <Archive size={14} aria-hidden />, p.totals.archived, { folder: "archived" })}</ul>
        </nav>
        </div>

        <div
          className="min-w-0 space-y-4"
          onDragOver={(e) => p.canEdit && e.dataTransfer.types.includes("Files") && e.preventDefault()}
          onDrop={(e) => {
            if (!p.canEdit || !e.dataTransfer.files.length) return;
            e.preventDefault();
            void upload([...e.dataTransfer.files]);
          }}
        >
          {/* Where we are: a folder's breadcrumb and its actions, or the view's name. */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="library-view" className="flex flex-wrap items-center gap-1 text-[17px] font-semibold">
              {trail.length ? (
                <>
                  <button type="button" className="text-ink-3 hover:text-ink hover:underline" onClick={() => set({ folder: null })}>
                    All images
                  </button>
                  {trail.map((t, i) => (
                    <span key={t.id} className="flex items-center gap-1">
                      <ChevronRight size={15} className="text-ink-3" aria-hidden />
                      {i < trail.length - 1 ? (
                        <button type="button" className="text-ink-3 hover:text-ink hover:underline" onClick={() => set({ folder: t.id })}>
                          {t.name}
                        </button>
                      ) : (
                        <span>{t.name}</span>
                      )}
                    </span>
                  ))}
                </>
              ) : (
                { all: f.fresh === "stale" ? "Stale images" : f.usage === "unused" ? "Not used in courses" : "All images", unfiled: "Not in a folder", archived: "Archived" }[f.folder] ?? "Images"
              )}
            </h2>
            {current && p.canEdit && (
              <div className="flex flex-wrap gap-1">
                <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" onClick={() => setDialog({ kind: "new-folder" })}>
                  <FolderPlus size={14} /> New subfolder
                </button>
                <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" onClick={() => setDialog({ kind: "rename" })}>
                  <Pencil size={14} /> Rename
                </button>
                <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" onClick={() => setDialog({ kind: "move-folder" })}>
                  <FolderInput size={14} /> Move
                </button>
                <button type="button" className="btn-ghost h-8 px-2.5 text-[13px] text-red-700 hover:bg-red-50" onClick={() => setDialog({ kind: "delete-folder" })}>
                  <Trash2 size={14} /> Delete
                </button>
              </div>
            )}
          </div>

          {/* Search and filters. */}
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative w-full">
              <span className="sr-only">Search images</span>
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
              <input className="field h-9 pl-9 text-[13.5px]" type="search" placeholder="Search names, alt text, labels, pages…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <select aria-label="Type" className={sel} value={f.type} onChange={(e) => set({ type: e.target.value === "all" ? null : e.target.value })}>
              <option value="all">All types</option>
              <option value="screenshots">Screenshots</option>
              <option value="images">Uploads and imports</option>
            </select>
            {p.apps.length > 0 && (
              <select aria-label="App" className={sel} value={f.app} onChange={(e) => set({ app: e.target.value || null })}>
                <option value="">Any app</option>
                {p.apps.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
            <select aria-label="Added" className={sel} value={f.added} onChange={(e) => set({ added: e.target.value || null })}>
              <option value="">Added any time</option>
              <option value="7">Added in the last 7 days</option>
              <option value="30">Added in the last 30 days</option>
              <option value="90">Added in the last 90 days</option>
              <option value="365">Added in the last year</option>
              <option value="older">Added over a year ago</option>
            </select>
            <select aria-label="Freshness" className={sel} value={f.fresh} onChange={(e) => set({ fresh: e.target.value || null })}>
              <option value="">Any freshness</option>
              <option value="stale">Stale (over {p.staleAfterDays} days)</option>
              <option value="fresh">Fresh</option>
            </select>
            <select aria-label="Used in courses" className={sel} value={f.usage} onChange={(e) => set({ usage: e.target.value || null })}>
              <option value="">Used or not</option>
              <option value="used">Used in courses</option>
              <option value="unused">Not used in courses</option>
            </select>
            <select aria-label="Sort" className={sel} value={f.sort} onChange={(e) => set({ sort: e.target.value === "added" ? null : e.target.value })}>
              {SORTS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <div className="ml-auto flex rounded-lg border border-line bg-white p-0.5" role="group" aria-label="View">
              {(
                [
                  ["grid", LayoutGrid, "Grid"],
                  ["list", List, "List"],
                ] as const
              ).map(([v, Icon, l]) => (
                <button key={v} type="button" aria-pressed={f.view === v} aria-label={l} title={l} className={`grid size-8 place-items-center rounded-md ${f.view === v ? "bg-canvas text-ink" : "text-ink-3 hover:text-ink"}`} onClick={() => set({ view: v === "grid" ? null : v })}>
                  <Icon size={15} />
                </button>
              ))}
            </div>
          </div>
          {(filterCount > 0 || f.labels.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
              {f.labels.map((l) => (
                <button key={l} type="button" className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-2 py-0.5 font-medium text-ink" onClick={() => set({ label: f.labels.filter((x) => x !== l) })} aria-label={`Remove label filter ${l}`}>
                  <Tag size={11} aria-hidden /> {l} <X size={11} aria-hidden />
                </button>
              ))}
              <button type="button" className="text-accent hover:underline" onClick={() => (setQuery(""), set({ q: null, type: null, app: null, label: null, added: null, fresh: null, usage: null }))}>
                Clear filters
              </button>
            </div>
          )}

          {/* Subfolders of the folder being viewed (or top-level folders on All images). */}
          {(current || (f.folder === "all" && !filterCount)) && children.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4" aria-label="Folders here">
              {children.map((c) => (
                <li key={c.id}>
                  <button type="button" className={`card flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-[13.5px] hover:border-ink-3 ${dropTarget === c.id ? "ring-2 ring-accent" : ""}`} onClick={() => set({ folder: c.id })} {...dropProps(c.id)}>
                    <Folder size={16} className="shrink-0 text-ink-3" aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                    <span className="text-[12px] text-ink-3">{c.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] text-ink-3" role="status">
              {p.total} image{p.total === 1 ? "" : "s"}
              {p.total > p.items.length && `, showing ${p.items.length}`}
            </p>
            {p.canEdit && p.items.length > 0 && (
              <button type="button" className="text-[13px] text-accent hover:underline" onClick={() => setSelected(selected.size === p.items.length ? new Set() : new Set(p.items.map((i) => i.id)))}>
                {selected.size === p.items.length ? "Select none" : "Select all shown"}
              </button>
            )}
          </div>

          {/* Bulk actions for the selection. */}
          {selected.size > 0 && (
            <div className="sticky top-2 z-30 flex flex-wrap items-center gap-1 rounded-xl border border-line bg-white px-2 py-1.5 shadow-[0_12px_32px_-16px_rgb(0_0_0/0.35)]" role="region" aria-label="Selected images">
              <span className="px-2 text-[13px] font-semibold">{selected.size} selected</span>
              <Popover label="Move to…" icon={<FolderInput size={14} />} disabled={busy}>
                {(close) => (
                  <>
                    <button type="button" className={menuItem} onClick={() => (close(), void moveTo(ids, null))}>
                      <Inbox size={14} /> No folder
                    </button>
                    {folderOptions(p.folders).map((o) => (
                      <button key={o.id} type="button" className={menuItem} style={{ paddingLeft: 10 + o.depth * 14 }} onClick={() => (close(), void moveTo(ids, o.id))}>
                        <Folder size={14} /> {o.label}
                      </button>
                    ))}
                  </>
                )}
              </Popover>
              <Popover label="Label" icon={<Tag size={14} />} disabled={busy}>
                {(close) => <LabelPicker labels={labelNames} selected={selItems} onAdd={(l) => (close(), void bulk(() => organizeImagesAction(ids, { addLabels: [l] }), `Labeled ${ids.length} “${l}”.`))} onRemove={(l) => (close(), void bulk(() => organizeImagesAction(ids, { removeLabels: [l] }), `Removed “${l}” from ${ids.length}.`))} />}
              </Popover>
              {p.capture && p.isOwner && selItems.some((i) => i.kind === "screenshot") && (
                <button
                  type="button"
                  className="btn-ghost h-8 px-2.5 text-[13px]"
                  disabled={busy}
                  onClick={async () => {
                    const r = await startRefreshAction({ recipeIds: selItems.flatMap((i) => (i.recipeId ? [i.recipeId] : [])) });
                    if (r.ok) router.push(`/images/runs/${r.data!.runId}`);
                    else setNote(r.error);
                  }}
                >
                  <RefreshCw size={14} /> Refresh screenshots
                </button>
              )}
              {f.folder === "archived" ? (
                <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" disabled={busy} onClick={() => bulk(() => organizeImagesAction(ids, { archived: false }), `Restored ${ids.length}.`)}>
                  <ArchiveRestore size={14} /> Restore
                </button>
              ) : (
                <button type="button" className="btn-ghost h-8 px-2.5 text-[13px]" disabled={busy} onClick={() => bulk(() => organizeImagesAction(ids, { archived: true }), `Archived ${ids.length}. Find them under Archived.`)}>
                  <Archive size={14} /> Archive
                </button>
              )}
              <button
                type="button"
                className="btn-ghost h-8 px-2.5 text-[13px] text-red-700 hover:bg-red-50"
                disabled={busy}
                onClick={() => {
                  const used = selItems.filter((i) => i.courses).length;
                  if (!confirm(`Delete ${ids.length - used} image${ids.length - used === 1 ? "" : "s"} that no course uses?${used ? ` ${used} in use will be kept (archive them instead).` : ""}`)) return;
                  void bulk(async () => {
                    const r = await deleteImagesAction(ids);
                    return r.ok ? { ok: true, data: r.data } : r;
                  }, "Deleted the unused images.");
                }}
              >
                <Trash2 size={14} /> Delete unused
              </button>
              <button type="button" className="ml-auto rounded p-1.5 text-ink-3 hover:bg-black/[0.05] hover:text-ink" aria-label="Clear selection" onClick={() => setSelected(new Set())}>
                <X size={15} />
              </button>
            </div>
          )}
          <p role="status" aria-live="polite" className="text-[13px] text-ink-2 empty:hidden">
            {note}
          </p>

          {p.items.length === 0 ? (
            <div className="card p-10 text-center text-sm text-ink-2">
              {filterCount ? "No images match these filters." : f.folder === "archived" ? "Nothing archived." : current ? "This folder is empty. Drag images here, or upload into it." : "No images yet."}
            </div>
          ) : f.view === "grid" ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" aria-label="Images">
              {p.items.map((it) => (
                <li key={it.id} className={`card group relative overflow-hidden ${selected.has(it.id) ? "ring-2 ring-accent" : ""}`} draggable={p.canEdit} onDragStart={(e) => dragStart(e, it.id)}>
                  {p.canEdit && (
                    <label className={`absolute left-2 top-2 z-10 grid size-7 place-items-center rounded-md bg-white/95 shadow-sm ring-1 ring-black/10 transition ${selected.has(it.id) ? "opacity-100" : "opacity-0 focus-within:opacity-100 group-hover:opacity-100"}`}>
                      <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={selected.has(it.id)} onChange={() => toggle(it.id)} aria-label={`Select ${it.name}`} />
                    </label>
                  )}
                  <button type="button" className="block w-full text-left" onClick={() => setDetails(it)} aria-label={`Details: ${it.name}`}>
                    <span className="relative block aspect-[4/3] overflow-hidden border-b border-line bg-canvas">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={it.src} alt="" className={`h-full w-full ${it.kind === "screenshot" ? "object-cover object-top" : "object-contain"}`} loading="lazy" />
                      <span className="absolute bottom-1.5 right-1.5 flex gap-1">
                        {it.stale && <Badge tone="amber">Stale</Badge>}
                        {!it.courses && <Badge tone="gray">Unused</Badge>}
                      </span>
                    </span>
                    <span className="block space-y-0.5 px-3 py-2">
                      <span className="block truncate text-[13.5px] font-semibold">{it.name}</span>
                      <span className="block truncate text-[12px] text-ink-3">
                        {it.kind === "screenshot" ? `${it.app?.name} · checked ${ageLabel(it.ageDays)}` : <>Added <LocalDate iso={it.addedAt} /></>}
                      </span>
                      {it.labels.length > 0 && (
                        <span className="flex flex-wrap gap-1 pt-0.5">
                          {it.labels.slice(0, 3).map((l) => (
                            <span key={l} className="rounded-full bg-canvas px-1.5 text-[11px] text-ink-2 ring-1 ring-line">
                              {l}
                            </span>
                          ))}
                          {it.labels.length > 3 && <span className="text-[11px] text-ink-3">+{it.labels.length - 3}</span>}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="card relative overflow-x-auto">
              <table className="w-full text-[13px]">
                <caption className="sr-only">Images</caption>
                <thead className="border-b border-line bg-canvas text-left text-[12px] font-semibold text-ink-2">
                  <tr>
                    {p.canEdit && (
                      <th scope="col" className="w-10 px-3 py-2">
                        <span className="sr-only">Selected</span>
                      </th>
                    )}
                    <th scope="col" className="px-3 py-2">Image</th>
                    <th scope="col" className="px-3 py-2">Type</th>
                    <th scope="col" className="px-3 py-2">Folder</th>
                    <th scope="col" className="px-3 py-2">Labels</th>
                    <th scope="col" className="px-3 py-2">Added</th>
                    <th scope="col" className="px-3 py-2">Last checked</th>
                    <th scope="col" className="px-3 py-2">Courses</th>
                    <th scope="col" className="px-3 py-2 text-right">Size</th>
                  </tr>
                </thead>
                <tbody>
                  {p.items.map((it) => (
                    <tr key={it.id} className={`border-b border-line last:border-0 ${selected.has(it.id) ? "bg-accent/5" : ""}`} draggable={p.canEdit} onDragStart={(e) => dragStart(e, it.id)}>
                      {p.canEdit && (
                        <td className="px-3 py-2">
                          <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={selected.has(it.id)} onChange={() => toggle(it.id)} aria-label={`Select ${it.name}`} />
                        </td>
                      )}
                      <td className="px-3 py-2">
                        <button type="button" className="flex items-center gap-2.5 text-left" onClick={() => setDetails(it)}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={it.src} alt="" className="h-9 w-14 shrink-0 rounded border border-line bg-canvas object-cover object-top" loading="lazy" />
                          <span className="font-medium text-accent hover:underline">{it.name}</span>
                        </button>
                      </td>
                      <td className="px-3 py-2 text-ink-2">
                        {it.kind === "screenshot" ? "Screenshot" : "Upload"}
                        {it.app && <span className="block max-w-40 truncate text-[12px] text-ink-3">{it.app.name}</span>}
                      </td>
                      <td className="px-3 py-2 text-ink-2">{it.folderId ? folderById.get(it.folderId)?.name : "—"}</td>
                      <td className="px-3 py-2 text-ink-2">{it.labels.join(", ") || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-ink-2"><LocalDate iso={it.addedAt} /></td>
                      <td className={`whitespace-nowrap px-3 py-2 ${it.stale ? "font-semibold text-amber-800" : "text-ink-2"}`}>
                        {it.kind === "screenshot" ? ageLabel(it.ageDays) : "—"}
                        {it.stale && " · stale"}
                      </td>
                      <td className="px-3 py-2 text-ink-2">{it.courses || "—"}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink-2">{fmtBytes(it.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {p.total > p.items.length && (
            <div className="text-center">
              <button type="button" className="btn-ghost h-9 border border-line bg-white px-4 text-[13.5px]" onClick={() => set({ limit: String(f.limit + PAGE) })}>
                Show more ({p.total - p.items.length} left)
              </button>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {details && (
          <ItemDetails
            key={details.id}
            item={details}
            recipe={details.recipeId ? p.recipes[details.recipeId] : undefined}
            folders={p.folders}
            labels={labelNames}
            staleAfterDays={p.staleAfterDays}
            canEdit={p.canEdit}
            onClose={() => setDetails(null)}
            onChanged={refresh}
            onEditRecipe={details.recipeId && p.recipes[details.recipeId] ? () => (setEditing(p.recipes[details.recipeId!]!), setDetails(null)) : undefined}
          />
        )}
        {editing && <CaptureDialog recipe={editing === "new" ? undefined : editing} profiles={p.profiles} onClose={() => setEditing(null)} onSaved={refresh} />}
        {crawling && <CrawlDialog profiles={p.profiles} onClose={() => setCrawling(false)} />}
        {dialog?.kind === "new-folder" && <NameDialog title={current ? `New folder in ${current.name}` : "New folder"} action={async (n) => { const r = await createFolderAction(n, current?.id ?? null); if (r.ok) refresh(); return r; }} onClose={() => setDialog(null)} />}
        {dialog?.kind === "rename" && current && <NameDialog title={`Rename ${current.name}`} initial={current.name} action={async (n) => { const r = await renameFolderAction(current.id, n); if (r.ok) refresh(); return r; }} onClose={() => setDialog(null)} />}
        {dialog?.kind === "move-folder" && current && <MoveFolderDialog folder={current} folders={p.folders} onClose={() => (setDialog(null), refresh())} />}
        {dialog?.kind === "delete-folder" && current && (
          <Modal
            title={`Delete ${current.name}?`}
            onClose={() => setDialog(null)}
            footer={
              <>
                <button type="button" className="btn-ghost h-9" onClick={() => setDialog(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary h-9 bg-red-700 px-4 hover:bg-red-800"
                  onClick={async () => {
                    const r = await deleteFolderAction(current.id);
                    setDialog(null);
                    if (r.ok) set({ folder: current.parentId });
                  }}
                >
                  Delete folder
                </button>
              </>
            }
          >
            <p className="text-sm text-ink-2">Only the folder is deleted. Its images and subfolders move up to {current.parentId ? folderById.get(current.parentId)?.name : "the top level"}.</p>
          </Modal>
        )}
      </AnimatePresence>
    </>
  );
}

function Badge({ tone, children }: { tone: "amber" | "gray"; children: ReactNode }) {
  return <span className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold shadow-sm ${tone === "amber" ? "bg-amber-100 text-amber-900" : "bg-white/95 text-ink-2 ring-1 ring-line"}`}>{children}</span>;
}

/** Add a label to the selection (new or existing), or remove one it has. */
function LabelPicker({ labels, selected, onAdd, onRemove }: { labels: string[]; selected: LibraryItem[]; onAdd: (l: string) => void; onRemove: (l: string) => void }) {
  const [text, setText] = useState("");
  const onSome = [...new Set(selected.flatMap((i) => i.labels))];
  const matches = labels.filter((l) => !text || l.toLowerCase().includes(text.toLowerCase())).slice(0, 12);
  const exact = labels.some((l) => l.toLowerCase() === text.trim().toLowerCase());
  return (
    <div className="space-y-1 p-1">
      <label className="sr-only" htmlFor="bulk-label">
        Label
      </label>
      <input id="bulk-label" className="field h-8 text-[13px]" placeholder="Find or create a label" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && onAdd(text.trim())} />
      {text.trim() && !exact && (
        <button type="button" className={menuItem} onClick={() => onAdd(text.trim())}>
          <Tag size={14} /> Create “{text.trim()}”
        </button>
      )}
      {matches.map((l) => (
        <button key={l} type="button" className={menuItem} onClick={() => onAdd(l)}>
          <Tag size={14} /> {l}
        </button>
      ))}
      {onSome.length > 0 && (
        <>
          <div className="my-1 h-px bg-line" />
          <p className="px-2.5 text-[11.5px] font-semibold uppercase tracking-wide text-ink-3">Remove</p>
          {onSome.map((l) => (
            <button key={l} type="button" className={menuItem} onClick={() => onRemove(l)}>
              <X size={14} /> {l}
            </button>
          ))}
        </>
      )}
    </div>
  );
}

/** Move a folder under another (or to the top level). */
function MoveFolderDialog({ folder, folders, onClose }: { folder: FolderView; folders: FolderView[]; onClose: () => void }) {
  // Not into itself or its own subfolders.
  const inside = new Set([folder.id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders) if (f.parentId && inside.has(f.parentId) && !inside.has(f.id)) (inside.add(f.id), (grew = true));
  }
  const [to, setTo] = useState(folder.parentId ?? "");
  const [error, setError] = useState("");
  return (
    <Modal
      title={`Move ${folder.name}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary h-9 px-4"
            onClick={async () => {
              const r = await moveFolderAction(folder.id, to || null);
              if (!r.ok) return setError(r.error);
              onClose();
            }}
          >
            <Check size={15} /> Move
          </button>
        </>
      }
    >
      <label className="label" htmlFor="move-folder-to">
        Put it in
      </label>
      <select className="field" id="move-folder-to" value={to} onChange={(e) => setTo(e.target.value)}>
        <option value="">The top level</option>
        {folderOptions(folders)
          .filter((o) => !inside.has(o.id))
          .map((o) => (
            <option key={o.id} value={o.id}>
              {"  ".repeat(o.depth)}
              {o.label}
            </option>
          ))}
      </select>
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-red-700">
          {error}
        </p>
      )}
    </Modal>
  );
}
