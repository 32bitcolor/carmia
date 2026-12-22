"use client";

import { Check } from "lucide-react";
import { useActionState, type ReactNode } from "react";
import { saveSettingsAction, type SettingsState } from "@/app/admin/actions";

/** One settings section: its own form, save button and confirmation. */
export function SettingsForm({ section, title, intro, children }: { section: string; title: string; intro?: ReactNode; children: ReactNode }) {
  const [state, action, pending] = useActionState<SettingsState, FormData>(saveSettingsAction, undefined);
  return (
    <form action={action} className="card space-y-4 p-5" aria-labelledby={`s-${section}`}>
      <input type="hidden" name="section" value={section} />
      <div>
        <h2 id={`s-${section}`} className="text-[15px] font-semibold">
          {title}
        </h2>
        {intro && <p className="mt-1 text-sm text-ink-2">{intro}</p>}
      </div>
      {children}
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {state?.ok && (
          <p role="status" className="flex items-center gap-1 text-sm text-emerald-700">
            <Check size={15} /> Saved
          </p>
        )}
        {state?.error && (
          <p role="alert" className="text-sm text-red-700">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}

export function NumberSetting({ name, label, help, value, min, max, unit }: { name: string; label: string; help?: string; value: number; min: number; max: number; unit?: string }) {
  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-[1fr_160px] sm:items-center">
      <label htmlFor={`f-${name}`} className="text-sm font-medium">
        {label}
        {help && <span className="block text-[12.5px] font-normal text-ink-2">{help}</span>}
      </label>
      <div className="flex items-center gap-2">
        <input className="field" type="number" id={`f-${name}`} name={name} defaultValue={value} min={min} max={max} />
        {unit && <span className="text-sm text-ink-2">{unit}</span>}
      </div>
    </div>
  );
}

export function SelectSetting({ name, label, help, value, options }: { name: string; label: string; help?: string; value: string; options: readonly (readonly [string, string])[] }) {
  return (
    <div className="grid grid-cols-1 gap-1 sm:grid-cols-[1fr_160px] sm:items-center">
      <label htmlFor={`f-${name}`} className="text-sm font-medium">
        {label}
        {help && <span className="block text-[12.5px] font-normal text-ink-2">{help}</span>}
      </label>
      <select className="field" id={`f-${name}`} name={name} defaultValue={value} key={value}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}

export function ToggleSetting({ name, label, help, value }: { name: string; label: string; help?: string; value: boolean }) {
  return (
    <label className="flex items-start gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={value} className="mt-1" />
      <span>
        <span className="font-medium">{label}</span>
        {help && <span className="block text-[12.5px] text-ink-2">{help}</span>}
      </span>
    </label>
  );
}
