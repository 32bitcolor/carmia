import "server-only";
import { FORMATS, FormatPreset, type FormatPresets, mergeSettings, type CourseInput, type Format } from "@courseforge/schema";
import type { SessionUser } from "./auth";
import { audit } from "./audit";
import { defaultKit, kitStart, type KitRow } from "./brand-kits";
import { orgSettings, updateOrgSettings } from "./org";

/*
 * Format presets (Rise's "format presets"): per format, the settings new content starts with: theme
 * choices, cover, navigation, lesson header, animations and block defaults. They apply when content is
 * created, never to imports, translations or duplicates, and the brand kit still supplies colours, fonts
 * and logo.
 */

export const PRESET_EDITORS = ["everyone", "owners"] as const;
export type PresetEditors = (typeof PRESET_EDITORS)[number];

/** The saved presets. A format whose stored preset no longer validates is left out (it would only fail later). */
export async function getFormatPresets(): Promise<FormatPresets> {
  const raw = ((await orgSettings()).formatPresets ?? {}) as Record<string, unknown>;
  const out: FormatPresets = {};
  for (const f of FORMATS) {
    const r = FormatPreset.safeParse(raw[f]);
    if (r.success && raw[f] !== undefined) out[f] = r.data;
  }
  return out;
}

export async function presetEditors(): Promise<PresetEditors> {
  const v = (await orgSettings()).presetEditors;
  return v === "owners" ? "owners" : "everyone";
}

export async function canEditPresets(user: SessionUser): Promise<boolean> {
  if (user.role === "OWNER") return true;
  if (user.role === "VIEWER") return false;
  return (await presetEditors()) === "everyone";
}

/** Save one format's preset (null or an empty preset clears it). */
export async function saveFormatPreset(user: SessionUser, format: Format, preset: unknown): Promise<FormatPresets> {
  if (!(await canEditPresets(user))) throw new Error("Only owners can change format presets here.");
  if (!FORMATS.includes(format)) throw new Error(`The formats are ${FORMATS.join(", ")}.`);
  const all = { ...(((await orgSettings()).formatPresets ?? {}) as Record<string, unknown>) };
  let parsed: FormatPreset | null = null;
  if (preset !== null && preset !== undefined) {
    const r = FormatPreset.safeParse(prune(preset));
    if (!r.success) throw new Error(r.error.issues.map((i) => `${i.path.join(".") || "preset"}: ${i.message}`).slice(0, 3).join("; "));
    parsed = r.data;
  }
  if (!parsed || !Object.keys(parsed).length) delete all[format];
  else all[format] = parsed;
  await updateOrgSettings({ formatPresets: all as object });
  await audit(user, "settings.changed", { type: "settings", label: `Format preset: ${format}` }, { cleared: !parsed || !Object.keys(parsed).length });
  return getFormatPresets();
}

export async function setPresetEditors(user: SessionUser, who: PresetEditors) {
  if (user.role !== "OWNER") throw new Error("Only an owner can choose who manages format presets.");
  if (!PRESET_EDITORS.includes(who)) throw new Error("Choose everyone or owners.");
  await updateOrgSettings({ presetEditors: who });
  await audit(user, "settings.changed", { type: "settings", label: "Format presets" }, { presetEditors: who });
}

/** Drop empty objects and undefined values, so a cleared field doesn't linger as {}. */
function prune(v: unknown): unknown {
  if (!v || typeof v !== "object" || Array.isArray(v) || "src" in (v as object)) return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const p = k === "blockDefaults" ? x : prune(x);
    if (p === undefined || p === null || p === "") continue;
    if (k !== "blockDefaults" && typeof p === "object" && !Array.isArray(p) && !("src" in (p as object)) && !Object.keys(p as object).length) continue;
    out[k] = p;
  }
  return out;
}

type Start = Omit<CourseInput, "id"> & { id?: string };

/**
 * Settings for new content: the template's, then the format's preset over them, then the brand kit
 * (the default kit unless `kit` says otherwise; null for none).
 */
export async function startingCourse<T extends Start>(input: T, opts: { kit?: KitRow | null } = {}): Promise<T> {
  const format = (input.format ?? "course") as Format;
  const preset = (await getFormatPresets())[format];
  let out: T = input;
  if (preset) {
    const { theme, blockDefaults, ...rest } = preset;
    out = mergeSettings(out, rest);
    if (theme) out = { ...out, theme: mergeSettings(out.theme ?? { preset: "meridian" }, theme) };
    if (blockDefaults) out = { ...out, blockDefaults };
  }
  const kit = opts.kit === undefined ? await defaultKit() : opts.kit;
  if (kit) {
    const start = kitStart(kit);
    const locks: string[] = start.theme.kit?.locks ?? [];
    const t = preset?.theme;
    const theme = { ...start.theme };
    if (t?.textSize) theme.textSize = t.textSize;
    if (t?.mode && !locks.includes("mode")) theme.mode = t.mode;
    if (t?.motion && !locks.includes("motion")) theme.motion = t.motion;
    out = { ...out, theme };
    if (start.logo) out = { ...out, cover: { ...out.cover, logo: start.logo } as T["cover"] };
  }
  return out;
}
