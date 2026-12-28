"use client";

import { brandSampleCourse, contrastReport, facesFor, normalizeColor, type BrandFont, type BrandKit } from "@carmia/brand";
import { FontSelect, type FontChoice } from "../theme/FontSelect";
import { DeviceSwitch, PlayerPreview, type Device } from "../theme/PlayerPreview";
import { fontFaceCss, PRESETS } from "@carmia/design";
import type { KitLock, Media } from "@carmia/schema";
import { AlertTriangle, Check, Download, Image as ImageIcon, ImageUp, Loader2, Lock, MessageSquareText, MoreHorizontal, Moon, Palette, Plus, Settings2, Shapes, ShieldCheck, Sun, Trash2, Type, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { chooseFontAction, confirmSiteFontAction, deleteKitAction, saveKitAction, setDefaultKitAction } from "@/app/brand/actions";
import { fontName } from "../theme/FontSelect";

type Role = "primary" | "secondary" | "accent" | "neutral" | "heading";
const ROLES: { id: Role; label: string; hint: string }[] = [
  { id: "primary", label: "Primary", hint: "Buttons, brand bands, highlights" },
  { id: "secondary", label: "Secondary", hint: "Supporting brand color" },
  { id: "accent", label: "Accent", hint: "Small pops of color" },
  { id: "neutral", label: "Neutral", hint: "Tints every gray" },
  { id: "heading", label: "Headings", hint: "Headings and titles" },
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

type KitSection = "colors" | "fonts" | "logo" | "style" | "voice" | "settings";
const SECTIONS: { id: KitSection; label: string; icon: React.ReactNode }[] = [
  { id: "colors", label: "Colors", icon: <Palette size={17} /> },
  { id: "fonts", label: "Fonts", icon: <Type size={17} /> },
  { id: "logo", label: "Logo", icon: <ImageIcon size={17} /> },
  { id: "style", label: "Style", icon: <Shapes size={17} /> },
  { id: "voice", label: "Voice", icon: <MessageSquareText size={17} /> },
  { id: "settings", label: "Settings", icon: <Settings2 size={17} /> },
];

interface KitEditorProps {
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
  const [section, setSection] = useState<KitSection>("colors");
  const [def, setDef] = useState(isDefault);
  const [defBusy, setDefBusy] = useState(false);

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
    <div className="grid h-[calc(100dvh-56px)] grid-cols-1 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[minmax(400px,500px)_minmax(0,1fr)] md:grid-rows-1 lg:h-dvh">
      <style>{faces}</style>
      <div role="tablist" aria-label="Brand kit view" className="flex gap-1 border-b border-line bg-panel px-3 py-2 md:hidden">
        {(["form", "preview"] as const).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={pane === p} aria-controls={`kit-${p}`} onClick={() => setPane(p)} className={`h-9 flex-1 rounded-lg text-[14px] font-semibold ${pane === p ? "bg-accent text-accent-ink" : "text-ink-2 hover:bg-shade/[0.04]"}`}>
            {p === "form" ? "Edit" : "Preview"}
          </button>
        ))}
      </div>
      {/* ------------------------------------------------------------ form */}
      <div id="kit-form" className={`min-h-0 min-w-0 flex-col border-line bg-panel md:flex md:border-r ${pane === "form" ? "flex" : "hidden"}`}>
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <input
            aria-label="Brand name"
            className="h-9 min-w-0 flex-1 rounded-md px-2 text-[17px] font-bold tracking-tight outline-none hover:bg-shade/[0.03] focus:bg-shade/[0.03]"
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
          <KitMenu id={id} canEdit={canEdit} dirty={dirty} />
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[88px_minmax(0,1fr)] max-md:grid-cols-1 max-md:grid-rows-[auto_minmax(0,1fr)]">
        <nav aria-label="Brand kit sections" className="min-h-0 overflow-x-auto border-line max-md:border-b md:overflow-y-auto md:border-r">
          <ul className="flex gap-1 p-2 md:flex-col">
            {SECTIONS.map((x) => (
              <li key={x.id} className="shrink-0">
                <button type="button" aria-current={section === x.id ? "true" : undefined} onClick={() => setSection(x.id)} className={`flex w-full flex-col items-center gap-1 rounded-lg px-1.5 py-2 text-center text-[11px] leading-tight font-semibold transition max-md:flex-row max-md:px-3 max-md:text-[12.5px] ${section === x.id ? "bg-accent/10 text-accent" : "text-ink-2 hover:bg-shade/[0.04] hover:text-ink"}`}>
                  <span aria-hidden>{x.icon}</span>
                  {x.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-h-0 space-y-7 overflow-y-auto px-4 py-5">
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

          {section === "colors" && (
          <>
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
                  check={r.id !== "heading" && lowConfidence(r.id) /* "heading" there is the font */}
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
          <Section title="Text on the primary color" hint="Rise calls this Contrast. Light or dark text is kept, and the color is adjusted until it passes AA.">
            <Segmented
              value={kit.colors.contrast ?? "auto"}
              disabled={!canEdit}
              options={[
                { id: "auto", label: "Auto" },
                { id: "light", label: "Light text" },
                { id: "dark", label: "Dark text" },
              ]}
              onChange={(v) => update((k) => ({ ...k, colors: { ...k.colors, contrast: v === "auto" ? undefined : v } }))}
            />
          </Section>
          <Section title="Brand palette" hint="Every color here is offered in each color picker of courses that use this kit.">
            <PaletteEditor palette={kit.colors.palette} disabled={!canEdit} onChange={(palette) => update((k) => ({ ...k, colors: { ...k.colors, palette } }))} />
          </Section>
          </>
          )}


          {section === "fonts" && (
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
          )}

          {section === "logo" && (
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
          )}

          {section === "style" && (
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
          )}

          {section === "voice" && (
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
          )}

          {section === "settings" && (
          <>
          <Section title="Apply by default" hint="New courses start with this kit. One kit at a time.">
            <label className={`flex items-start justify-between gap-3 rounded-xl border border-line p-3 ${isOwner ? "cursor-pointer" : "opacity-60"}`}>
              <span className="text-[13px]">
                <span className="block font-semibold">Use for new courses</span>
                <span className="block text-[12px] text-ink-3">{isOwner ? "Courses created from now on get these colors, fonts and logo." : "Only owners choose the default kit."}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="peer sr-only"
                checked={def}
                disabled={!isOwner || defBusy}
                onChange={async (e) => {
                  const on = e.target.checked;
                  setDefBusy(true);
                  const r = await setDefaultKitAction(on ? id : null);
                  setDefBusy(false);
                  if (r.ok) setDef(on);
                  else setError(r.error);
                }}
              />
              <span aria-hidden className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition peer-focus-visible:ring-4 peer-focus-visible:ring-accent/25 ${def ? "bg-accent" : "bg-control"}`}>
                <span className={`absolute top-0.5 size-4 rounded-full bg-panel shadow transition-[left] ${def ? "left-[18px]" : "left-0.5"}`} />
              </span>
            </label>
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
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold transition ${on ? "border-ink bg-ink text-panel" : "border-line text-ink-2 hover:border-ink-3/50"}`}
                    >
                      {on && <Lock size={12} />} {l.label}
                    </button>
                  );
                })}
              </div>
            </Section>
          )}
          <p className="pb-4 text-[12px] text-ink-3">Version {version}. Courses keep the version they were branded with until you sync them.</p>
          </>
          )}
        </div>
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
          className={`flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold transition ${value === o.id ? "bg-raised text-ink shadow-sm" : "text-ink-3 hover:text-ink-2"}`}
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
        className="h-8 w-[92px] rounded-md border border-control px-2 font-mono text-[12.5px] uppercase outline-none focus:border-accent"
        value={text}
        placeholder="none"
        disabled={disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      {onRemove && value && !disabled && (
        <button aria-label={`Remove ${role.label.toLowerCase()} color`} className="rounded p-1 text-ink-3 hover:bg-shade/5 hover:text-ink" onClick={onRemove}>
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
        className="flex h-7 items-center gap-1.5 rounded-full border border-line bg-panel pr-2.5 pl-1 text-[12px] text-ink-2 hover:border-ink-3/50"
      >
        <span className="size-5 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]" style={{ background: color.value }} />
        <span className="font-mono">{color.value}</span>
      </button>
      {open && (
        <div className="absolute top-8 left-0 z-10 w-40 rounded-lg border border-line bg-panel p-1 shadow-lg" onMouseLeave={() => setOpen(false)}>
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
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const files = useRef<HTMLInputElement>(null);

  const choose = async (family: string) => {
    setBusy(`Adding ${family}…`);
    setError("");
    const r = await chooseFontAction(family, role, font.weight);
    setBusy("");
    if (r.ok) onChange(r.font);
    else setError(r.error);
  };
  const pickFont = async (c: FontChoice) => {
    if (c.source !== "library") return choose(c.family);
    // From the organization's library: just the weights and styles this use needs.
    onChange({ ...font, family: c.family, fallback: c.fallback, source: "upload", faces: facesFor(c.faces ?? [], role, font.weight ?? 700), license: "confirmed", intended: undefined, siteFiles: [] });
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
            {fontName(font.family)}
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
            Your brand uses <strong>{font.intended}</strong>. It isn’t open source, so {fontName(font.family)} stands in for it.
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
        <div className="mt-3 space-y-2">
          <FontSelect label={role === "heading" ? "Heading font" : "Body font"} value={font.family} fallback={font.fallback} disabled={!!busy} onPick={(c) => (c ? pickFont(c) : undefined)} />
          <div className="flex items-center gap-2">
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
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-[12.5px] text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** The kit's palette: named colors, added or removed (every one is offered in course color pickers). */
function PaletteEditor({ palette, disabled, onChange }: { palette: BrandKit["colors"]["palette"]; disabled: boolean; onChange: (p: BrandKit["colors"]["palette"]) => void }) {
  const [hex, setHex] = useState("#2f5bea");
  const [name, setName] = useState("");
  const add = () => {
    const v = normalizeColor(hex);
    if (!v || palette.some((c) => c.value.toLowerCase() === v.toLowerCase())) return;
    onChange([...palette, { name: name.trim() || v, value: v }]);
    setName("");
  };
  return (
    <div className="space-y-2.5">
      {palette.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Palette colors">
          {palette.map((c) => (
            <li key={c.value} className="flex h-8 items-center gap-1.5 rounded-full border border-line bg-panel pr-1 pl-1 text-[12px]">
              <span className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgb(0_0_0/0.1)]" style={{ background: c.value }} />
              <span className="max-w-32 truncate">{c.name !== c.value ? c.name : <span className="font-mono uppercase">{c.value}</span>}</span>
              {!disabled && (
                <button type="button" aria-label={`Remove ${c.name}`} className="grid size-6 place-items-center rounded-full text-ink-3 hover:bg-shade/5 hover:text-ink" onClick={() => onChange(palette.filter((x) => x !== c))}>
                  <X size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-ink-3">No extra colors yet.</p>
      )}
      {!disabled && palette.length < 20 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative size-8 shrink-0 cursor-pointer overflow-hidden rounded-md shadow-[inset_0_0_0_1px_rgb(0_0_0/0.12)]" style={{ background: normalizeColor(hex) ?? "#ffffff" }}>
            <span className="sr-only">New palette color</span>
            <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={normalizeColor(hex) ?? "#2f5bea"} onChange={(e) => setHex(e.target.value)} />
          </label>
          <input aria-label="New palette color hex" className="h-8 w-[92px] rounded-md border border-control px-2 font-mono text-[12.5px] uppercase outline-none focus:border-accent" value={hex} onChange={(e) => setHex(e.target.value)} />
          <input aria-label="New palette color name" className="h-8 min-w-0 flex-1 rounded-md border border-control px-2 text-[13px] outline-none focus:border-accent" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} onKeyDown={(e) => e.key === "Enter" && add()} />
          <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" onClick={add}>
            <Plus size={14} /> Add
          </button>
        </div>
      )}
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

function KitMenu({ id, canEdit, dirty }: { id: string; canEdit: boolean; dirty: boolean }) {
  const [open, setOpen] = useState(false);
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
        <div className="absolute top-9 right-0 z-20 w-64 rounded-xl border border-line bg-panel p-1 shadow-xl">
          <p className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Download {dirty && "(saved version)"}</p>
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

/** The real player, fed a sample course in this brand on every change, on a desktop, tablet or phone. */
function KitPreview({ kit, mode, onMode }: { kit: BrandKit; mode: "light" | "dark"; onMode: (m: "light" | "dark") => void }) {
  const [page, setPage] = useState<"lesson" | "cover">("lesson");
  const [device, setDevice] = useState<Device>("desktop");
  // On a phone, preview as a phone (after hydration: the server can't know the width).
  useEffect(() => {
    if (window.innerWidth < 640) setDevice("phone");
  }, []);
  const [landscape, setLandscape] = useState(false);
  const course = useMemo(() => brandSampleCourse({ ...kit, mode }), [kit, mode]);

  return (
    <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] bg-canvas">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-panel/70 px-4 py-2.5">
        <span className="text-[13px] font-semibold">Preview</span>
        <span className="hidden text-[12px] text-ink-3 2xl:inline">A sample course in this brand, in the real player</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Preview page" className="inline-flex rounded-lg bg-shade/[0.05] p-0.5">
            {(["lesson", "cover"] as const).map((p) => (
              <button key={p} role="radio" aria-checked={page === p} onClick={() => setPage(p)} className={`h-8 rounded-md px-2.5 text-[12.5px] font-semibold ${page === p ? "bg-raised shadow-sm" : "text-ink-3"}`}>
                {p === "lesson" ? "Lesson" : "Cover"}
              </button>
            ))}
          </div>
          <div role="radiogroup" aria-label="Preview appearance" className="inline-flex rounded-lg bg-shade/[0.05] p-0.5">
            {(["light", "dark"] as const).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} aria-label={m === "light" ? "Light" : "Dark"} onClick={() => onMode(m)} className={`grid h-8 w-8 place-items-center rounded-md ${mode === m ? "bg-raised shadow-sm" : "text-ink-3"}`}>
                {m === "light" ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            ))}
          </div>
          <DeviceSwitch device={device} onDevice={setDevice} landscape={landscape} onLandscape={setLandscape} />
        </div>
      </div>
      <div className="min-h-0 p-2 sm:p-4">
        <PlayerPreview course={course} device={device} landscape={landscape} page={page} lessonId="l1" title="Brand preview" />
      </div>
    </div>
  );
}
