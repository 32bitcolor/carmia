"use client";

import { Archive, ArchiveRestore, Brush, Copy, ExternalLink, History, Loader2, Pencil, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { imageUsageAction } from "@/app/capture-actions";
import { deleteImagesAction, organizeImagesAction, updateImageAction } from "@/app/image-actions";
import { ageLabel, type FolderView, type LibraryItem } from "@/lib/image-library-types";
import { RecaptureButton, type RecipeView } from "../capture/CaptureTools";
import { Modal } from "../library/Modal";

const DAY = { day: "numeric", month: "short", year: "numeric" } as const;
/** A date, in the reader's own time zone. The server doesn't know it, so the first draw says the UTC day (the same on both sides). */
export function LocalDate({ iso }: { iso: string }) {
  const [here, setHere] = useState(false);
  useEffect(() => setHere(true), []);
  return <time dateTime={iso}>{here ? new Date(iso).toLocaleDateString(undefined, DAY) : new Date(iso).toLocaleDateString("en-US", { ...DAY, timeZone: "UTC" })}</time>;
}
export const fmtBytes = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Folders as an indented list for selects: "Product › Admin Portal". */
export function folderOptions(folders: FolderView[]): { id: string; label: string; depth: number }[] {
  const kids = new Map<string | null, FolderView[]>();
  for (const f of folders) kids.set(f.parentId, [...(kids.get(f.parentId) ?? []), f]);
  const out: { id: string; label: string; depth: number }[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const f of kids.get(parent) ?? []) {
      out.push({ id: f.id, label: f.name, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** Labels as removable chips plus a text box (Enter or comma adds one), with suggestions. */
export function LabelInput({ id, value, onChange, suggestions }: { id: string; value: string[]; onChange: (v: string[]) => void; suggestions: string[] }) {
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const l = raw.replace(/\s+/g, " ").trim().slice(0, 40);
    if (l && !value.some((v) => v.toLowerCase() === l.toLowerCase())) onChange([...value, l]);
    setText("");
  };
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-control bg-white px-2 py-1 focus-within:ring-2 focus-within:ring-accent/40">
      {value.map((l) => (
        <span key={l} className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5 text-[12px] font-medium text-ink-2 ring-1 ring-line">
          {l}
          <button type="button" className="rounded-full text-ink-3 hover:text-ink" aria-label={`Remove label ${l}`} onClick={() => onChange(value.filter((v) => v !== l))}>
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        id={id}
        className="min-w-28 flex-1 bg-transparent py-1 text-[13px] outline-none"
        value={text}
        list={`${id}-list`}
        placeholder={value.length ? "" : "Add labels"}
        onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value.slice(0, -1)) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.preventDefault(), add(text));
          else if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id={`${id}-list`}>
        {suggestions.filter((s) => !value.includes(s)).map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

/** One image: preview, editable details, dates and freshness, where it's used, versions. */
export function ItemDetails({
  item,
  recipe,
  folders,
  labels,
  staleAfterDays,
  canEdit,
  onClose,
  onChanged,
  onEditRecipe,
}: {
  item: LibraryItem;
  recipe?: RecipeView;
  folders: FolderView[];
  labels: string[];
  staleAfterDays: number;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
  onEditRecipe?: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [alt, setAlt] = useState(item.alt);
  const [tags, setTags] = useState(item.labels);
  const [folderId, setFolderId] = useState(item.folderId ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [uses, setUses] = useState<{ courseId: string; courseTitle: string; lessonTitle?: string }[] | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void imageUsageAction(item.src).then((r) => setUses(r.ok ? (r.data ?? []) : []));
  }, [item.src]);
  const dirty = name !== item.name || alt !== item.alt || tags.join("\n") !== item.labels.join("\n") || folderId !== (item.folderId ?? "");
  const run = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, ok: string, close = false) => {
    setBusy(key);
    setError("");
    setMsg("");
    const r = await fn();
    setBusy(null);
    if (!r.ok) return setError(r.error ?? "Something went wrong.");
    setMsg(ok);
    onChanged();
    if (close) onClose();
  };
  const shot = item.kind === "screenshot";
  const facts: [string, React.ReactNode][] = [
    ["Type", shot ? `Screenshot of ${item.app?.name}` : item.capture ? "Saved from a capture" : "Uploaded or imported image"],
    ["Added", <span key="a"><LocalDate iso={item.addedAt} /> by {item.addedBy}</span>],
    ...(shot ? ([["Image updated", <span key="iu"><LocalDate iso={item.updatedAt} /> (version {item.versions})</span>]] as [string, React.ReactNode][]) : []),
    [
      shot ? "Last checked" : "Age",
      <span key="f" className={item.stale ? "font-semibold text-amber-800" : ""}>
        {shot ? <><LocalDate iso={item.checkedAt} /> ({ageLabel(item.ageDays)})</> : ageLabel(item.ageDays)}
        {item.stale && ` · stale (older than ${staleAfterDays} days)`}
      </span>,
    ],
    ["Size", `${item.width} × ${item.height} px · ${fmtBytes(item.bytes)}`],
    ...(item.capture
      ? ([
          [
            "Capture",
            <span key="c">
              <a href={item.capture.href} className="text-accent underline underline-offset-2">
                {item.capture.name}
              </a>
              {item.capture.latest > item.capture.version ? (
                <span className="block font-semibold text-amber-800">Shows version {item.capture.version}; the screen is at version {item.capture.latest}. Save it as an image again for the latest.</span>
              ) : (
                <span className="block text-ink-3">Version {item.capture.version} (the latest)</span>
              )}
            </span>,
          ],
        ] as [string, React.ReactNode][])
      : []),
    ...(shot && item.url ? ([["Page", <code key="u" className="break-all font-mono text-[12px]">{item.url}</code>]] as [string, React.ReactNode][]) : []),
  ];

  return (
    <Modal
      title={item.name}
      onClose={onClose}
      width={880}
      busy={!!busy}
      footer={
        canEdit ? (
          <>
            {!item.archived ? (
              <button type="button" className="btn-ghost mr-auto h-9 text-[13px]" disabled={!!busy} onClick={() => run("archive", () => organizeImagesAction([item.id], { archived: true }), "Archived.", true)}>
                <Archive size={14} /> Archive
              </button>
            ) : (
              <button type="button" className="btn-ghost mr-auto h-9 text-[13px]" disabled={!!busy} onClick={() => run("restore", () => organizeImagesAction([item.id], { archived: false }), "Restored.", true)}>
                <ArchiveRestore size={14} /> Restore
              </button>
            )}
            {uses !== null && uses.length === 0 && item.courses === 0 && (
              <button
                type="button"
                className="btn-ghost h-9 text-[13px] text-red-700 hover:bg-red-50"
                disabled={!!busy}
                onClick={() => {
                  if (!confirm(`Delete “${item.name}”? It isn't used in any course.${shot ? " Its earlier versions are archived." : ""}`)) return;
                  void run("delete", () => deleteImagesAction([item.id]), "Deleted.", true);
                }}
              >
                <Trash2 size={14} /> Delete
              </button>
            )}
            <button type="button" className="btn-primary h-9 px-4 text-[13.5px]" disabled={!dirty || !!busy} onClick={() => run("save", () => updateImageAction(item.id, { name, alt, labels: tags, folderId: folderId || null }), "Saved.")}>
              {busy === "save" && <Loader2 size={15} className="animate-spin" />} Save
            </button>
          </>
        ) : undefined
      }
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-[1.3fr_1fr]">
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.src} alt={item.alt} className="max-h-[52vh] w-full rounded-lg border border-line bg-canvas object-contain" />
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-2.5 py-1.5 font-mono text-[12px]">{item.src}</code>
            <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={() => (navigator.clipboard.writeText(item.src), setCopied(true))}>
              <Copy size={13} /> {copied ? "Copied" : "Copy address"}
            </button>
            <a className="btn-ghost h-8 px-2.5 text-[12.5px]" href={item.src} target="_blank" rel="noopener">
              <ExternalLink size={13} /> Open
            </a>
            {canEdit && !shot && !item.archived && (
              <Link className="btn-primary h-8 px-3 text-[12.5px]" href={`/images/edit/${item.src.replace("/assets/", "")}`}>
                <Brush size={13} aria-hidden="true" /> Edit image
              </Link>
            )}
          </div>
          {shot && recipe && canEdit && (
            <div className="flex flex-wrap gap-1">
              <RecaptureButton recipe={recipe} onDone={onChanged} />
              {onEditRecipe && (
                <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={onEditRecipe}>
                  <Pencil size={13} /> Edit recipe
                </button>
              )}
            </div>
          )}
          {recipe && recipe.versions.length > 1 && (
            <div>
              <h3 className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold">
                <History size={14} aria-hidden /> Versions
              </h3>
              <ol className="flex gap-2 relative overflow-x-auto pb-1">
                {recipe.versions.map((v) => (
                  <li key={v.version} className="w-32 shrink-0 text-[11.5px] text-ink-3">
                    <a href={v.src} target="_blank" rel="noopener" className="block overflow-hidden rounded-md border border-line">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.src} alt={`Version ${v.version}`} className="aspect-video w-full object-cover object-top" loading="lazy" />
                    </a>
                    v{v.version} · <LocalDate iso={v.at} />
                    {v.diff !== null && ` · ${Math.round(v.diff * 1000) / 10}% changed`}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <div className="space-y-4">
          {canEdit ? (
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="img-name">Name</label>
                <input className="field h-9 text-[13.5px]" id="img-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={180} />
              </div>
              <div>
                <label className="label" htmlFor="img-alt">
                  Alt text <span className="font-normal text-ink-3">(used when it&apos;s added to a course)</span>
                </label>
                <textarea className="field h-auto min-h-16 py-2 text-[13px]" id="img-alt" value={alt} onChange={(e) => setAlt(e.target.value)} maxLength={500} />
              </div>
              <div>
                <label className="label" htmlFor="img-labels">Labels</label>
                <LabelInput id="img-labels" value={tags} onChange={setTags} suggestions={labels} />
              </div>
              <div>
                <label className="label" htmlFor="img-folder">Folder</label>
                <select className="field h-9 text-[13.5px]" id="img-folder" value={folderId} onChange={(e) => setFolderId(e.target.value)}>
                  <option value="">No folder</option>
                  {folderOptions(folders).map((f) => (
                    <option key={f.id} value={f.id}>
                      {"  ".repeat(f.depth)}
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            item.labels.length > 0 && <p className="text-[13px] text-ink-2">Labels: {item.labels.join(", ")}</p>
          )}
          <dl className="space-y-1.5 text-[13px]">
            {facts.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[7.5rem_1fr] gap-2">
                <dt className="text-ink-3">{k}</dt>
                <dd className="text-ink-2">{v}</dd>
              </div>
            ))}
          </dl>
          <div>
            <h3 className="mb-1.5 text-[13px] font-semibold">Used in</h3>
            {uses === null ? (
              <p className="text-[13px] text-ink-3">Looking…</p>
            ) : uses.length ? (
              <ul className="space-y-1 text-[13px]">
                {uses.map((u, i) => (
                  <li key={i}>
                    <Link href={`/courses/${u.courseId}`} className="font-medium text-accent hover:underline">
                      {u.courseTitle}
                    </Link>
                    {u.lessonTitle && <span className="text-ink-3"> · {u.lessonTitle}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-ink-3">{item.courses ? "Earlier versions are used in courses you can't open." : "Not used in any course you can open."}</p>
            )}
          </div>
          {error && (
            <p role="alert" className="text-[13px] text-red-700">
              {error}
            </p>
          )}
          <p role="status" className="text-[13px] text-emerald-800">
            {msg}
          </p>
        </div>
      </div>
    </Modal>
  );
}
