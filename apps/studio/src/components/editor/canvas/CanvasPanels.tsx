"use client";

/** The canvas editor's side parts: the layers list, the device layout bar above the stage and the selected element's panel. */
import { elementName, hiddenOn, CANVAS_ASPECTS, CANVAS_PHONE_ASPECTS, type CanvasDevice, type CanvasElement } from "@carmia/schema";
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, Copy, Eye, EyeOff, MousePointerClick, RotateCcw, Smartphone, Tablet, Trash2 } from "lucide-react";
import { SchemaForm, type CanvasRefs, type FormOps } from "../SchemaForm";
import { canvasFormSchemas, clamp, describeTrigger, DEVICE_LABEL, KIND_ICON, STATE_LABEL, tidy, uid, type Content, type Frame, type StateName } from "./canvas-model";

export const btn = "btn-ghost h-8 border border-line px-2.5 text-[12.5px]";
const icon = "grid size-7 place-items-center rounded text-ink-3 hover:bg-black/5 disabled:opacity-30";

/** Layers, top first: select, starts hidden, forward and back. */
export function CanvasLayers({ content, device, selected, readOnly, ops, onSelect, restack }: { content: Content; device: CanvasDevice; selected: string | null; readOnly: boolean; ops: FormOps; onSelect: (id: string) => void; restack: (id: string, by: number) => void }) {
  const layers = [...content.elements].map((e, i) => ({ e, i })).reverse();
  return (
    <aside aria-label="Layers" className="flex min-h-0 flex-col border-r border-line">
      <h3 className="px-3 pb-1 pt-3 text-[11px] font-semibold tracking-wide text-ink-3">LAYERS · TOP FIRST</h3>
      <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-3">
        {layers.map(({ e, i }) => {
          const I = KIND_ICON[e.kind];
          const on = selected === e.id;
          return (
            <li key={e.id} className={`group flex items-center gap-0.5 rounded-md ${on ? "bg-accent/10" : "hover:bg-black/[0.03]"}`}>
              <button type="button" aria-pressed={on} className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-[12.5px]" onClick={() => onSelect(e.id)}>
                <I size={13} className="shrink-0 text-ink-3" />
                <span className={`truncate ${e.hidden || hiddenOn(e, content, device) ? "text-ink-3 italic" : ""}`}>{elementName(e, i)}</span>
                {hiddenOn(e, content, device) && <span className="ml-auto shrink-0 text-[10.5px] text-ink-3">not on {device}</span>}
              </button>
              {!readOnly && (
                <>
                  <button type="button" className={icon} aria-label={`${elementName(e, i)}: ${e.hidden ? "starts hidden" : "starts visible"}`} aria-pressed={e.hidden} title="Starts hidden" onClick={() => ops.set(["content", "elements", i, "hidden"], !e.hidden)}>
                    {e.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                  </button>
                  <button type="button" className={icon} aria-label={`Bring ${elementName(e, i)} forward`} disabled={i === content.elements.length - 1} onClick={() => restack(e.id, 1)}>
                    <ArrowUp size={13} />
                  </button>
                  <button type="button" className={icon} aria-label={`Send ${elementName(e, i)} back`} disabled={i === 0} onClick={() => restack(e.id, -1)}>
                    <ArrowDown size={13} />
                  </button>
                </>
              )}
            </li>
          );
        })}
        {content.elements.length === 0 && <li className="px-2 py-6 text-center text-[12.5px] text-ink-3">Nothing here yet: add an element from the toolbar.</li>}
      </ul>
    </aside>
  );
}

/** Above the stage on tablet and phone: this device's layout (its shape, remove it) or the offer to make one. */
export function DeviceLayoutBar({ content, device, hasLayout, readOnly, ops, makeLayout, removeLayout }: { content: Content; device: "tablet" | "phone"; hasLayout: boolean; readOnly: boolean; ops: FormOps; makeLayout: () => void; removeLayout: () => void }) {
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-ink-2">
      <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] text-ink-2">
        {hasLayout ? (
          <>
            <span className="font-semibold text-ink">{DEVICE_LABEL[device]} layout</span>
            <span className="text-ink-3">{device === "phone" ? "Canvases under 560 px wide" : "Screens 560 to 1024 px wide"}. Moving and resizing here changes only the {device}.</span>
            <label className="ml-auto flex items-center gap-1.5 text-[12px] font-semibold text-ink-3">
              Shape
              <select
                className="h-7 rounded-md border border-line bg-white px-1.5 text-[12.5px] text-ink"
                value={content.devices?.[device]?.aspect}
                disabled={readOnly}
                onChange={(e) => ops.set(["content", "devices", device, "aspect"], e.target.value)}
              >
                {(device === "phone" ? CANVAS_PHONE_ASPECTS : CANVAS_ASPECTS).map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            {!readOnly && (
              <button type="button" className={btn} onClick={removeLayout}>
                <Trash2 size={13} /> Remove the {device} layout
              </button>
            )}
          </>
        ) : (
          <>
            <span>
              {device === "phone"
                ? content.small === "stack"
                  ? "On phones this canvas stacks its elements in reading order (shown below)."
                  : "On phones this canvas shrinks to fit (shown below)."
                : "Tablets show the desktop layout."}{" "}
              Make a {device} layout to place each element yourself.
            </span>
            {!readOnly && (
              <button type="button" className={`${btn} ml-auto border-accent text-accent`} onClick={makeLayout}>
                {device === "phone" ? <Smartphone size={13} /> : <Tablet size={13} />} Make a {device} layout
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** The selected element: arrange, device tweaks, position and size, its fields, states, entrance and triggers. */
export function ElementPanel({
  el,
  index,
  content,
  device,
  hasLayout,
  schemas,
  ops,
  lessons,
  refs,
  stateTab,
  setStateTab,
  nameOf,
  frameOf,
  setFrame,
  tweak,
  duplicate,
  restack,
  remove,
  onOpenTriggers,
}: {
  el: CanvasElement;
  index: number;
  content: Content;
  device: CanvasDevice;
  hasLayout: boolean;
  schemas: ReturnType<typeof canvasFormSchemas>;
  ops: FormOps;
  lessons: { id: string; title: string }[];
  refs: CanvasRefs;
  stateTab: StateName;
  setStateTab: (s: StateName) => void;
  nameOf: (id?: string) => string;
  frameOf: (e: CanvasElement) => Frame;
  setFrame: (id: string, f: Frame) => void;
  tweak: (i: number, patch: { frame?: Frame; hide?: boolean }) => void;
  duplicate: (id: string) => void;
  restack: (id: string, by: number) => void;
  remove: (id: string) => void;
  onOpenTriggers: () => void;
}) {
  return (
    <>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={btn} onClick={() => duplicate(el.id)}>
            <Copy size={13} /> Duplicate
          </button>
          <button type="button" className={btn} onClick={() => restack(el.id, Infinity)} disabled={index === content.elements.length - 1}>
            <ChevronsUp size={13} /> To front
          </button>
          <button type="button" className={btn} onClick={() => restack(el.id, -Infinity)} disabled={index === 0}>
            <ChevronsDown size={13} /> To back
          </button>
          <button type="button" className={`${btn} text-red-700`} onClick={() => remove(el.id)}>
            <Trash2 size={13} /> Delete
          </button>
        </div>
        {device !== "desktop" && hasLayout && (
          <div className="space-y-1.5 rounded-lg border border-accent/30 bg-accent/[0.04] p-2.5 text-[12.5px]">
            <p className="font-semibold text-ink">On {device}s</p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={!!el.devices?.[device]?.hide} onChange={(e) => tweak(index, { hide: e.target.checked || undefined })} /> Hide on {device}s
            </label>
            {el.devices?.[device]?.frame && (
              <button type="button" className={`${btn} w-full`} onClick={() => tweak(index, { frame: undefined })}>
                <RotateCcw size={13} /> Reset to the desktop position
              </button>
            )}
          </div>
        )}
        {!hasLayout && (
          <p className="rounded-lg border border-dashed border-line px-3 py-2 text-[12px] text-ink-3">Make a {device} layout (above the canvas) to place this element on {device}s.</p>
        )}
        <fieldset className="grid grid-cols-4 gap-1.5" disabled={!hasLayout || hiddenOn(el, content, device)}>
          <legend className="mb-1 text-[12px] font-semibold text-ink-2">Position and size{device === "desktop" ? "" : ` on ${device}s`} (% of the canvas)</legend>
          {(["x", "y", "w", "h"] as const).map((k) => (
            <label key={k} className="text-[11px] font-semibold text-ink-3">
              {({ x: "Left", y: "Top", w: "Width", h: "Height" })[k]}
              <input
                type="number"
                step={0.5}
                min={k === "w" || k === "h" ? 1 : 0}
                max={100}
                className="mt-0.5 h-8 w-full rounded-md border border-line bg-white px-1.5 text-[13px] text-ink"
                value={tidy(frameOf(el)[k])}
                onChange={(e) => e.target.value !== "" && setFrame(el.id, { ...frameOf(el), [k]: clamp(Number(e.target.value), k === "w" || k === "h" ? 1 : 0, 100) })}
              />
            </label>
          ))}
        </fieldset>
        <SchemaForm key={el.id} schema={schemas.element} value={el} path={["content", "elements", index]} ops={ops} lessons={lessons} canvas={refs} blockType="canvas" />
        <section className="space-y-2 rounded-lg border border-line p-2.5">
          <h3 className="text-[12px] font-semibold text-ink-2">States</h3>
          <div role="tablist" aria-label="State" className="flex rounded-lg bg-black/[0.05] p-0.5">
            {(Object.keys(STATE_LABEL) as (keyof typeof STATE_LABEL)[]).map((s) => (
              <button key={s} type="button" role="tab" aria-selected={stateTab === s} onClick={() => setStateTab(s)} className={`h-7 flex-1 rounded-md text-[12px] font-semibold ${stateTab === s ? "bg-white text-ink shadow-sm" : "text-ink-2"}`}>
                {STATE_LABEL[s]}
                {el.states[s] ? " •" : ""}
              </button>
            ))}
          </div>
          <p className="text-[11.5px] text-ink-3">Only what you set here changes; everything else keeps the normal look.</p>
          <SchemaForm key={`${el.id}:${stateTab}`} schema={schemas.look} value={el.states[stateTab] ?? {}} path={["content", "elements", index, "states", stateTab]} ops={ops} canvas={refs} blockType="canvas" />
          {el.states[stateTab] && (
            <button type="button" className={`${btn} w-full`} onClick={() => ops.set(["content", "elements", index, "states", stateTab], undefined)}>
              Clear the {STATE_LABEL[stateTab].toLowerCase()} look
            </button>
          )}
        </section>
        <section className="space-y-2 rounded-lg border border-line p-2.5">
          <h3 className="text-[12px] font-semibold text-ink-2">Entrance (timeline)</h3>
          <SchemaForm key={`${el.id}:entrance`} schema={schemas.entrance} value={el.entrance} path={["content", "elements", index, "entrance"]} ops={ops} blockType="canvas" />
        </section>
        <TriggerShortcuts el={el} content={content} ops={ops} nameOf={nameOf} onOpen={onOpenTriggers} />
    </>
  );
}

/** The selected element's triggers, and a one-click way to add a click trigger for it. */
function TriggerShortcuts({ el, content, ops, nameOf, onOpen }: { el: CanvasElement; content: Content; ops: FormOps; nameOf: (id?: string) => string; onOpen: () => void }) {
  const mine = content.triggers.filter((t) => t.element === el.id || t.actions.some((a) => a.target === el.id));
  return (
    <section className="space-y-2 rounded-lg border border-line p-2.5">
      <h3 className="text-[12px] font-semibold text-ink-2">Triggers using this element</h3>
      {mine.length ? (
        <ul className="space-y-1 text-[12px] text-ink-2">
          {mine.map((t) => (
            <li key={t.id}>{describeTrigger(t, nameOf)}</li>
          ))}
        </ul>
      ) : (
        <p className="text-[12px] text-ink-3">None yet.</p>
      )}
      <div className="flex gap-1.5">
        <button
          type="button"
          className="btn-ghost h-8 flex-1 border border-line px-2 text-[12.5px]"
          onClick={() => {
            ops.array(["content", "triggers"], { insert: { id: uid(), on: "click", element: el.id, when: [], actions: [{ do: "show" }] } });
            onOpen();
          }}
        >
          <MousePointerClick size={13} /> Add a click trigger
        </button>
        <button type="button" className="btn-ghost h-8 border border-line px-2 text-[12.5px]" onClick={onOpen}>
          All triggers
        </button>
      </div>
    </section>
  );
}
