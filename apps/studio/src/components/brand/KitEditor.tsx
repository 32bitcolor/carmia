"use client";

import { brandSampleCourse, contrastReport, normalizeColor, type BrandFont, type BrandKit } from "@carmia/brand";
import { fontFaceCss, PRESETS } from "@carmia/design";
import type { KitLock, Media } from "@carmia/schema";
import { AlertTriangle, Check, Download, ImageUp, Loader2, Lock, MoreHorizontal, Moon, Search, ShieldCheck, Star, Sun, Trash2, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chooseFontAction, confirmSiteFontAction, deleteKitAction, saveKitAction, setDefaultKitAction } from "@/app/brand/actions";

type Role = "primary" | "secondary" | "accent" | "neutral";
const ROLES: { id: Role; label: string; hint: string }[] = [
  { id: "primary", label: "Primary", hint: "Buttons, brand bands, highlights" },
  { id: "secondary", label: "Secondary", hint: "Supporting brand color" },
  { id: "accent", label: "Accent", hint: "Small pops of color" },
  { id: "neutral", label: "Neutral", hint: "Tints every gray" },
];
const LOCKS: { id: KitLock; label: string }[] = [
  { id: "colors", label: "Colors" },
  { id: "typography", label: "Fonts" },
  { id: "shape", label: "Corners" },
  { id: "mode", label: "Light/dark" },
  { id: "motion", label: "Motion" },
  { id: "logo", label: "Logo" },
];
const SOURCE_LABEL: Record<BrandFont["source"], string> = { bundled: "Built in", google: "Google Fonts", upload: "Uploaded", site: "From website", system: "System font" };
const display = (f: string) => f.replace(/ Variable$/, "");

export interface KitEditorProps {
  id: string;
  initial: BrandKit;
  version: number;
  isDefault: boolean;
  canEdit: boolean;
  isOwner: boolean;
  imported: boolean;
}

export function KitEditor({ id, initial, version: v0, isDefault, canEdit, isOwner, imported }: KitEditorProps) {
  const [kit, setKit] = useState(initial);
  const [version, setVersion] = useState(v0);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [showNotes, setShowNotes] = useState(imported || initial.provenance.notes.length > 0);
  const [previewMode, setPreviewMode] = useState<"light" | "dark">(initial.mode);
  // Phones and narrow windows show the form or the preview, not both.
  const [pane, setPane] = useState<"form" | "preview">("form");

  const update = useCallback((fn: (k: BrandKit) => BrandKit) => {
    setKit((k) => fn(structuredClone(k)));
    setDirty(true);
    setSaved(false);
  }, []);

  const save = useCallback(async () => {
    setSaving(true);
    setError("");
    const r = await saveKitAction(id, kit, version);
    setSaving(false);
    if (r.ok) {
      setVersion(r.version);
      setDirty(false);
      setSaved(true);
    } else setError(r.error);
  }, [id, kit, version]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        if (dirty && canEdit) void save();
      }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [dirty, canEdit, save]);

  const report = useMemo(() => contrastReport(kit), [kit]);
  const faces = useMemo(() => [...kit.typography.heading.faces, ...kit.typography.body.faces].map(fontFaceCss).join("\n"), [kit.typography]);
  const lowConfidence = (field: string) => (kit.provenance.confidence[field] ?? 1) < 0.7 && kit.provenance.source !== "manual";

  return (
    <div className="grid h-[calc(100dvh-56px)] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[minmax(340px,440px)_minmax(0,1fr)] md:grid-rows-1 lg:h-dvh">
      <style>{faces}</style>
      <div role="tablist" aria-label="Brand kit view" className="flex gap-1 border-b border-line bg-white px-3 py-2 md:hidden">
        {(["form", "preview"] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pane === p} aria-controls={`kit-${p}`} onClick={() => setPane(p)} className={`h-9 flex-1 rounded-lg text-[14px] font-semibold ${pane === p ? "bg-accent text-white" : "text-ink-2 hover:bg-black/[0.04]"}`}>
            {p === "form" ? "Edit" : "Preview"}
          </button>
        ))}
      </div>
      {/* ------------------------------------------------------------ form */}
      <div id="kit-form" className={`min-h-0 min-w-0 flex-col border-line bg-white md:flex md:border-r ${pane === "form" ? "flex" : "hidden"}`}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <input
            aria-label="Brand name"
            className="h-9 min-w-0 flex-1 rounded-md px-2 text-[17px] font-bold tracking-tight outline-none hover:bg-black/[0.03] focus:bg-black/[0.03]"
            value={kit.name}
            disabled={!canEdit}
            onChange={(e) => update((k) => ({ ...k, name: e.target.value.slice(0, 80) }))}
          />
          {canEdit && (
            <button className="btn-primary h-8" disabled={!dirty || saving || !kit.name.trim()} onClick={save} title="Save (Ctrl+S)">
              {saving ? <Loader2 size={15} className="animate-spin" /> : saved && !dirty ? <Check size={15} /> : null}
              {saved && !dirty ? "Saved" : "Save"}
            </button>
          )}
          <KitMenu id={id} isDefault={isDefault} canEdit={canEdit} isOwner={isOwner} dirty={dirty} />
        </div>

        <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-4 py-5">
          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {!canEdit && (
            <p className="flex items-center gap-2 rounded-lg bg-canvas px-3 py-2 text-[13px] text-ink-2">
              <Lock size={14} /> {kit.locks.length ? "This kit is locked. Only an owner can change it." : "You can view this kit but not change it."}
            </p>
          )}

          <AnimatePresence initial={false}>
            {showNotes && (
              <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
                <div className="relative rounded-xl border border-amber-200 bg-amber-50 p-3.5 pr-10 text-[13px] text-amber-950">
                  <button aria-label="Dismiss" className="absolute top-2.5 right-2.5 rounded p-1 hover:bg-amber-100" onClick={() => setShowNotes(false)}>
                    <X size={14} />
                  </button>
                  <p className="font-semibold">
                    {kit.provenance.source === "url" ? `Imported from ${kit.provenance.origin.replace(/^https?:\/\//, "").replace(/\/$/, "")}` : kit.provenance.source === "manual" ? "New brand kit" : `Imported from ${kit.provenance.origin || "your file"}`}
                  </p>
                  <p className="mt-0.5 text-amber-900/80">Check the colors and fonts against the preview. Anything marked “Check” was a best guess.</p>
                  {kit.provenance.notes.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4">
                      {kit.provenance.notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  )}
                  {kit.provenance.screenshot && (
                    <a href={kit.provenance.screenshot} target="_blank" rel="noopener" className="mt-2 inline-block font-semibold underline underline-offset-2">
                      See the website as imported
                    </a>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <Section title="Accessibility">
            <div className={`flex items-start gap-3 rounded-xl p-3.5 ${report.pass ? "bg-emerald-50 text-emerald-950" : "bg-red-50 text-red-900"}`}>
              {report.pass ? <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-700" /> : <AlertTriangle size={18} className="mt-0.5 shrink-0" />}
              <div className="text-[13px]">
                <p className="font-semibold">{report.pass ? `WCAG 2.2 AA: all ${report.checks} color pairs pass` : `${report.failures.length} color pairs fail AA`}</p>
                <p className="mt-0.5 opacity-80">Text colors are solved automatically on every surface, in light and dark mode.</p>
                {report.adjustments.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-4 opacity-90">
                    {report.adjustments.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </Section>

          <Section title="Colors">
            <div className="space-y-2">
              {ROLES.map((r) => (
                <ColorRow
                  key={r.id}
                  role={r}
                  value={kit.colors[r.id]}
                  check={lowConfidence(r.id)}
                  disabled={!canEdit}
                  onChange={(hex) => update((k) => ({ ...k, colors: { ...k.colors, [r.id]: hex } }))}
                  onRemove={r.id === "primary" ? undefined : () => update((k) => ({ ...k, colors: { ...k.colors, [r.id]: undefined } }))}
                />
              ))}
            </div>
            {kit.colors.palette.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-[12px] font-semibold text-ink-3">Found in the source: click to use</p>
                <div className="flex flex-wrap gap-1.5">
                  {kit.colors.palette.map((c) => (
                    <PaletteChip key={c.value} color={c} disabled={!canEdit} onPick={(role) => update((k) => ({ ...k, colors: { ...k.colors, [role]: c.value } }))} />
                  ))}
                </div>
              </div>
            )}
          </Section>

          <Section title="Fonts">
            <div className="space-y-3">
              {(["heading", "body"] as const).map((role) => (
                <FontCard
                  key={role}
                  role={role}
                  font={kit.typography[role]}
                  check={lowConfidence(role)}
                  disabled={!canEdit}
                  onChange={(font) => update((k) => ({ ...k, typography: { ...k.typography, [role]: font } }))}
                />
              ))}
            </div>
          </Section>

          <Section title="Logo">
            <div className="grid grid-cols-3 gap-2">
              {(["primary", "onDark", "mark"] as const).map((slot) => (
                <LogoSlot
                  key={slot}
                  slot={slot}
                  media={kit.logo[slot]}
                  dark={slot === "onDark" ? kit.colors.primary : undefined}
                  disabled={!canEdit}
                  onChange={(m) => update((k) => ({ ...k, logo: { ...k.logo, [slot]: m ? { ...m, alt: `${k.name} logo` } : undefined } }))}
                />
              ))}
            </div>
          </Section>

          <Section title="Style">
            <div className="space-y-4">
              <Field label="Corners">
                <Segmented
                  value={kit.shape}
                  disabled={!canEdit}
                  options={[
                    { id: "sharp", label: "Sharp", icon: <span className="size-3.5 rounded-[1px] border-2 border-current" /> },
                    { id: "soft", label: "Soft", icon: <span className="size-3.5 rounded-[4px] border-2 border-current" /> },
                    { id: "round", label: "Round", icon: <span className="size-3.5 rounded-full border-2 border-current" /> },
                  ]}
                  onChange={(shape) => update((k) => ({ ...k, shape }))}
                />
              </Field>
              <Field label="Default appearance">
                <Segmented
                  value={kit.mode}
                  disabled={!canEdit}
                  options={[
                    { id: "light", label: "Light", icon: <Sun size={14} /> },
                    { id: "dark", label: "Dark", icon: <Moon size={14} /> },
                  ]}
                  onChange={(mode) => (update((k) => ({ ...k, mode })), setPreviewMode(mode))}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Motion" htmlFor="kit-motion">
                  <select id="kit-motion" className="field h-9" value={kit.motion} disabled={!canEdit} onChange={(e) => update((k) => ({ ...k, motion: e.target.value as BrandKit["motion"] }))}>
                    <option value="calm">Calm</option>
                    <option value="crisp">Crisp</option>
                    <option value="playful">Playful</option>
                    <option value="cinematic">Cinematic</option>
                  </select>
                </Field>
                <Field label="Layout style" htmlFor="kit-base">
                  <select id="kit-base" className="field h-9" value={kit.base} disabled={!canEdit} onChange={(e) => update((k) => ({ ...k, base: e.target.value }))}>
                    {Object.values(PRESETS).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>
          </Section>

          <Section title="Voice and guidance" hint="AI assistants follow this when they write courses in this brand.">
            <div className="space-y-3">
              <Field label="Voice and tone" htmlFor="kit-voice">
                <textarea id="kit-voice" className="field h-24 resize-y py-2" value={kit.guidance.voice} disabled={!canEdit} placeholder="Friendly, plain-spoken and confident. Short sentences." onChange={(e) => update((k) => ({ ...k, guidance: { ...k.guidance, voice: e.target.value } }))} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Do (one per line)" htmlFor="kit-do">
                  <ListArea id="kit-do" value={kit.guidance.do} disabled={!canEdit} onChange={(v) => update((k) => ({ ...k, guidance: { ...k.guidance, do: v } }))} />
                </Field>
                <Field label="Don’t (one per line)" htmlFor="kit-dont">
                  <ListArea id="kit-dont" value={kit.guidance.dont} disabled={!canEdit} onChange={(v) => update((k) => ({ ...k, guidance: { ...k.guidance, dont: v } }))} />
                </Field>
              </div>
              <Field label="Imagery" htmlFor="kit-imagery">
                <textarea id="kit-imagery" className="field h-20 resize-y py-2" value={kit.guidance.imagery} disabled={!canEdit} placeholder="Natural light photography of real people at work." onChange={(e) => update((k) => ({ ...k, guidance: { ...k.guidance, imagery: e.target.value } }))} />
              </Field>
            </div>
          </Section>

          {isOwner && (
            <Section title="Locks" hint="Locked parts can’t be changed in courses that use this kit, by people or AI. Only owners can edit a locked kit.">
              <div className="flex flex-wrap gap-2">
                {LOCKS.map((l) => {
                  const on = kit.locks.includes(l.id);
                  return (
                    <button
                      key={l.id}
                      role="switch"
                      aria-checked={on}
                      onClick={() => update((k) => ({ ...k, locks: on ? k.locks.filter((x) => x !== l.id) : [...k.locks, l.id] }))}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition ${on ? "border-ink bg-ink text-white" : "border-line text-ink-2 hover:border-ink-3/50"}`}
                    >
                      {on && <Lock size={12} />} {l.label}
                    </button>
                  );
                })}
              </div>
            </Section>
          )}
          <p className="pb-4 text-[12px] text-ink-3">Version {version}. Courses keep the version they were branded with until you sync them.</p>
        </div>
      </div>

      {/* --------------------------------------------------------- preview */}
      <div id="kit-preview" className={`min-h-0 min-w-0 md:grid ${pane === "preview" ? "grid" : "hidden"}`}>
        <KitPreview kit={kit} mode={previewMode} onMode={setPreviewMode} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ parts */

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-[13px] font-bold tracking-wide text-ink">{title}</h2>
      {hint && <p className="mt-0.5 text-[12.5px] text-ink-3">{hint}</p>}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div>
      {htmlFor ? (
        <label className="label" htmlFor={htmlFor}>
          {label}
        </label>
      ) : (
        <p className="label">{label}</p>
      )}
      {children}
    </div>
  );
}

function Segmented<T extends string>({ value, options, onChange, disabled }: { value: T; options: { id: T; label: string; icon?: React.ReactNode }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" className="inline-flex rounded-lg bg-canvas p-0.5">
      {options.map((o) => (
        <button
          key={o.id}
          role="radio"
          aria-checked={value === o.id}
          disabled={disabled}
          onClick={() => onChange(o.id)}
          className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition ${value === o.id ? "bg-white text-ink shadow-sm" : "text-ink-3 hover:text-ink-2"}`}
        >
          {o.icon} {o.label}
        </button>
      ))}
    </div>
  );
}

function CheckBadge() {
  return <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-bold tracking-wide text-amber-900 uppercase">Check</span>;
}

function ColorRow({ role, value, check, disabled, onChange, onRemove }: { role: (typeof ROLES)[number]; value?: string; check: boolean; disabled: boolean; onChange: (hex: string) => void; onRemove?: () => void }) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  const commit = () => {
    const hex = normalizeColor(text);
    if (hex) onChange(hex);
    else setText(value ?? "");
  };
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line p-2 pr-2.5">
      <label className="relative size-10 shrink-0 cursor-pointer overflow-hidden rounded-lg shadow-[inset_0_0_0_1px_rgb(0_0_0/0.08)]" style={{ background: value ?? "repeating-linear-gradient(45deg,#f4f4f6 0 6px,#fff 6px 12px)" }}>
        <span className="sr-only">{role.label} color</span>
        <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value ?? "#888888"} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      </label>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold">
          {role.label} {check && value && <CheckBadge />}
        </p>
        <p className="truncate text-[12px] text-ink-3">{role.hint}</p>
      </div>
      <input
        aria-label={`${role.label} hex`}
        className="h-8 w-[92px] rounded-md border border-line px-2 font-mono text-[12.5px] uppercase outline-none focus:border-accent"
        value={text}
        placeholder="none"
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      {onRemove && value && !disabled && (
        <button aria-label={`Remove ${role.label.toLowerCase()} color`} className="rounded p-1 text-ink-3 hover:bg-black/5 hover:text-ink" onClick={onRemove}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}

function PaletteChip({ color, onPick, disabled }: { color: BrandKit["colors"]["palette"][number]; onPick: (r: Role) => void; disabled: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={`${color.name} ${color.value}${color.role ? ` (${color.role})` : ""}`}
        className="flex h-7 items-center gap-1.5 rounded-full border border-line bg-white pr-2.5 pl-1 text-[12px] text-ink-2 hover:border-ink-3/50"
      >
        <span className="size-5 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]" style={{ background: color.value }} />
        <span className="font-mono">{color.value}</span>
      </button>
      {open && (
        <div className="absolute top-8 left-0 z-10 w-40 rounded-lg border border-line bg-white p-1 shadow-lg" onMouseLeave={() => setOpen(false)}>
          {ROLES.map((r) => (
            <button key={r.id} className="block w-full rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-canvas" onClick={() => (onPick(r.id), setOpen(false))}>
              Use as {r.label.toLowerCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FontCard({ role, font, check, disabled, onChange }: { role: "heading" | "body"; font: BrandFont; check: boolean; disabled: boolean; onChange: (f: BrandFont) => void }) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const files = useRef<HTMLInputElement>(null);

  const choose = async (family: string) => {
    setBusy(`Adding ${family}…`);
    setError("");
    const r = await chooseFontAction(family, role, font.weight);
    setBusy("");
    if (r.ok) (onChange(r.font), setPicking(false));
    else setError(r.error);
  };
  const importSite = async () => {
    setBusy("Importing from the website…");
    setError("");
    const r = await confirmSiteFontAction(font);
    setBusy("");
    if (r.ok) onChange(r.font);
    else setError(r.error);
  };
  const upload = async (list: FileList) => {
    setBusy("Uploading…");
    setError("");
    try {
      const faces: BrandFont["faces"] = [];
      let family = "";
      for (const f of [...list].slice(0, 12)) {
        const res = await fetch(`/api/assets?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": f.type || "application/octet-stream" }, body: f });
        const d = await res.json();
        if (!res.ok) throw new Error(d.error);
        family ||= font.intended ?? d.family;
        faces.push({ family: "", src: d.src, weight: d.weight, style: d.style });
      }
      onChange({ ...font, family, source: "upload", faces: faces.map((x) => ({ ...x, family })), license: "confirmed", intended: undefined, siteFiles: [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    }
    setBusy("");
  };

  return (
    <div className="rounded-xl border border-line p-3">
      <div className="flex items-start gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-canvas text-[22px]" style={{ fontFamily: `"${font.family}", ${font.fallback === "serif" ? "serif" : font.fallback === "mono" ? "monospace" : "sans-serif"}`, fontWeight: role === "heading" ? font.weight ?? 700 : 400 }}>
          Aa
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-3">
            {role === "heading" ? "Headings" : "Body text"} {check && <CheckBadge />}
          </p>
          <p className="truncate text-[15px] font-semibold" style={{ fontFamily: `"${font.family}"` }}>
            {display(font.family)}
          </p>
          <p className="text-[12px] text-ink-3">
            {SOURCE_LABEL[font.source]}
            {font.faces.length > 0 && ` · ${font.faces.length} file${font.faces.length === 1 ? "" : "s"} embedded`}
          </p>
        </div>
        {role === "heading" && (
          <select aria-label="Heading weight" className="field h-8 w-24 py-0 text-[13px]" value={font.weight ?? 700} disabled={disabled} onChange={(e) => onChange({ ...font, weight: Number(e.target.value) })}>
            {[400, 500, 600, 700, 800, 900].map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        )}
      </div>

      {font.intended && (
        <div className="mt-3 rounded-lg bg-canvas p-2.5 text-[12.5px] text-ink-2">
          <p>
            Your brand uses <strong>{font.intended}</strong>. It isn’t open source, so {display(font.family)} stands in for it.
          </p>
          {font.siteFiles.length > 0 && !disabled && (
            <div className="mt-2 space-y-2">
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-0.5" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
                <span>My organization has a license that allows embedding {font.intended} in courses.</span>
              </label>
              <button className="btn-ghost h-8 border border-line" disabled={!confirm || !!busy} onClick={importSite}>
                Import {font.intended} from the website
              </button>
            </div>
          )}
        </div>
      )}

      {!disabled && (
        <div className="mt-3 flex items-center gap-2">
          <button className="btn-ghost h-8 border border-line text-[13px]" onClick={() => setPicking((p) => !p)} aria-expanded={picking}>
            <Search size={14} /> Change font
          </button>
          <button className="btn-ghost h-8 border border-line text-[13px]" onClick={() => files.current?.click()}>
            <Upload size={14} /> Upload files
          </button>
          <input ref={files} type="file" hidden multiple accept=".woff2,.woff,.ttf,.otf" onChange={(e) => e.target.files?.length && upload(e.target.files)} />
          {busy && (
            <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
              <Loader2 size={13} className="animate-spin" /> {busy}
            </span>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] text-red-700">
          {error}
        </p>
      )}
      {picking && <FontPicker onPick={choose} disabled={!!busy} />}
    </div>
  );
}

function FontPicker({ onPick, disabled }: { onPick: (family: string) => void; disabled: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ family: string; category: string; bundled?: boolean }[]>([]);
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/brand/fonts?q=${encodeURIComponent(q)}`, { signal: ctl.signal })
        .then((r) => r.json())
        .then((d) => setResults(d.results ?? []))
        .catch(() => {});
    }, 180);
    return () => (clearTimeout(t), ctl.abort());
  }, [q]);
  return (
    <div className="mt-2.5 rounded-lg border border-line">
      <input autoFocus aria-label="Search fonts" className="h-9 w-full rounded-t-lg border-b border-line px-3 text-[13px] outline-none" placeholder="Search 1,900+ open fonts…" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="max-h-56 overflow-y-auto p-1">
        {results.map((r) => (
          <li key={r.family}>
            <button disabled={disabled} onClick={() => onPick(r.family)} className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[13.5px] hover:bg-canvas disabled:opacity-50">
              <span>{r.family}</span>
              <span className="text-[11.5px] text-ink-3">{r.bundled ? "Built in" : r.category}</span>
            </button>
          </li>
        ))}
        {!results.length && <li className="px-2.5 py-2 text-[13px] text-ink-3">No matches.</li>}
      </ul>
    </div>
  );
}

function LogoSlot({ slot, media, dark, disabled, onChange }: { slot: "primary" | "onDark" | "mark"; media?: Media; dark?: string; disabled: boolean; onChange: (m: Media | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = slot === "primary" ? "Light backgrounds" : slot === "onDark" ? "Dark backgrounds" : "Square mark";
  const upload = async (f: File) => {
    setBusy(true);
    setError("");
    const r = await fetch(`/api/assets?name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": f.type || "application/octet-stream" }, body: f });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return setError(d.error);
    onChange({ src: d.src, alt: "", decorative: false, focal: { x: 0.5, y: 0.5 }, width: d.width, height: d.height });
  };
  return (
    <div>
      <button
        disabled={disabled || busy}
        onClick={() => input.current?.click()}
        className="group relative grid h-20 w-full place-items-center overflow-hidden rounded-xl border border-line p-2"
        style={{ background: slot === "onDark" ? dark ?? "#16181d" : "#fff" }}
        aria-label={`${media ? "Replace" : "Upload"} logo for ${label.toLowerCase()}`}
      >
        {media ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={media.src} alt="" className="max-h-full max-w-full object-contain" />
        ) : (
          <ImageUp size={18} className={slot === "onDark" ? "text-white/70" : "text-ink-3"} />
        )}
        {busy && <Loader2 size={16} className="absolute animate-spin text-ink-3" />}
      </button>
      <div className="mt-1 flex items-center justify-between">
        <span className="text-[11.5px] text-ink-3">{label}</span>
        {media && !disabled && (
          <button aria-label={`Remove logo for ${label.toLowerCase()}`} className="rounded p-0.5 text-ink-3 hover:text-ink" onClick={() => onChange(undefined)}>
            <Trash2 size={12} />
          </button>
        )}
      </div>
      {error && <p className="text-[11.5px] text-red-700">{error}</p>}
      <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </div>
  );
}

function ListArea({ id, value, onChange, disabled }: { id: string; value: string[]; onChange: (v: string[]) => void; disabled: boolean }) {
  const [text, setText] = useState(value.join("\n"));
  return (
    <textarea
      id={id}
      className="field h-28 resize-y py-2 text-[13px]"
      value={text}
      disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 20));
      }}
    />
  );
}

function KitMenu({ id, isDefault, canEdit, isOwner, dirty }: { id: string; isDefault: boolean; canEdit: boolean; isOwner: boolean; dirty: boolean }) {
  const [open, setOpen] = useState(false);
  const [def, setDef] = useState(isDefault);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const item = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-canvas";
  return (
    <div className="relative" ref={ref}>
      <button className="btn-ghost h-8 px-2" aria-label="More" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div className="absolute top-9 right-0 z-20 w-64 rounded-xl border border-line bg-white p-1 shadow-xl">
          {isOwner && (
            <button className={item} onClick={async () => (await setDefaultKitAction(def ? null : id), setDef(!def), setOpen(false))}>
              <Star size={14} /> {def ? "Stop using as default" : "Use for new courses"}
            </button>
          )}
          <p className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Download {dirty && "(saved version)"}</p>
          {[
            ["skill", "Claude skill package (.zip)"],
            ["dtcg", "Design tokens (DTCG .json)"],
            ["css", "CSS variables"],
            ["tailwind", "Tailwind v4 theme"],
          ].map(([f, label]) => (
            <a key={f} className={item} href={`/api/brand/${id}/export?format=${f}`} download>
              <Download size={14} /> {label}
            </a>
          ))}
          {canEdit && (
            <>
              <div className="my-1 border-t border-line" />
              <button className={`${item} text-red-700`} onClick={() => confirm("Delete this brand kit? Courses keep their current look.") && deleteKitAction(id)}>
                <Trash2 size={14} /> Delete kit
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The real player, fed a sample course in this brand on every change. */
function KitPreview({ kit, mode, onMode }: { kit: BrandKit; mode: "light" | "dark"; onMode: (m: "light" | "dark") => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [page, setPage] = useState<"lesson" | "cover">("lesson");
  const course = useMemo(() => brandSampleCourse({ ...kit, mode }), [kit, mode]);
  const src = useMemo(() => `/demo/index.html?embed=1#/${page === "cover" ? "" : "lesson/l1"}`, [page]);

  // The iframe mounts only after this listener exists, or a fast player's "ready" would be missed.
  const [listening, setListening] = useState(false);
  useEffect(() => {
    const onMsg = (e: MessageEvent) => e.origin === location.origin && e.data?.type === "cf:ready" && setReady(true);
    window.addEventListener("message", onMsg);
    setListening(true);
    return () => window.removeEventListener("message", onMsg);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => frame.current?.contentWindow?.postMessage({ type: "cf:course", course }, location.origin), 120);
    return () => clearTimeout(t);
  }, [course, ready, src]);

  return (
    <div className="flex min-h-0 flex-col bg-canvas">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-white/70 px-4 py-2.5 backdrop-blur">
        <span className="text-[13px] font-semibold">Preview</span>
        <span className="hidden text-[12px] text-ink-3 xl:inline">A sample course in this brand, in the real player</span>
        <div className="ml-auto flex items-center gap-2">
          <div role="radiogroup" aria-label="Preview page" className="inline-flex rounded-lg bg-canvas p-0.5">
            {(["lesson", "cover"] as const).map((p) => (
              <button key={p} role="radio" aria-checked={page === p} onClick={() => (setReady(false), setPage(p))} className={`h-7 rounded-md px-2.5 text-[12.5px] font-semibold ${page === p ? "bg-white shadow-sm" : "text-ink-3"}`}>
                {p === "lesson" ? "Lesson" : "Cover"}
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Preview appearance" className="inline-flex rounded-lg bg-canvas p-0.5">
            {(["light", "dark"] as const).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} aria-label={m === "light" ? "Light" : "Dark"} onClick={() => onMode(m)} className={`grid h-7 w-8 place-items-center rounded-md ${mode === m ? "bg-white shadow-sm" : "text-ink-3"}`}>
                {m === "light" ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="min-h-0 flex-1 p-2 sm:p-4">
        {listening && <iframe key={src} ref={frame} src={src} title="Brand preview" className="h-full w-full rounded-xl bg-white shadow-[0_20px_60px_-24px_rgb(0_0_0/0.3)] ring-1 ring-black/5" />}
      </div>
    </div>
  );
}
