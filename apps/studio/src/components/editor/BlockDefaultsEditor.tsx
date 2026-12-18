"use client";

import { BLOCK_CATALOG, type BlockDefault, type BlockDefaults, type BlockType } from "@courseforge/schema";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

/*
 * Block defaults (Rise's block defaults): per block type, the variant and style new blocks start with.
 * Used by the course's Design panel (with "apply to existing blocks") and by format presets.
 */

const FIELDS: { key: keyof BlockDefault; label: string; options: [string, string][] }[] = [
  { key: "surface", label: "Background", options: [["page", "Page"], ["subtle", "Subtle"], ["raised", "Raised"], ["brand-tint", "Brand tint"], ["brand", "Brand"], ["inverse", "Inverse"]] },
  { key: "width", label: "Width", options: [["narrow", "Narrow"], ["text", "Text"], ["wide", "Wide"], ["full", "Full"]] },
  { key: "paddingTop", label: "Space above", options: [["none", "None"], ["S", "S"], ["M", "M"], ["L", "L"], ["XL", "XL"]] },
  { key: "paddingBottom", label: "Space below", options: [["none", "None"], ["S", "S"], ["M", "M"], ["L", "L"], ["XL", "XL"]] },
  { key: "headingSpacing", label: "Heading spacing", options: [["S", "S"], ["M", "M"], ["L", "L"]] },
  { key: "corners", label: "Corners", options: [["theme", "Theme"], ["square", "Square"], ["rounded", "Rounded"]] },
  { key: "entrance", label: "Entrance", options: [["auto", "Theme's"], ["none", "None"], ["fade", "Fade"], ["rise", "Rise"], ["slide-left", "Slide left"], ["slide-right", "Slide right"], ["scale", "Scale"], ["blur", "Blur"], ["reveal", "Reveal"], ["zoom-out", "Zoom out"]] },
];

const TYPES = (Object.keys(BLOCK_CATALOG) as BlockType[]).sort((a, b) => BLOCK_CATALOG[a].label.localeCompare(BLOCK_CATALOG[b].label));
const select = "h-8 w-full rounded-md border border-line bg-white px-2 text-[12.5px]";

function summary(type: string, d: BlockDefault) {
  const v = d.variant ? (BLOCK_CATALOG[type as BlockType]?.variants[d.variant] ?? d.variant) : null;
  const parts = FIELDS.filter((f) => d[f.key] !== undefined).map((f) => `${f.label.toLowerCase()} ${String(f.options.find(([id]) => id === d[f.key])?.[1] ?? d[f.key]).toLowerCase()}`);
  return [v, ...parts].filter(Boolean).join(" · ") || "Nothing set yet";
}

export function BlockDefaultsEditor({
  value,
  onChange,
  counts,
  onApply,
  disabled,
  idPrefix = "bd",
}: {
  value: BlockDefaults | undefined;
  onChange: (next: BlockDefaults) => void;
  /** Blocks of each type already in the course (shows "Apply to N existing blocks"). */
  counts?: Partial<Record<string, number>>;
  onApply?: (type: string) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const all = value ?? {};
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const set = (type: string, d: BlockDefault | undefined) => {
    const next = { ...all };
    if (d) next[type] = d;
    else delete next[type];
    onChange(next);
  };
  const field = (type: string, key: keyof BlockDefault, v: string) => {
    const d = { ...all[type] } as Record<string, unknown>;
    if (v) d[key] = v;
    else delete d[key];
    set(type, d as BlockDefault);
  };
  const types = Object.keys(all).sort((a, b) => (BLOCK_CATALOG[a as BlockType]?.label ?? a).localeCompare(BLOCK_CATALOG[b as BlockType]?.label ?? b));

  return (
    <div className="space-y-2">
      {types.length === 0 && <p className="text-[12px] leading-snug text-ink-3">New blocks use each block type's normal look. Add a block type to choose how it starts.</p>}
      <ul className="space-y-1.5">
        {types.map((type) => {
          const d = all[type]!;
          const meta = BLOCK_CATALOG[type as BlockType];
          const isOpen = open === type;
          const n = counts?.[type] ?? 0;
          return (
            <li key={type} className="rounded-lg border border-line">
              <div className="flex items-center gap-1 px-2.5 py-1.5">
                <button type="button" className="min-w-0 flex-1 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : type)}>
                  <span className="block text-[12.5px] font-semibold">{meta?.label ?? type}</span>
                  <span className="block truncate text-[11.5px] text-ink-3">{summary(type, d)}</span>
                </button>
                {!disabled && (
                  <button type="button" className="btn-ghost h-7 w-7 p-0" aria-label={`Remove the ${meta?.label ?? type} defaults`} onClick={() => set(type, undefined)}>
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
              {isOpen && (
                <div className="grid grid-cols-2 gap-2 border-t border-line p-2.5">
                  {meta && (
                    <label className="col-span-2 block space-y-1">
                      <span className="text-[11.5px] font-semibold text-ink-2">Variant</span>
                      <select id={`${idPrefix}-${type}-variant`} className={select} disabled={disabled} value={d.variant ?? ""} onChange={(e) => field(type, "variant", e.target.value)}>
                        <option value="">Not set</option>
                        {Object.entries(meta.variants).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {FIELDS.map((f) => (
                    <label key={f.key} className="block space-y-1">
                      <span className="text-[11.5px] font-semibold text-ink-2">{f.label}</span>
                      <select className={select} disabled={disabled} value={String(d[f.key] ?? "")} onChange={(e) => field(type, f.key, e.target.value)}>
                        <option value="">Not set</option>
                        {f.options.map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  {onApply && !disabled && (
                    <div className="col-span-2 space-y-1 pt-1">
                      <button type="button" className="btn-ghost h-8 border border-line px-2.5 text-[12.5px]" disabled={!n} onClick={() => onApply(type)}>
                        Apply to {n} existing {meta?.label.toLowerCase() ?? type} block{n === 1 ? "" : "s"}
                      </button>
                      <p className="text-[11px] leading-snug text-ink-3">New blocks always start this way. Applying also restyles the ones already in the course (one undo reverts it).</p>
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!disabled && (
        <div className="flex items-center gap-1.5">
          <select aria-label="Block type to set defaults for" className={select} value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">Choose a block type…</option>
            {TYPES.filter((t) => !all[t]).map((t) => (
              <option key={t} value={t}>
                {BLOCK_CATALOG[t].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-ghost h-8 shrink-0 border border-line px-2.5 text-[12.5px]"
            disabled={!adding}
            onClick={() => {
              set(adding, {});
              setOpen(adding);
              setAdding("");
            }}
          >
            <Plus size={13} /> Add
          </button>
        </div>
      )}
    </div>
  );
}
