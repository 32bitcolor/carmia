"use client";

import { Camera, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createCaptureAction, startRefreshAction, updateCaptureAction } from "@/app/capture-actions";
import type { CaptureStep, Highlight, RecipeInput } from "@/lib/capture-types";
import { Modal } from "../library/Modal";

export interface RecipeView extends Required<Omit<RecipeInput, "crop">> {
  id: string;
  profileId: string;
  profileName: string;
  crop: string | null;
  versions: { version: number; src: string; diff: number | null; at: string; width: number; height: number }[];
}


export function RefreshAllButton() {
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

export function RecaptureButton({ recipe, onDone }: { recipe: RecipeView; onDone: () => void }) {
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
export function CaptureDialog({ recipe, profiles, onClose, onSaved }: { recipe?: RecipeView; profiles: { id: string; name: string; startUrl: string }[]; onClose: () => void; onSaved: () => void }) {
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
  const [hide, setHide] = useState((recipe?.hide ?? []).join("\n"));
  const [cleaned, setCleaned] = useState<string[]>([]);
  const [leftovers, setLeftovers] = useState<{ selector: string; text: string }[]>([]);
  // After the first capture of a new screenshot, capturing again updates it (not a second copy).
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [alt, setAlt] = useState(recipe?.alt ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [shot, setShot] = useState<string | undefined>();
  const [w, h] = size.split("x").map(Number);

  const run = async () => {
    setBusy(true);
    setError("");
    const input: RecipeInput = { name, url, steps, width: w, height: h, scale, crop: crop || null, highlights, redactions: lines(redactions), ignore: lines(ignore), hide: lines(hide), alt };
    const existing = recipe?.id ?? createdId;
    const r = existing ? await updateCaptureAction(existing, input) : await createCaptureAction(profileId, input);
    setBusy(false);
    if (!r.ok) return (setError(r.error), setShot("screenshot" in r ? r.screenshot : undefined));
    setShot(undefined);
    if (!existing && r.data && "recipeId" in r.data) setCreatedId(String(r.data.recipeId));
    setCleaned(r.data!.cleaned ?? []);
    setLeftovers(r.data!.leftovers ?? []);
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
            {cleaned.length > 0 && (
              <details className="text-[12.5px] text-emerald-900">
                <summary className="cursor-pointer">Removed {cleaned.length} temporary message{cleaned.length === 1 ? "" : "s"} first</summary>
                <ul className="mt-1 list-disc pl-5">
                  {cleaned.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </details>
            )}
            {leftovers.length > 0 && (
              <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-[12.5px] text-amber-950">
                <p className="font-semibold">Still on the page: hide any that shouldn&apos;t be in the screenshot, then capture again.</p>
                <ul className="space-y-1">
                  {leftovers.map((l) => {
                    const added = lines(hide).includes(l.selector);
                    return (
                      <li key={l.selector} className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate">
                          {l.text} <code className="font-mono text-[11.5px] text-amber-800">{l.selector}</code>
                        </span>
                        <button type="button" className="btn-ghost h-7 shrink-0 border border-amber-300 bg-white px-2 text-[12px]" disabled={added} onClick={() => setHide((h) => [...lines(h), l.selector].join("\n"))}>
                          {added ? "Will hide" : "Hide"}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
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

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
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

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className={lbl} htmlFor="cap-hide">Hide (one selector per line)</label>
            <textarea id="cap-hide" className="field h-auto min-h-16 py-1.5 font-mono text-[12.5px]" value={hide} onChange={(e) => setHide(e.target.value)} placeholder=".promo-card" />
          </div>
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
        {error && shot && (
          <figure>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot} alt="Where sign-in stopped (fields blacked out)" className="w-full rounded-md border border-line" />
            <figcaption className="mt-1 text-[12px] text-ink-3">Where sign-in stopped. Every field is blacked out.</figcaption>
          </figure>
        )}
      </div>
    </Modal>
  );
}
