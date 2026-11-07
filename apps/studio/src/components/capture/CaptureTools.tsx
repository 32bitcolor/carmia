"use client";

import { Camera, Copy, ExternalLink, History, Loader2, Pencil, Plus, RefreshCw, ScanSearch, Search, Trash2, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createCaptureAction, deleteCaptureAction, imageUsageAction, startRefreshAction, updateCaptureAction } from "@/app/capture-actions";
import type { CaptureStep, Highlight, RecipeInput } from "@/lib/capture-types";
import { Modal } from "../library/Modal";
import { CrawlDialog } from "./CrawlDialog";

export interface RecipeView extends Required<Omit<RecipeInput, "crop">> {
  id: string;
  profileId: string;
  profileName: string;
  crop: string | null;
  versions: { version: number; src: string; diff: number | null; at: string; width: number; height: number }[];
}
interface ImageView {
  src: string;
  name: string;
  width: number;
  height: number;
  at: string;
}

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** The image library page: screenshots (with their recipes and versions) and every other image. */
export function ImageLibrary({ canCapture, isOwner, q, source, profiles, recipes, images }: { canCapture: boolean; isOwner: boolean; q: string; source: "all" | "screenshots" | "uploads"; profiles: { id: string; name: string; startUrl: string }[]; recipes: RecipeView[]; images: ImageView[] }) {
  const router = useRouter();
  const path = usePathname();
  const [query, setQuery] = useState(q);
  const [editing, setEditing] = useState<RecipeView | "new" | null>(null);
  const [crawling, setCrawling] = useState(false);
  const [details, setDetails] = useState<{ src: string; name: string; recipe?: RecipeView } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      if (query === q) return;
      const p = new URLSearchParams(location.search);
      if (query) p.set("q", query);
      else p.delete("q");
      router.replace(`${path}?${p}`);
    }, 300);
    return () => clearTimeout(t);
  }, [query, q, path, router]);
  const setSource = (s: string) => {
    const p = new URLSearchParams(location.search);
    if (s === "all") p.delete("source");
    else p.set("source", s);
    router.replace(`${path}?${p}`);
  };

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Images</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-2">Every picture in your courses, and screenshots of your apps that you can refresh when the apps change.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/images/runs" className="btn-ghost h-9 px-3 text-[13.5px]">
            <History size={15} aria-hidden /> Refresh runs
          </Link>
          {isOwner && recipes.length > 0 && <RefreshAllButton />}
          {isOwner && profiles.length > 0 && (
            <button type="button" className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]" onClick={() => setCrawling(true)}>
              <ScanSearch size={15} aria-hidden /> Capture every page
            </button>
          )}
        {canCapture && (
          <button type="button" className="btn-primary h-9 px-3.5 text-[13.5px]" onClick={() => setEditing("new")} disabled={!profiles.length} title={profiles.length ? undefined : "An organisation owner adds apps to capture in Admin → Screen capture"}>
            <Camera size={16} aria-hidden /> New screenshot
          </button>
        )}
        </div>
      </div>
      {canCapture && !profiles.length && (
        <p className="card p-4 text-[13.5px] text-ink-2">
          No apps to capture yet. {isOwner ? (
            <>
              Add one in <Link href="/admin/capture" className="font-semibold text-accent underline">Admin → Screen capture</Link>.
            </>
          ) : (
            "Ask an organisation owner to add one in Admin → Screen capture."
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-60 flex-1">
          <span className="sr-only">Search images</span>
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" aria-hidden />
          <input className="field h-9 pl-9 text-[13.5px]" type="search" placeholder="Search images" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <select aria-label="Source" className="field h-9 w-auto pr-8 text-[13.5px]" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="all">All images</option>
          <option value="screenshots">Screenshots</option>
          <option value="uploads">Uploads and imports</option>
        </select>
      </div>

      {recipes.length > 0 && (
        <section aria-labelledby="shots" className="space-y-3">
          <h2 id="shots" className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">Screenshots</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {recipes.map((r) => {
              const cur = r.versions[0];
              return (
                <li key={r.id} className="card overflow-hidden">
                  <button type="button" className="block aspect-video w-full overflow-hidden border-b border-line bg-canvas" onClick={() => cur && setDetails({ src: cur.src, name: r.name, recipe: r })} aria-label={`Details: ${r.name}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {cur && <img src={cur.src} alt="" className="h-full w-full object-cover object-top" loading="lazy" />}
                  </button>
                  <div className="space-y-1 p-3">
                    <h3 className="truncate text-[14px] font-semibold">{r.name}</h3>
                    <p className="truncate text-[12px] text-ink-3">
                      {r.profileName} · v{cur?.version ?? 0} · {cur ? date(cur.at) : "never"}
                    </p>
                    {canCapture && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        <RecaptureButton recipe={r} onDone={() => router.refresh()} />
                        <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => setEditing(r)}>
                          <Pencil size={13} /> Edit
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {images.length > 0 && (
        <section aria-labelledby="uploads" className="space-y-3">
          <h2 id="uploads" className="text-[13px] font-semibold uppercase tracking-wide text-ink-3">Uploads and imports</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {images.map((im) => (
              <li key={im.src}>
                <button type="button" className="card block w-full overflow-hidden text-left" onClick={() => setDetails({ src: im.src, name: im.name })} aria-label={`Details: ${im.name}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.src} alt="" className="aspect-[4/3] w-full bg-canvas object-cover" loading="lazy" />
                  <span className="block truncate px-2.5 py-1.5 text-[12px] text-ink-2">{im.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!recipes.length && !images.length && <p className="card p-8 text-center text-sm text-ink-2">{q ? `No images match “${q}”.` : "No images yet."}</p>}

      <AnimatePresence>
        {editing && <CaptureDialog recipe={editing === "new" ? undefined : editing} profiles={profiles} onClose={() => setEditing(null)} onSaved={() => router.refresh()} />}
        {crawling && <CrawlDialog profiles={profiles} onClose={() => setCrawling(false)} />}
        {details && <ImageDetails {...details} canCapture={canCapture} onClose={() => setDetails(null)} onDeleted={() => (setDetails(null), router.refresh())} />}
      </AnimatePresence>
    </>
  );
}

/** Owners: capture every screenshot again; changed ones update the courses that use them, for review. */
function RefreshAllButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn-ghost h-9 border border-line bg-white px-3 text-[13.5px]"
        disabled={busy}
        title="Capture every screenshot again. Changed ones become new versions, and the courses that use them are updated for review."
        onClick={async () => {
          setBusy(true);
          const r = await startRefreshAction();
          if (!r.ok) return (setBusy(false), setError(r.error));
          router.push(`/images/runs/${r.data!.runId}`);
        }}
      >
        {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />} Refresh screenshots
      </button>
      {error && (
        <p role="alert" className="w-full text-[12.5px] text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

function RecaptureButton({ recipe, onDone }: { recipe: RecipeView; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn-ghost h-8 px-2 text-[12.5px]"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          const r = await updateCaptureAction(recipe.id, recipe);
          setBusy(false);
          if (!r.ok) setError(r.error);
          else onDone();
        }}
      >
        {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} {busy ? "Capturing…" : "Recapture"}
      </button>
      {error && (
        <p role="alert" className="w-full text-[12px] text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

/** An image's details: preview, address, versions (screenshots) and where it's used. */
function ImageDetails({ src, name, recipe, canCapture, onClose, onDeleted }: { src: string; name: string; recipe?: RecipeView; canCapture: boolean; onClose: () => void; onDeleted: () => void }) {
  const [uses, setUses] = useState<{ courseId: string; courseTitle: string; lessonTitle?: string }[] | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    void imageUsageAction(src).then((r) => setUses(r.ok ? (r.data ?? []) : []));
  }, [src]);
  return (
    <Modal title={recipe?.name ?? name} onClose={onClose} width={760}>
      <div className="space-y-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={recipe?.alt ?? ""} className="max-h-[50vh] w-full rounded-lg border border-line bg-canvas object-contain" />
        <div className="flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-md border border-line bg-canvas px-2.5 py-1.5 font-mono text-[12.5px]">{src}</code>
          <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={() => (navigator.clipboard.writeText(src), setCopied(true))}>
            <Copy size={13} /> {copied ? "Copied" : "Copy address"}
          </button>
          <a className="btn-ghost h-8 px-2.5 text-[12.5px]" href={src} target="_blank" rel="noopener">
            <ExternalLink size={13} /> Open
          </a>
        </div>
        {recipe && (
          <div>
            <h3 className="mb-1.5 flex items-center gap-1.5 text-[13px] font-semibold">
              <History size={14} aria-hidden /> Versions
            </h3>
            <ol className="flex gap-2 overflow-x-auto pb-1">
              {recipe.versions.map((v) => (
                <li key={v.version} className="w-32 shrink-0 text-[11.5px] text-ink-3">
                  <a href={v.src} target="_blank" rel="noopener" className="block overflow-hidden rounded-md border border-line">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={v.src} alt={`Version ${v.version}`} className="aspect-video w-full object-cover object-top" loading="lazy" />
                  </a>
                  v{v.version} · {date(v.at)}
                  {v.diff !== null && ` · ${Math.round(v.diff * 1000) / 10}% changed`}
                </li>
              ))}
            </ol>
          </div>
        )}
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
            <p className="text-[13px] text-ink-3">Not used in any course you can open.</p>
          )}
        </div>
        {recipe && canCapture && (
          <button
            type="button"
            className="btn-ghost h-8 px-2.5 text-[12.5px] text-red-700 hover:bg-red-50"
            onClick={async () => {
              const r = await deleteCaptureAction(recipe.id);
              if (r.ok) onDeleted();
            }}
          >
            <Trash2 size={13} /> Delete recipe (images stay)
          </button>
        )}
      </div>
    </Modal>
  );
}

const ACTIONS: CaptureStep["action"][] = ["click", "fill", "press", "hover", "wait", "scroll", "select", "goto"];
const SIZES = [
  { id: "1440x900", label: "Desktop 1440 × 900" },
  { id: "1280x800", label: "Laptop 1280 × 800" },
  { id: "1024x768", label: "Tablet 1024 × 768" },
  { id: "390x844", label: "Phone 390 × 844" },
];
const field = "field h-9 text-[13px]";
const lbl = "mb-1 block text-[12.5px] font-semibold text-ink-2";
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

/** Create or edit a screenshot recipe, then capture it. */
function CaptureDialog({ recipe, profiles, onClose, onSaved }: { recipe?: RecipeView; profiles: { id: string; name: string; startUrl: string }[]; onClose: () => void; onSaved: () => void }) {
  const [profileId, setProfileId] = useState(recipe?.profileId ?? profiles[0]?.id ?? "");
  const [name, setName] = useState(recipe?.name ?? "");
  const [url, setUrl] = useState(recipe?.url ?? "/");
  const [steps, setSteps] = useState<CaptureStep[]>(recipe?.steps ?? []);
  const [size, setSize] = useState(`${recipe?.width ?? 1440}x${recipe?.height ?? 900}`);
  const [scale, setScale] = useState(recipe?.scale ?? 2);
  const [crop, setCrop] = useState(recipe?.crop ?? "");
  const [highlights, setHighlights] = useState<Highlight[]>(recipe?.highlights ?? []);
  const [redactions, setRedactions] = useState((recipe?.redactions ?? []).join("\n"));
  const [ignore, setIgnore] = useState((recipe?.ignore ?? []).join("\n"));
  const [alt, setAlt] = useState(recipe?.alt ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [w, h] = size.split("x").map(Number);

  const run = async () => {
    setBusy(true);
    setError("");
    const input: RecipeInput = { name, url, steps, width: w, height: h, scale, crop: crop || null, highlights, redactions: lines(redactions), ignore: lines(ignore), alt };
    const r = recipe ? await updateCaptureAction(recipe.id, input) : await createCaptureAction(profileId, input);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setResult(r.data!.src);
    onSaved();
  };

  return (
    <Modal
      title={recipe ? `Edit screenshot: ${recipe.name}` : "New screenshot"}
      onClose={onClose}
      width={760}
      busy={busy}
      footer={
        <>
          <button type="button" className="btn-ghost h-9" onClick={onClose} disabled={busy}>
            {result ? "Done" : "Cancel"}
          </button>
          <button type="button" className="btn-primary h-9 px-4 text-[13.5px]" onClick={run} disabled={busy || !profileId || !name.trim()}>
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />} {busy ? "Capturing…" : recipe ? "Save and recapture" : "Capture"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {result && (
          <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3" role="status">
            <p className="text-[13px] font-semibold text-emerald-900">Captured and saved to the image library.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={result} alt={alt} className="max-h-72 w-full rounded-md border border-emerald-200 bg-white object-contain" />
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className={lbl} htmlFor="cap-name">Name</label>
            <input id="cap-name" className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Devices list" />
          </div>
          <div>
            <label className={lbl} htmlFor="cap-profile">App</label>
            <select id="cap-profile" className={field} value={profileId} onChange={(e) => setProfileId(e.target.value)} disabled={!!recipe}>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className={lbl} htmlFor="cap-url">Page (path or full address)</label>
            <input id="cap-url" className={`${field} font-mono`} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/#/devices" />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className={lbl}>Steps before the screenshot (optional)</legend>
          {steps.map((s, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1.5">
              <select aria-label={`Step ${i + 1} action`} className="field h-8 w-28 text-[12.5px]" value={s.action} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, action: e.target.value as CaptureStep["action"] } : x)))}>
                {ACTIONS.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
              {s.action !== "goto" && (
                <input aria-label={`Step ${i + 1} target`} className="field h-8 min-w-40 flex-1 font-mono text-[12.5px]" value={s.target ?? ""} placeholder="text=Add device  or  #id  or  .class" onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))} />
              )}
              {["fill", "press", "select", "goto", "wait"].includes(s.action) && (
                <input aria-label={`Step ${i + 1} value`} className="field h-8 w-40 text-[12.5px]" value={s.value ?? ""} placeholder={s.action === "press" ? "Enter" : s.action === "wait" ? "ms (no target)" : "value"} onChange={(e) => setSteps(steps.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              )}
              <button type="button" className="btn-ghost h-8 px-2" aria-label={`Remove step ${i + 1}`} onClick={() => setSteps(steps.filter((_, j) => j !== i))}>
                <X size={14} />
              </button>
            </div>
          ))}
          <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => setSteps([...steps, { action: "click", target: "" }])}>
            <Plus size={14} /> Add a step
          </button>
        </fieldset>

        <div className="grid gap-3 md:grid-cols-3">
          <div>
            <label className={lbl} htmlFor="cap-size">Window</label>
            <select id="cap-size" className={field} value={size} onChange={(e) => setSize(e.target.value)}>
              {SIZES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
              {!SIZES.some((s) => s.id === size) && <option value={size}>{size.replace("x", " × ")}</option>}
            </select>
          </div>
          <div>
            <label className={lbl} htmlFor="cap-scale">Sharpness</label>
            <select id="cap-scale" className={field} value={scale} onChange={(e) => setScale(Number(e.target.value))}>
              <option value={1}>1x</option>
              <option value={2}>2x (retina)</option>
              <option value={3}>3x</option>
            </select>
          </div>
          <div>
            <label className={lbl} htmlFor="cap-crop">Crop to (optional)</label>
            <input id="cap-crop" className={`${field} font-mono`} value={crop} onChange={(e) => setCrop(e.target.value)} placeholder="main  or  .panel" />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className={lbl}>Highlights</legend>
          {highlights.map((hl, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1.5">
              <input aria-label={`Highlight ${i + 1} target`} className="field h-8 min-w-40 flex-1 font-mono text-[12.5px]" value={hl.target} placeholder="text=Save" onChange={(e) => setHighlights(highlights.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))} />
              <input aria-label={`Highlight ${i + 1} label`} className="field h-8 w-28 text-[12.5px]" value={hl.label ?? ""} placeholder="Label" onChange={(e) => setHighlights(highlights.map((x, j) => (j === i ? { ...x, label: e.target.value || undefined } : x)))} />
              <label className="flex items-center gap-1 text-[12.5px] text-ink-2">
                <input type="checkbox" checked={!!hl.numbered} onChange={(e) => setHighlights(highlights.map((x, j) => (j === i ? { ...x, numbered: e.target.checked } : x)))} /> Numbered
              </label>
              <button type="button" className="btn-ghost h-8 px-2" aria-label={`Remove highlight ${i + 1}`} onClick={() => setHighlights(highlights.filter((_, j) => j !== i))}>
                <X size={14} />
              </button>
            </div>
          ))}
          <button type="button" className="btn-ghost h-8 px-2 text-[12.5px]" onClick={() => setHighlights([...highlights, { target: "", numbered: true }])}>
            <Plus size={14} /> Add a highlight
          </button>
        </fieldset>

        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className={lbl} htmlFor="cap-redact">Blur (one selector per line)</label>
            <textarea id="cap-redact" className="field h-auto min-h-16 py-1.5 font-mono text-[12.5px]" value={redactions} onChange={(e) => setRedactions(e.target.value)} placeholder=".user-email" />
          </div>
          <div>
            <label className={lbl} htmlFor="cap-ignore">Ignore when comparing versions</label>
            <textarea id="cap-ignore" className="field h-auto min-h-16 py-1.5 font-mono text-[12.5px]" value={ignore} onChange={(e) => setIgnore(e.target.value)} placeholder=".last-updated" />
          </div>
        </div>
        <div>
          <label className={lbl} htmlFor="cap-alt">Alt text</label>
          <input id="cap-alt" className={field} value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="The Devices list with the Add device button highlighted" />
        </div>
        <p className="text-[12px] text-ink-3">
          Targets are CSS selectors or Playwright text selectors like <code className="font-mono">text=Add device</code>. Steps run after signing in.
        </p>
        {error && (
          <p role="alert" className="text-[13px] text-red-700">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
