"use client";

import { PRESETS } from "@courseforge/design";
import { FormatPreset, type BlockDefaults, type Format, type FormatPresets } from "@courseforge/schema";
import { useMemo, useState } from "react";
import { z } from "zod";
import { saveFormatPresetAction, setPresetEditorsAction } from "@/app/brand/presets/actions";
import { BlockDefaultsEditor } from "@/components/editor/BlockDefaultsEditor";
import { SchemaForm, type FormOps, type JsonSchema } from "@/components/editor/SchemaForm";

const TABS: { id: Format; label: string; hint: string }[] = [
  { id: "course", label: "Course", hint: "Lessons with a cover page and a menu." },
  { id: "microlearning", label: "Microlearning", hint: "One focused page: no cover or menu." },
  { id: "deck", label: "Training deck", hint: "Slides, presented live or browsed. The cover is the title slide." },
];

// Course-specific cover fields stay out of a preset (the brand kit supplies the logo).
const COVER_SKIP = ["logo", "estimatedMinutes", "enabled"];

type Preset = z.infer<typeof FormatPreset>;
type Path = (string | number)[];

const setIn = (obj: Record<string, unknown>, path: Path, value: unknown): Record<string, unknown> => {
  const [k, ...rest] = path as string[];
  const cur = (obj[k!] && typeof obj[k!] === "object" ? obj[k!] : {}) as Record<string, unknown>;
  const next = { ...obj, [k!]: rest.length ? setIn(cur, rest, value) : value };
  if (next[k!] === undefined) delete next[k!];
  return next;
};

/**
 * A preset's yes/no settings need a third state, "Not set", so each boolean becomes an On/Off choice
 * (an unticked box would read as "off"). Their paths are kept so values convert both ways.
 */
function triState(s: JsonSchema, path: string[], out: Set<string>): JsonSchema {
  if (s.type === "boolean") {
    out.add(path.join("."));
    return { ...s, type: "string", enum: ["on", "off"], enumLabels: { on: "On", off: "Off" }, default: undefined };
  }
  if (s.type === "object" && s.properties) {
    const properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, triState(v, [...path, k], out)]));
    return { ...s, properties, required: [], default: undefined };
  }
  // A preset only holds what was chosen: no field shows a default as if it were set.
  return { ...s, default: undefined };
}

function schemaOf(key: "cover" | "navigation" | "lessonHeader"): { schema: JsonSchema; bools: Set<string> } {
  const s = z.toJSONSchema(FormatPreset.shape[key].unwrap(), { io: "input", unrepresentable: "any" }) as JsonSchema;
  if (key === "cover") for (const k of COVER_SKIP) delete s.properties?.[k];
  const bools = new Set<string>();
  return { schema: triState(s, [], bools), bools };
}

/** Booleans shown as "on"/"off" in the form. */
function toView(v: unknown, bools: Set<string>, path: string[] = []): unknown {
  if (bools.has(path.join("."))) return v === undefined ? undefined : v ? "on" : "off";
  if (v && typeof v === "object" && !Array.isArray(v) && !("src" in (v as object))) return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, toView(x, bools, [...path, k])]));
  return v;
}

const field = "h-9 w-full rounded-md border border-line bg-white px-2.5 text-[13px]";

function Choice({ label, value, options, onChange, disabled, id }: { label: string; value: string | undefined; options: [string, string][]; onChange: (v: string | undefined) => void; disabled?: boolean; id: string }) {
  return (
    <label className="block space-y-1" htmlFor={id}>
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      <select id={id} className={field} disabled={disabled} value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Not set</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card space-y-3 p-4">
      <div>
        <h2 className="text-[15px] font-bold">{title}</h2>
        {hint && <p className="text-[12.5px] text-ink-3">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

export function FormatPresetsEditor({ initial, editors, canEdit, isOwner }: { initial: FormatPresets; editors: "everyone" | "owners"; canEdit: boolean; isOwner: boolean }) {
  const [saved, setSaved] = useState<FormatPresets>(initial);
  const [tab, setTab] = useState<Format>("course");
  const [drafts, setDrafts] = useState<FormatPresets>(initial);
  const [who, setWho] = useState(editors);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const schemas = useMemo(() => ({ cover: schemaOf("cover"), navigation: schemaOf("navigation"), lessonHeader: schemaOf("lessonHeader") }), []);

  const draft: Preset = drafts[tab] ?? {};
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved[tab] ?? {});
  const change = (next: Preset) => (setDrafts({ ...drafts, [tab]: next }), setNote(null));
  const at = (path: Path, value: unknown) => change(setIn(draft as Record<string, unknown>, path, value) as Preset);
  const ops = (key: "cover" | "navigation" | "lessonHeader"): FormOps => ({
    set: (path, value) => at([key, ...path], schemas[key].bools.has(path.join(".")) && typeof value === "string" ? value === "on" : value),
    array: () => {},
  });
  const view = (key: "cover" | "navigation" | "lessonHeader") => (toView(draft[key] ?? {}, schemas[key].bools) ?? {}) as Record<string, unknown>;
  const theme = draft.theme ?? {};

  async function save(preset: Preset | null) {
    setBusy(true);
    const r = await saveFormatPresetAction(tab, preset);
    setBusy(false);
    if (!r.ok) return setNote({ text: r.error, error: true });
    setSaved(r.data!);
    setDrafts({ ...drafts, [tab]: r.data![tab] });
    setNote({ text: preset ? "Saved. New content in this format starts this way." : "Reset. New content in this format uses the normal settings." });
  }

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Format" className="flex gap-1 rounded-lg bg-black/[0.05] p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            aria-controls="preset-panel"
            onClick={() => (setTab(t.id), setNote(null))}
            className={`h-9 flex-1 rounded-md px-2 text-[13px] font-semibold transition ${tab === t.id ? "bg-white text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
          >
            {t.label}
            {saved[t.id] && <span className="ml-1.5 text-[11px] font-medium text-accent">· set</span>}
          </button>
        ))}
      </div>

      <div id="preset-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="space-y-4">
        <p className="text-[13px] text-ink-2">{TABS.find((t) => t.id === tab)!.hint} Anything left “Not set” keeps the normal setting.</p>
        {!canEdit && <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">Only owners can change format presets. You can see what new content starts with.</p>}
        <fieldset disabled={!canEdit || busy} className="space-y-4">
          <Section title="Theme" hint="The brand kit, when there is one, still decides colours and fonts.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Choice id={`${tab}-preset`} label="Starter theme" value={theme.preset} options={Object.values(PRESETS).map((p) => [p.id, p.name])} onChange={(v) => at(["theme", "preset"], v)} />
              <Choice id={`${tab}-mode`} label="Mode" value={theme.mode} options={[["light", "Light"], ["dark", "Dark"]]} onChange={(v) => at(["theme", "mode"], v)} />
              <Choice id={`${tab}-motion`} label="Motion" value={theme.motion} options={[["calm", "Calm"], ["crisp", "Crisp"], ["playful", "Playful"], ["cinematic", "Cinematic"]]} onChange={(v) => at(["theme", "motion"], v)} />
              <Choice id={`${tab}-text`} label="Text size" value={theme.textSize} options={[["compact", "Compact (Rise's sizes)"], ["standard", "Standard"], ["large", "Large"]]} onChange={(v) => at(["theme", "textSize"], v)} />
              <Choice
                id={`${tab}-anim`}
                label="Entrance animations"
                value={draft.animateBlocks === undefined ? undefined : draft.animateBlocks ? "on" : "off"}
                options={[["on", "On"], ["off", "Off"]]}
                onChange={(v) => at(["animateBlocks"], v === undefined ? undefined : v === "on")}
              />
            </div>
          </Section>
          {tab !== "microlearning" && (
            <Section title={tab === "deck" ? "Title slide" : "Cover page"}>
              <SchemaForm schema={schemas.cover.schema} value={view("cover")} path={[]} ops={ops("cover")} />
            </Section>
          )}
          <Section title="Navigation">
            <SchemaForm schema={schemas.navigation.schema} value={view("navigation")} path={[]} ops={ops("navigation")} />
          </Section>
          {tab !== "deck" && (
            <Section title="Lesson header">
              <SchemaForm schema={schemas.lessonHeader.schema} value={view("lessonHeader")} path={[]} ops={ops("lessonHeader")} />
            </Section>
          )}
          <Section title="Block defaults" hint="How new blocks of a type start. Each course can change its own in Design → Block defaults.">
            <BlockDefaultsEditor idPrefix={`${tab}-bd`} value={draft.blockDefaults} disabled={!canEdit} onChange={(next: BlockDefaults) => at(["blockDefaults"], Object.keys(next).length ? next : undefined)} />
          </Section>
        </fieldset>

        {canEdit && (
          <div className="sticky bottom-0 flex flex-wrap items-center gap-2 border-t border-line bg-white/95 py-3 backdrop-blur">
            <button type="button" className="btn-primary h-9 px-4" disabled={busy || !dirty} onClick={() => save(draft)}>
              Save {TABS.find((t) => t.id === tab)!.label.toLowerCase()} preset
            </button>
            <button type="button" className="btn-ghost h-9 border border-line px-3" disabled={busy || !saved[tab]} onClick={() => save(null)}>
              Reset to defaults
            </button>
            {dirty && <span className="text-[12.5px] text-ink-3">Unsaved changes</span>}
            {note && (
              <span role={note.error ? "alert" : "status"} className={`text-[13px] ${note.error ? "text-red-700" : "text-ink-2"}`}>
                {note.text}
              </span>
            )}
          </div>
        )}
      </div>

      {isOwner && (
        <section className="card space-y-2 p-4">
          <h2 className="text-[15px] font-bold">Who can change format presets</h2>
          <div className="flex flex-wrap gap-4 text-[13px]">
            {(
              [
                ["everyone", "Owners and editors"],
                ["owners", "Owners only"],
              ] as const
            ).map(([id, label]) => (
              <label key={id} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="preset-editors"
                  checked={who === id}
                  onChange={async () => {
                    setWho(id);
                    const r = await setPresetEditorsAction(id);
                    setNote(r.ok ? { text: id === "owners" ? "Only owners can change format presets now." : "Owners and editors can change format presets." } : { text: r.error, error: true });
                  }}
                />
                {label}
              </label>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
